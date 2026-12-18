/**
 * Panel 会话/根目录/预览恢复状态机(纯函数,无 React 依赖)。
 *
 * Ticket 02 聚焦此前反复出 bug 的一层:会话切换、根目录切换、接管请求消费、
 * 旧会话预览持久化与新会话恢复判定。文件树加载(dirs)、搜索结果、字体缩放
 * 等展示状态仍留在 Panel 组件内(Ticket 03 继续收敛)。
 *
 * 设计要点:
 * - tab/preview/followRoot/handledSeq 是状态本源,不再用 useRef 镜像;
 * - SESSION_CHANGED / ROOT_CHANGED 动作返回 effects 描述,组件按序执行
 *   (持久化旧会话、同步宿主根、加载目录、恢复/打开预览),reducer 本身
 *   不做 IO、不写 previewState,纯可测;
 * - 恢复分支只读目标会话已保存的 tab(经 effects 由组件查 previewState),
 *   绝不读"上一个渲染"的 tab。
 */

import { sameRootPath } from './format'
import { previewOpenRequestForSession, shouldRestorePreview, type PreviewOpenRequest, type PreviewTab, type SavedPreviewRef } from './previewState'

export interface PanelEntry {
  name: string
  type: 'directory' | 'file'
  path: string
  rel: string
  size: number | null
}

export interface PanelPreviewRef {
  root: string
  rel: string
  name: string
  size: number | null
}

export interface PanelState {
  sessionId: string | null
  root: string | null
  /** 工作区根(cwd ?? effRoot),用于回「文件」页时切根与预览外提醒。 */
  workspaceRoot: string | null
  tab: PreviewTab
  /** 当前内存预览引用(仅 root/rel/name/size;正文仍由 Panel 的 preview state 持有)。 */
  previewRef: PanelPreviewRef | null
  /** 是否跟随会话 cwd 同步根目录(显式打开外部根后为 false)。 */
  followSessionRoot: boolean
  /** 已消费的接管请求序号。 */
  handledOpenSeq: number
}

export type PanelEffect =
  | { kind: 'persist-session'; sessionId: string | null; root: string | null; preview: PanelPreviewRef | null; tab: PreviewTab }
  | { kind: 'sync-host-root'; root: string | null }
  | { kind: 'load-root'; root: string; expanded: string[] }
  | { kind: 'open-pending'; entry: PanelEntry; resetViews: boolean }
  | { kind: 'restore-saved'; entry: PanelEntry; saved: SavedPreviewRef }
  | { kind: 'clear-saved-preview'; sessionId: string | null; root: string | null }
  | { kind: 'save-tab'; sessionId: string | null; root: string | null; tab: PreviewTab }

export type PanelAction =
  | { type: 'SESSION_CHANGED'; sessionId: string | null; root: string | null; workspaceRoot: string | null }
  | { type: 'ROOT_CHANGED'; sessionId: string | null; root: string | null; workspaceRoot: string | null }
  | { type: 'FOLLOW_CWD'; root: string | null }
  | { type: 'SET_TAB'; tab: PreviewTab; sessionId: string | null; root: string | null }
  | { type: 'SET_FOLLOW'; follow: boolean }
  | { type: 'APPLY_RESTORE'; tab: PreviewTab; previewRef: PanelPreviewRef | null; followSessionRoot: boolean; handledOpenSeq: number }
  | { type: 'PREVIEW_REF_SET'; ref: PanelPreviewRef | null }
  | { type: 'OPEN_PREVIEW'; entry: PanelEntry; previewRoot: string | null; sessionId: string | null; root: string | null }
  | { type: 'CLOSE_PREVIEW'; sessionId: string | null; root: string | null; workspaceRoot: string | null }
  | { type: 'PREVIEW_LOAD_FAILED'; sessionId: string | null; root: string | null; rel: string }
  | { type: 'TAKEOVER_REQUEST'; request: PreviewOpenRequest; sessionId: string | null; root: string | null }
  | { type: 'MARK_HANDLED'; seq: number }

export interface PanelTransition {
  state: PanelState
  effects: PanelEffect[]
}

export function initialPanelState(sessionId: string | null, root: string | null, workspaceRoot: string | null, savedTab: PreviewTab | null): PanelState {
  return {
    sessionId,
    root,
    workspaceRoot,
    tab: savedTab ?? 'files',
    previewRef: null,
    followSessionRoot: true,
    handledOpenSeq: 0,
  }
}

function entryFromRef(ref: PanelPreviewRef): PanelEntry {
  return {
    name: ref.name,
    type: 'file',
    path: `${ref.root.replace(/\/+$/, '')}/${ref.rel}`,
    rel: ref.rel,
    size: ref.size,
  }
}

function refFromEntry(entry: PanelEntry, previewRoot: string | null): PanelPreviewRef | null {
  if (previewRoot === null) return null
  return { root: previewRoot, rel: entry.rel, name: entry.name, size: entry.size }
}

/**
 * 根 effect 的纯决策核心:给定目标会话/根的已保存快照,决定恢复行为。
 * 供 SESSION_CHANGED / ROOT_CHANGED 复用,也可独立单测。
 *
 * - 用户已钉 files(目标会话 savedTab === 'files')时不抢回 preview;
 * - 接管 pending 命中(同根、seq 未消费、savedTab 非 files)优先于旧预览恢复;
 * - 有可恢复预览则切 preview 页并恢复;
 * - 否则:内存预览属于当前会话/当前根以外的外部预览时保留内容只切文件页;
 *   内存无预览(或属于旧会话残留)时清空并落到目标会话保存的 tab(preview 读不出内容时回 files)。
 */
export function decideRootRestore(input: {
  sessionId: string | null
  root: string
  savedTab: PreviewTab | null
  savedPreview: SavedPreviewRef | null
  pending: PreviewOpenRequest | null
  handledOpenSeq: number
  currentPreview: PanelPreviewRef | null
  switchedSession: boolean
  /** 同会话保留外部预览时保持的跟随状态(缺省 true)。 */
  followSessionRoot?: boolean
}): { tab: PreviewTab; previewRef: PanelPreviewRef | null; followSessionRoot: boolean; handledOpenSeq: number; effects: PanelEffect[] } {
  const { sessionId, root, savedTab, savedPreview, pending, handledOpenSeq, currentPreview, switchedSession, followSessionRoot = true } = input
  const effects: PanelEffect[] = []

  if (pending !== null && previewOpenRequestForSession(pending, sessionId) && savedTab !== 'files' && sameRootPath(pending.root, root) && pending.seq > handledOpenSeq) {
    const entry: PanelEntry = {
      name: pending.name,
      type: 'file',
      path: `${root.replace(/\/+$/, '')}/${pending.rel}`,
      rel: pending.rel,
      size: null,
    }
    effects.push({ kind: 'open-pending', entry, resetViews: false })
    effects.push({ kind: 'save-tab', sessionId, root, tab: 'preview' })
    return {
      tab: 'preview',
      previewRef: { root, rel: pending.rel, name: pending.name, size: null },
      followSessionRoot: false,
      handledOpenSeq: pending.seq,
      effects,
    }
  }

  if (shouldRestorePreview(savedPreview, root) && savedTab !== 'files') {
    effects.push({ kind: 'restore-saved', entry: entryFromRef(savedPreview), saved: savedPreview })
    return {
      tab: 'preview',
      previewRef: { root: savedPreview.root, rel: savedPreview.rel, name: savedPreview.name, size: savedPreview.size },
      followSessionRoot: false,
      handledOpenSeq,
      effects,
    }
  }

  // 无可恢复预览:切会话时旧会话内存预览绝不带入新会话(本 bug 的核心)。
  // 同会话内、无切换时,内存预览是用户正在看的外部预览,保留内容只回文件页。
  const keepCurrent = !switchedSession && currentPreview !== null
  if (keepCurrent) {
    return { tab: 'files', previewRef: currentPreview, followSessionRoot, handledOpenSeq, effects }
  }
  const fallbackTab: PreviewTab = savedTab === 'preview' ? 'files' : (savedTab ?? 'files')
  return { tab: fallbackTab, previewRef: null, followSessionRoot: true, handledOpenSeq, effects }
}

export function panelReducer(state: PanelState, action: PanelAction): PanelTransition {
  switch (action.type) {
    case 'MARK_HANDLED':
      return { state: { ...state, handledOpenSeq: Math.max(state.handledOpenSeq, action.seq) }, effects: [] }

    case 'SET_FOLLOW':
      return { state: { ...state, followSessionRoot: action.follow }, effects: [] }

    case 'APPLY_RESTORE':
      return {
        state: {
          ...state,
          tab: action.tab,
          previewRef: action.previewRef,
          followSessionRoot: action.followSessionRoot,
          handledOpenSeq: Math.max(state.handledOpenSeq, action.handledOpenSeq),
        },
        effects: [],
      }

    case 'PREVIEW_REF_SET':
      return { state: { ...state, previewRef: action.ref }, effects: [] }

    case 'SET_TAB':
      return {
        state: { ...state, sessionId: action.sessionId, root: action.root, tab: action.tab },
        effects: [{ kind: 'save-tab', sessionId: action.sessionId, root: action.root, tab: action.tab }],
      }

    case 'FOLLOW_CWD': {
      if (!state.followSessionRoot) return { state, effects: [] }
      if (action.root === state.root) return { state, effects: [] }
      return { state: { ...state, root: action.root }, effects: [] }
    }

    case 'OPEN_PREVIEW': {
      const ref = refFromEntry(action.entry, action.previewRoot)
      return {
        state: {
          ...state,
          sessionId: action.sessionId,
          root: action.root,
          tab: 'preview',
          previewRef: ref,
          followSessionRoot: false,
        },
        effects: [
          ...(ref ? [{ kind: 'save-tab' as const, sessionId: action.sessionId, root: action.root, tab: 'preview' as const }] : []),
        ],
      }
    }

    case 'CLOSE_PREVIEW': {
      const effects: PanelEffect[] = [
        { kind: 'clear-saved-preview', sessionId: action.sessionId, root: action.root },
        { kind: 'save-tab', sessionId: action.sessionId, root: action.workspaceRoot ?? action.root, tab: 'files' },
      ]
      return {
        state: {
          ...state,
          sessionId: action.sessionId,
          root: action.workspaceRoot ?? state.root,
          tab: 'files',
          previewRef: null,
          followSessionRoot: true,
        },
        effects,
      }
    }

    case 'PREVIEW_LOAD_FAILED': {
      if (state.previewRef === null || state.previewRef.rel !== action.rel) return { state, effects: [] }
      return {
        state: { ...state, tab: 'files', previewRef: null },
        effects: [
          { kind: 'clear-saved-preview', sessionId: action.sessionId, root: action.root },
          { kind: 'save-tab', sessionId: action.sessionId, root: action.root, tab: 'files' },
        ],
      }
    }

    case 'TAKEOVER_REQUEST': {
      const req = action.request
      if (req.seq <= state.handledOpenSeq) return { state, effects: [] }
      // 请求带着发起会话:别的会话(旧面板/旧标签晚到)不能消费。
      if (!previewOpenRequestForSession(req, action.sessionId)) return { state, effects: [] }
      // 显式打开请求:停留在该根,先切 preview 页签;根不一致时只切根不标已处理,
      // 等 ROOT_CHANGED 的 pending 分支真正打开时再标。
      if (action.root === null || !sameRootPath(req.root, action.root)) {
        return {
          state: { ...state, sessionId: action.sessionId, tab: 'preview', previewRef: state.previewRef, followSessionRoot: false, root: req.root },
          effects: [
            { kind: 'save-tab', sessionId: action.sessionId, root: action.root, tab: 'preview' },
          ],
        }
      }
      const entry: PanelEntry = {
        name: req.name,
        type: 'file',
        path: `${action.root.replace(/\/+$/, '')}/${req.rel}`,
        rel: req.rel,
        size: null,
      }
      return {
        state: {
          ...state,
          sessionId: action.sessionId,
          root: action.root,
          tab: 'preview',
          previewRef: { root: action.root, rel: req.rel, name: req.name, size: null },
          followSessionRoot: false,
          handledOpenSeq: req.seq,
        },
        effects: [
          { kind: 'open-pending', entry, resetViews: true },
          { kind: 'save-tab', sessionId: action.sessionId, root: action.root, tab: 'preview' },
        ],
      }
    }

    case 'SESSION_CHANGED':
    case 'ROOT_CHANGED': {
      // 本动作只更新会话/根/工作区根标记与跟随重置;
      // 恢复决策由组件在 effect 中查 previewState 后调用 decideRootRestore 完成
      // (reducer 保持纯函数且不依赖 IO 快照,便于独立单测)。
      // 切会话时旧会话 previewRef 立即清空,杜绝 carry-over(恢复决策随后按目标会话快照重建)。
      const switched = action.type === 'SESSION_CHANGED' && state.sessionId !== action.sessionId
      return {
        state: {
          ...state,
          sessionId: action.sessionId,
          root: action.root,
          workspaceRoot: action.workspaceRoot,
          previewRef: switched ? null : state.previewRef,
          followSessionRoot: switched ? true : state.followSessionRoot,
        },
        effects: [],
      }
    }

    default:
      return { state, effects: [] }
  }
}

/** 把当前(即将离开的)会话状态序列化为持久化入参:纯函数,供组件在 cleanup 中调用。 */
export function snapshotForPersist(state: PanelState): { sessionId: string | null; root: string | null; preview: PanelPreviewRef | null; tab: PreviewTab } {
  return { sessionId: state.sessionId, root: state.root, preview: state.previewRef, tab: state.tab }
}
