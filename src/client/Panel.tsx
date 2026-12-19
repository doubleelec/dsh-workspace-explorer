import { useCallback, useEffect, useRef, useState } from 'react'
  import { displayPath, fmtSize, mediaTypeOf, rootFromEntryPath, sameRootPath, visibleEntries } from './format'
  import { ARM_MS, MENU_MS, decideDrop, decideGesture, type GesturePhase } from './gesture'
  import { MARKER } from './workspace'
 import { isHtmlFile } from './html'
 import { api } from './hostApi'
 import { tr } from './i18n'
 import { isMarkdownFile, parseMarkdown } from './markdown'
 
 import { MediaPreview } from './MediaPreview'
 import { renderMdBlocks } from './mdRender'
 import {
   decideRootRestore,
   initialPanelState,
   panelReducer,
   snapshotForPersist,
   type PanelAction,
   type PanelState,
   type PanelTransition,
 } from './panelReducer'
import {
  clearPreviewOpenRequest,
  getLatestPreviewOpenRequest,
  getSavedBrowse,
  getSavedHtmlView,
  getSavedMdView,
  getSavedPreview,
  getSavedTab,
  previewOpenRequestForSession,
  saveBrowse,
   saveHtmlView,
   saveMdView,
   savePreviewRef,
   savePreviewTab,
   subscribePreviewOpen,
 } from './previewState'
 import { SettingsView } from './SettingsView'
 import * as store from './store'
 import { C } from './styles'
 import { WHOLE_MAX } from './takeover'
 import type { ListResult, PeekResult, WsEntry } from './types'
 import { ChevronSvg, TabFolderSvg, GearSvg, iconFor } from './icons'
 import {
   closeDrawer,
   fetchAllFiles,
   getActiveSessionId,
   getBridge,
   getEffectiveRoot,
   getWorkspacesSvc,
   invalidateFileCache,
   setActiveRoot,
   setCfg,
   resetCfg,
   useActiveCwd,
   useActiveSessionId,
   useEffectiveRoot,
   type FlatFile,
 } from './workspace'
// Delegates to store (single source of truth)
// ---------- 右侧面板(顶部 Tab:文件 / 设置) ----------
// 注意:DSH 0.2 起 slot 传空 props,不再注入 useSessions/useWorkspaces;
// root/cwd 改经 useEffectiveRoot()/useActiveCwd() 从 cordis 服务订阅。
export function Panel(props: {
  onDraggingChange: (v: 'file' | 'dir' | null) => void
  fullscreen: boolean
  onToggleFullscreen: () => void
}) {
  const cwd = useActiveCwd() ?? undefined
  // 当前会话 id(预览记忆分桶 key;未知时 previewState 退根目录桶)
  const sessionId = useActiveSessionId()
  // 浏览滚动容器(文件树 / 预览正文):恢复时定位、离开时由 scroll 事件回写桶。
  // previewContainerRef 是外层 preview-tab(overflow:hidden,不可滚),只作查找根;
  // 真正可滚的是内层 md/pre,findPreviewScrollHost 在其后代里定位。
  const treeRef = useRef<HTMLDivElement | null>(null)
  const previewContainerRef = useRef<HTMLDivElement | null>(null)
  const previewScrollHostRef = useRef<HTMLElement | null>(null)
  const findPreviewScrollHost = useCallback((): HTMLElement | null => {
    if (previewScrollHostRef.current && document.contains(previewScrollHostRef.current)) return previewScrollHostRef.current
    const rootEl = previewContainerRef.current
    if (!rootEl) return null
    const found = rootEl.querySelector<HTMLElement>(`.${C('dshwe-md')}, .${C('dshwe-preview-pre')}`)
    if (found) previewScrollHostRef.current = found
    return found
  }, [])

  const effRoot = useEffectiveRoot()
  // 会话/根/页签/预览恢复状态机(Ticket 02 接线):状态本源在此,无 ref 镜像。
  // root/tab 等由 panelState 派生;dispatchPanel 同步计算 transition 并执行 effects,
  // 命令式回调因此总能读到最新状态(替代原 tabRef/previewRef/followSessionRootRef 处理器)。
  const panelRef = useRef<PanelState>(initialPanelState(sessionId, effRoot, cwd ?? effRoot, getSavedTab(getActiveSessionId(), getEffectiveRoot())))
  const [panelTick, setPanelTick] = useState(0)
  const panel = panelRef.current
  void panelTick
  const root = panel.root
  const tab = panel.tab
  const dispatchPanel = useCallback((action: PanelAction): PanelTransition => {
    const transition = panelReducer(panelRef.current, action)
    panelRef.current = transition.state
    setPanelTick((n) => n + 1)
    return transition
  }, [])
  const setRoot = useCallback((r: string | null): void => {
    dispatchPanel({ type: panelRef.current.sessionId === null ? 'ROOT_CHANGED' : 'ROOT_CHANGED', sessionId: panelRef.current.sessionId, root: r, workspaceRoot: panelRef.current.workspaceRoot })
  }, [dispatchPanel])
  const setTab = useCallback((t: 'files' | 'preview' | 'settings'): void => {
    const cur = panelRef.current
    dispatchPanel({ type: 'SET_TAB', tab: t, sessionId: cur.sessionId, root: cur.root })
  }, [dispatchPanel])
  const [dirs, setDirs] = useState<Record<string, { loading: boolean; error: string | null; entries: WsEntry[]; truncated: boolean }>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [filter, setFilter] = useState('')
  const [preview, setPreview] = useState<{ entry: WsEntry; loading: boolean; data: PeekResult | null; error: string | null; page: number; mode: 'preview' | 'edit'; editContent: string; dirty: boolean; saving: boolean; saveError: string | null } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selAnchor, setSelAnchor] = useState<string | null>(null)
  // 右键文件操作:菜单锚点(相对面板)、行内改名状态与上一次失败原因。
  const [menu, setMenu] = useState<{ x: number; y: number; target: WsEntry | null } | null>(null)
  const [renaming, setRenaming] = useState<{ rel: string; value: string } | null>(null)
  const [opError, setOpError] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const panelRootRef = useRef<HTMLDivElement | null>(null)
  const renameCommitGuardRef = useRef(false)
  const gestureRef = useRef<{
    start: number
    x: number
    y: number
    dx: number
    dy: number
    dropRel: string | null
    dropType: string | null
    dropComposer: boolean
    entry: WsEntry
    phase: GesturePhase
    timer: ReturnType<typeof setTimeout>
  } | null>(null)
  const [gestureArmed, setGestureArmed] = useState<string | null>(null)
  const [touchBlocked, setTouchBlocked] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const gestureMenuRelRef = useRef<string | null>(null)
  const suppressClickRef = useRef(false)
  const clipboard = store.useClipboard()
  const dirsRef = useRef(dirs)
  dirsRef.current = dirs
  const previewRef = useRef(preview)
  previewRef.current = preview
  // 每次发起预览加载都带一个序号;只有最后一次请求可以写入预览状态。
  // 全局刷新会再次读取当前文件,旧请求后到时不能覆盖已刷新的内容。
  const previewLoadSeqRef = useRef(0)
  // MD/HTML 渲染视图切换(切文件时重置为渲染视图;重开弹窗时恢复记忆)
  const [mdView, setMdView] = useState<'rendered' | 'source'>(() => getSavedMdView())
  const [htmlView, setHtmlView] = useState<'rendered' | 'source'>(() => getSavedHtmlView())
  // 预览字体缩放(档位记忆在本文件模块级,切文件/重开不丢;纯展示,不动 host)
  const [fontStep, setFontStep] = useState(0)
  const fontScale = [0.85, 1, 1.18, 1.36, 1.56][Math.min(Math.max(fontStep + 1, 0), 4)] ?? 1
  const fontDec = (): void => setFontStep((s) => Math.max(-1, s - 1))
  const fontInc = (): void => setFontStep((s) => Math.min(3, s + 1))
  const c = store.useCfg()

  useEffect(() => {
    if (menu === null) return
    const onDown = (ev: PointerEvent): void => {
      if (menuRef.current !== null && !menuRef.current.contains(ev.target as Node)) setMenu(null)
    }
    const onKey = (ev: KeyboardEvent): void => { if (ev.key === 'Escape') setMenu(null) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])
  useEffect(() => { setMenu(null); setRenaming(null) }, [root, tab])
  useEffect(() => () => {
    const pending = gestureRef.current
    if (pending !== null) clearTimeout(pending.timer)
  }, [])

  // 会话切换/根跟随:统一走状态机。切会话时 reducer 清 previewRef 并重置跟随,
  // 随后根 effect 按目标会话快照做恢复决策(见下方 root effect)。跟随关闭时
  // SESSION_CHANGED 仍重置跟随,但根 effect 的 FOLLOW_CWD 不再改根。
  const prevSessionForPanelRef = useRef<string | null>(sessionId)
  useEffect(() => {
    if (prevSessionForPanelRef.current !== sessionId) {
      prevSessionForPanelRef.current = sessionId
      dispatchPanel({ type: 'SESSION_CHANGED', sessionId, root: panelRef.current.root, workspaceRoot: (cwd ?? effRoot) ?? panelRef.current.workspaceRoot })
    }
  }, [sessionId, cwd, effRoot, dispatchPanel])
  // root 默认跟随会话 cwd(单工作区唯一现实场景);跟随关闭时不改根。
  useEffect(() => {
    if (!panelRef.current.followSessionRoot) return
    const cand = cwd ?? effRoot
    if (cand !== panelRef.current.root) {
      dispatchPanel({ type: 'FOLLOW_CWD', root: cand })
    }
  }, [cwd, effRoot, dispatchPanel])
  // 会话切换必须同步切换根 effect 的依赖:SESSION_CHANGED 若先运行但 FOLLOW_CWD
  // 随后才改 root,React 会把两部分合并后只执行一轮根 effect,switchedSession
  // 会被误判为 false(旧快照 sessionId 已被 SESSION_CHANGED 改成新会话)。
  // 该同步 effect 声明在根 effect 之前,先把跟随状态和根迁到目标会话,再由
  // 根 effect 按目标会话快照完成恢复/清空。
  const prevSessionRootSyncRef = useRef(sessionId)
  useEffect(() => {
    if (prevSessionRootSyncRef.current !== sessionId) {
      prevSessionRootSyncRef.current = sessionId
      const cand = cwd ?? effRoot
      if (cand !== null && cand !== undefined) {
        if (panelRef.current.sessionId === sessionId && !panelRef.current.followSessionRoot && !sameRootPath(cand, panelRef.current.root ?? '')) {
          // 外部预览已停用跟随:切会话仍必须回到目标会话 cwd,
          // 否则根 effect 只看到 cwd 变化而误用本轮 switchedSession=false。
          dispatchPanel({ type: 'FOLLOW_CWD', root: cand })
        }
      }
    }
  }, [sessionId, cwd, effRoot, dispatchPanel])

  const loadDir = useCallback(async (r: string, rel: string) => {
    setDirs((d) => ({ ...d, [rel]: { loading: true, error: null, entries: d[rel]?.entries ?? [], truncated: false } }))
    try {
      const res = await api<ListResult>('list', { path: r, rel })
      if (!res.ok) throw new Error(res.error ?? 'unknown')
      setDirs((d) => ({ ...d, [rel]: { loading: false, error: null, entries: res.entries ?? [], truncated: res.truncated === true } }))
    } catch (err) {
      setDirs((d) => ({ ...d, [rel]: { loading: false, error: String((err as Error)?.message ?? err), entries: [], truncated: false } }))
    }
  }, [])

  // 离开前持久化入参由状态机 snapshotForPersist 提供(tab/previewRef);
  // 浏览位置(展开/滚动/搜索词)仍是展示状态,经 refs 镜像供 cleanup 读取。
  const expandedRef = useRef(expanded)
  expandedRef.current = expanded
  const filterRef = useRef(filter)
  filterRef.current = filter
  const treeScrollRef = useRef(0)
  const previewScrollRef = useRef(0)
  const persistPanelSnapshot = useCallback((snap: { sessionId: string | null; root: string | null; preview: { root: string; rel: string; name: string; size: number | null } | null; tab: 'files' | 'preview' | 'settings' }): void => {
    savePreviewTab(snap.sessionId, snap.root, snap.tab)
    if (snap.preview) {
      savePreviewRef(snap.sessionId, snap.preview.root, snap.preview.rel, snap.preview.name, snap.preview.size)
    }
    saveBrowse(snap.sessionId, snap.root, {
      expanded: Object.keys(expandedRef.current).filter((k) => expandedRef.current[k]),
      treeScrollTop: treeScrollRef.current,
      previewScrollTop: previewScrollRef.current,
      filter: filterRef.current,
    })
  }, [])

  // 根切换/会话切换恢复:决策走 decideRootRestore(纯函数),targets 均读目标会话快照。
  // cleanup 用进入本轮 effect 时的状态机快照持久化旧会话(切走再切回原样恢复)。
  // loadPreviewPage 在下方定义,经 ref 桥接(Ticket 03 将全量收敛)。
  const loadPreviewPageRef = useRef<(entry: WsEntry, page: number, keepMode?: boolean) => Promise<boolean>>(async () => false)
  useEffect(() => {
    if (root === null) return
    const prevSnapshot = snapshotForPersist(panelRef.current)
    // 本轮 effect 视为"离开上一会话/根"的 cleanup 基准已由 prevSnapshot 捕获;
    // 会话切换时 SESSION_CHANGED 已清 previewRef,这里按目标会话快照重建决策。
    const switchedSession = prevSnapshot.sessionId !== sessionId
    const workspaceRoot = cwd ?? effRoot ?? panelRef.current.workspaceRoot
    dispatchPanel({ type: 'ROOT_CHANGED', sessionId, root, workspaceRoot })
    setDirs({}); setSelected(new Set()); setSelAnchor(null)
    // 恢复只读目标文件树根(workspaceRoot=cwd??effRoot)对应的会话桶。
    // root 是渲染期的树根,在跨会话 transition 中可能仍为上一会话根;
    // 若用它读桶会把 A 的外部预览恢复到 B。
    const restoreRoot = workspaceRoot ?? root
    const browse = getSavedBrowse(sessionId, restoreRoot)
    const restoredExpanded: Record<string, boolean> = {}
    for (const rel of browse.expanded) restoredExpanded[rel] = true
    setExpanded(restoredExpanded)
    setFilter(browse.filter)
    void loadDir(restoreRoot, '')
    for (const rel of browse.expanded) { if (rel !== '') void loadDir(restoreRoot, rel) }
    treeScrollRef.current = browse.treeScrollTop
    previewScrollRef.current = browse.previewScrollTop
    const raf = requestAnimationFrame(() => {
      if (treeRef.current) treeRef.current.scrollTop = browse.treeScrollTop
    })
    // 同步给桥接引用当前根的 loadPreviewPage:effect 声明顺序为桥接更新在根
    // effect 之前,新根首轮恢复若沿用桥就会按旧 root 发请求。此处显式更新,
    // 使 restore-saved/open-pending 在同一 effect tick 内拿到当前根版本。
    loadPreviewPageRef.current = async (entry, page, keepMode) => {
      const seq = ++previewLoadSeqRef.current
      const currentRoot = panelRef.current.root
      const tooLarge = (entry.size ?? 0) > WHOLE_MAX
      const pRoot = rootFromEntryPath(entry.path, entry.rel, null) ?? currentRoot ?? ''
      setPreview((prev) => ({
        entry, loading: true, data: null, error: null, page,
        mode: keepMode && prev?.entry.rel === entry.rel ? prev.mode : 'preview',
        editContent: keepMode && prev?.entry.rel === entry.rel ? prev.editContent : '',
        dirty: keepMode && prev?.entry.rel === entry.rel ? prev.dirty : false,
        saving: false, saveError: null,
      }))
      try {
        const res = tooLarge
          ? await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, offset: page * 200, limit: 200 })
          : await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, whole: true })
        if (!res.ok) throw new Error(res.error ?? 'unknown')
        if (seq !== previewLoadSeqRef.current) return true
        setPreview((prev) => ({
          entry, loading: false, data: res, error: null, page,
          mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
          editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
          dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
          saving: false, saveError: null,
        }))
        const wantScroll = previewScrollRef.current
        if (wantScroll > 0) {
          requestAnimationFrame(() => {
            if (previewScrollRef.current !== wantScroll) return
            const inner = findPreviewScrollHost()
            if (inner) inner.scrollTop = wantScroll
            previewScrollRef.current = 0
          })
        }
        return true
      } catch (err) {
        if (seq !== previewLoadSeqRef.current) return false
        setPreview((prev) => ({
          entry, loading: false, data: null, error: String((err as Error)?.message ?? err), page,
          mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
          editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
          dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
          saving: false, saveError: null,
        }))
        return false
      }
    }
    const pending = getLatestPreviewOpenRequest()
    const decision = decideRootRestore({
      sessionId,
      root: restoreRoot,
      savedTab: getSavedTab(sessionId, restoreRoot),
      savedPreview: getSavedPreview(sessionId, restoreRoot),
      pending,
      handledOpenSeq: panelRef.current.handledOpenSeq,
      currentPreview: switchedSession ? null : panelRef.current.previewRef,
      switchedSession,
      followSessionRoot: panelRef.current.followSessionRoot,
    })
    dispatchPanel({ type: 'APPLY_RESTORE', tab: decision.tab, previewRef: decision.previewRef, followSessionRoot: decision.followSessionRoot, handledOpenSeq: decision.handledOpenSeq })
    // pending 是模块级一次性请求:一旦被本会话的恢复决策消费就作废,
    // 否则 Panel 关抽屉/切会话卸载重挂后会把旧请求当待办重放。
    if (pending !== null && decision.handledOpenSeq === pending.seq) clearPreviewOpenRequest(pending.seq)
    for (const effect of decision.effects) {
      if (effect.kind === 'save-tab') savePreviewTab(effect.sessionId, effect.root, effect.tab)
      else if (effect.kind === 'open-pending') {
        void loadPreviewPageRef.current(effect.entry, 0)
      } else if (effect.kind === 'restore-saved') {
        setMdView(getSavedMdView())
        setHtmlView(getSavedHtmlView())
        void loadPreviewPageRef.current(effect.entry, 0).then((ok) => {
          if (!ok) {
            dispatchPanel({ type: 'PREVIEW_LOAD_FAILED', sessionId, root: restoreRoot, rel: effect.entry.rel })
            /*clearSavedPreview(sessionId, root)*/
            savePreviewTab(sessionId, restoreRoot, 'files')
            setPreview(null)
          }
        })
      }
    }
    if (decision.previewRef === null && decision.effects.every((e) => e.kind !== 'open-pending' && e.kind !== 'restore-saved')) {
      setPreview(null)
    }
    setActiveRoot(restoreRoot)
    return () => {
      cancelAnimationFrame(raf)
      // 用进入本轮前的快照持久化旧会话/旧根;浏览位置读展示镜像最新值。
      // 但即时保存已可能写入更新状态:用离开时状态机中的 tab/preview
      // 覆盖同一会话/根下的旧快照,避免 cleanup 把切换后打开的预览冲回 files/null。
      const leaving = panelRef.current
      const sameSessionRoot = leaving.sessionId === prevSnapshot.sessionId && leaving.root === prevSnapshot.root
      persistPanelSnapshot(sameSessionRoot
        ? { ...prevSnapshot, tab: leaving.tab, preview: leaving.previewRef }
        : prevSnapshot)
      setActiveRoot(null)
    }
  }, [root, sessionId, loadDir, dispatchPanel, persistPanelSnapshot, cwd, effRoot])

  // 噪声目录开关变化时,重新加载已展开的目录 + 清除 @ 触发源的文件缓存
  const prevHideNoiseRef = useRef(c.hideNoise)
  useEffect(() => {
    if (prevHideNoiseRef.current === c.hideNoise) return
    prevHideNoiseRef.current = c.hideNoise
    if (root === null) return
    void loadDir(root, '')
    Object.keys(expandedRef.current).forEach((rel) => { if (rel !== '') void loadDir(root, rel) })
    invalidateFileCache()
  }, [c.hideNoise, root, loadDir])

  const toggle = (rel: string): void => {
    const willExpand = !expanded[rel]
    setExpanded((e) => { const n = { ...e }; if (willExpand) n[rel] = true; else delete n[rel]; return n })
    if (willExpand && root) void loadDir(root, rel)
  }
  const refresh = (): void => {
    if (root === null) return
    void loadDir(root, '')
    Object.keys(expanded).forEach((rel) => { if (rel !== '') void loadDir(root, rel) })
    const cur = previewRef.current
    // 未保存的编辑不能被静默覆盖;其余状态按磁盘内容重读且保持当前模式。
    if (cur !== null && !(cur.mode === 'edit' && cur.dirty)) {
      void loadPreviewPageRef.current(cur.entry, cur.page, true)
    }
  }

  // ---------- 右键文件操作:复制 / 剪切 / 粘贴 / 改名 / 删除 ----------
  type OpPair = { from: string; to: string }
  type OpResult = { ok: boolean; error?: string; rel?: string; moved?: OpPair[]; copied?: OpPair[] }
  const nameFromRel = (rel: string): string => rel.slice(rel.lastIndexOf('/') + 1)
  const parentFromRel = (rel: string): string => {
    const i = rel.lastIndexOf('/')
    return i < 0 ? '' : rel.slice(0, i)
  }
  const opErrorText = (code?: string): string => {
    switch (code) {
      case 'target-exists': return tr('ops.err.exists')
      case 'into-self': return tr('ops.err.intoSelf')
      case 'duplicate-target': return tr('ops.err.duplicate')
      case 'bad-name': return tr('ops.err.badName')
      case 'bad-rel': case 'missing-root': case 'missing-source': case 'not-directory': return tr('ops.err.invalid')
      default: return tr('ops.fail') + (code ?? 'unknown')
    }
  }

  const refreshAfterOp = useCallback((changes: OpPair[] = []): void => {
    if (root === null) return
    invalidateFileCache()
    for (const rel of Object.keys(dirsRef.current)) void loadDir(root, rel)
    const cur = previewRef.current
    const hit = changes.find((change) => cur?.entry.rel === change.from)
    if (cur === null || hit === undefined) return
    const pRoot = rootFromEntryPath(cur.entry.path, cur.entry.rel, root) ?? root
    const name = nameFromRel(hit.to)
    const entry: WsEntry = { ...cur.entry, rel: hit.to, name, path: pRoot.replace(/\/+$/, '') + '/' + hit.to }
    savePreviewRef(sessionId, pRoot, hit.to, name, cur.entry.size)
    dispatchPanel({ type: 'PREVIEW_REF_SET', ref: { root: pRoot, rel: hit.to, name, size: cur.entry.size } })
    void loadPreviewPageRef.current(entry, 0)
  }, [root, loadDir, sessionId, dispatchPanel])

  const openMenuAt = (ev: React.MouseEvent, target: WsEntry | null): void => {
    ev.preventDefault()
    ev.stopPropagation()
    // 手机浏览器会在长按时自己合成 contextmenu(约 400~600ms),与武装震动撞车。
    // 触摸按压进行中(或紧随其后)吞掉合成事件:菜单只由状态机在静止阈值统一弹出。
    if (gestureRef.current !== null || suppressClickRef.current) return
    openMenu(target, ev.clientX, ev.clientY)
  }
  const openMenu = (target: WsEntry | null, clientX: number, clientY: number): void => {
    if (target !== null && !selected.has(target.rel)) {
      setSelected(new Set([target.rel]))
      setSelAnchor(target.rel)
    }
    const rect = panelRootRef.current?.getBoundingClientRect()
    setOpError(null)
    setMenu({
      x: rect ? Math.max(4, Math.min(clientX - rect.left, Math.max(4, rect.width - 156))) : clientX,
      y: rect ? Math.max(4, Math.min(clientY - rect.top, Math.max(4, rect.height - 176))) : clientY,
      target,
    })
  }
  const vibrateArm = (): void => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(15)
  }

  // 手机浏览器没有右键:触摸走状态机(400ms 武装、1200ms 静止弹菜单、明显移动进入拖动)。
  // 只有 armed/dragging 状态的行才 draggable,防止长按菜单同时发射引用。
  // 一旦进入过 armed/dragging/menu,这次按压结束后的 click 一律吞掉(预览只属于轻点)。
  const clearGesture = (): void => {
    const pending = gestureRef.current
    if (pending !== null) clearTimeout(pending.timer)
    gestureRef.current = null
    setGestureArmed(null)
    setTouchBlocked(null)
  }
  const finishGestureWithMenu = (pending: NonNullable<typeof gestureRef.current>): void => {
    clearTimeout(pending.timer)
    suppressClickRef.current = true
    gestureMenuRelRef.current = pending.entry.rel
    gestureRef.current = null
    setGestureArmed(null)
    setTouchBlocked(null)
    openMenu(pending.entry, pending.x, pending.y)
  }
  const applyGesturePhase = (pending: NonNullable<typeof gestureRef.current>, next: GesturePhase): void => {
    pending.phase = next
    if (next === 'armed') {
      suppressClickRef.current = true
      setGestureArmed(pending.entry.rel)
      setTouchBlocked(null)
      vibrateArm()
    } else if (next === 'menu') finishGestureWithMenu(pending)
    else if (next === 'dragging' || next === 'cancelled') {
      if (next === 'dragging') suppressClickRef.current = true
      clearTimeout(pending.timer)
    }
  }
  const onRowTouchStart = (ev: React.TouchEvent, entry: WsEntry): void => {
    if (ev.touches.length !== 1) return
    clearGesture()
    suppressClickRef.current = false
    gestureMenuRelRef.current = null
    setTouchBlocked(entry.rel)
    const x = ev.touches[0].clientX
    const y = ev.touches[0].clientY
    const pending = { start: Date.now(), x, y, dx: 0, dy: 0, dropRel: null as string | null, dropType: null as string | null, dropComposer: false, entry, phase: 'idle' as GesturePhase, timer: 0 as unknown as ReturnType<typeof setTimeout> }
    const tick = (): void => {
      const cur = gestureRef.current
      if (cur === null) return
      const next = decideGesture(cur.phase, { elapsed: Date.now() - cur.start, dx: cur.dx, dy: cur.dy })
      if (next !== cur.phase) applyGesturePhase(cur, next)
      if (gestureRef.current === cur && cur.phase !== 'menu' && cur.phase !== 'dragging' && cur.phase !== 'cancelled') cur.timer = setTimeout(tick, 50)
    }
    pending.timer = setTimeout(tick, 50)
    gestureRef.current = pending
  }
  const onRowTouchMove = (ev: React.TouchEvent): void => {
    const pending = gestureRef.current
    if (pending === null || ev.touches.length !== 1) return
    const touch = ev.touches[0]
    pending.dx = touch.clientX - pending.x
    pending.dy = touch.clientY - pending.y
    if (pending.phase === 'armed' || pending.phase === 'dragging') {
      // 已武装:接管触摸,阻止浏览器滚动,按手指位置判定落点
      ev.preventDefault()
      updateTouchDropTarget(touch.clientX, touch.clientY, pending)
    }
    const next = decideGesture(pending.phase, {
      elapsed: Date.now() - pending.start,
      dx: pending.dx,
      dy: pending.dy,
    })
    if (next === pending.phase) return
    applyGesturePhase(pending, next)
  }
  const rowAtPoint = (clientX: number, clientY: number): HTMLElement | null => {
    const panel = panelRootRef.current
    if (panel === null) return null
    const el = elementAtPoint(clientX, clientY)
    if (!(el instanceof HTMLElement)) return null
    const row = el.closest('[data-dshwe-row]') as HTMLElement | null
    return row !== null && panel.contains(row) ? row : null
  }
  const elementAtPoint = (clientX: number, clientY: number): HTMLElement | null => {
    if (typeof document.elementFromPoint !== 'function') return null
    const el = document.elementFromPoint(clientX, clientY)
    return el instanceof HTMLElement ? el : null
  }
  const updateTouchDropTarget = (clientX: number, clientY: number, pending: NonNullable<typeof gestureRef.current>): void => {
    const row = rowAtPoint(clientX, clientY)
    const rel = row?.dataset.dshweRel ?? null
    const type = row?.dataset.dshweType ?? null
    const action = rel !== null && type !== null ? decideDrop({ root, rel: pending.entry.rel, type: pending.entry.type }, rel, type, root) : { kind: 'ignore' as const }
    setDropTarget(action.kind === 'move' ? rel : null)
    pending.dropRel = action.kind === 'move' ? rel : null
    pending.dropType = action.kind === 'move' ? type : null
    pending.dropComposer = false
    if (action.kind !== 'move') {
      const el = elementAtPoint(clientX, clientY)
      pending.dropComposer = el instanceof HTMLElement && !!el.closest('[data-composer-card] textarea')
    }
  }
  const onRowTouchEnd = (ev: React.TouchEvent, cancelled = false): void => {
    const pending = gestureRef.current
    clearGesture()
    setDropTarget(null)
    if (pending === null || cancelled) return
    if (pending.phase !== 'armed' && pending.phase !== 'dragging') return
    const touch = ev.changedTouches?.[0]
    if (touch) updateTouchDropTarget(touch.clientX, touch.clientY, pending)
    void finishTouchDrop(pending)
  }
  const finishTouchDrop = async (pending: NonNullable<typeof gestureRef.current>): Promise<void> => {
    if (pending.dropRel === null) {
      if (pending.dropComposer) insertMarker(pending.entry)
      return
    }
    const action = decideDrop({ root, rel: pending.entry.rel, type: pending.entry.type }, pending.dropRel, pending.dropType ?? 'file', root)
    if (action.kind !== 'move') return
    try {
      const res = await api<OpResult>('move', { root: action.root, sources: [action.source], destRel: action.destRel })
      if (!res.ok) { setOpError(opErrorText(res.error)); return }
      setSelected(new Set())
      setSelAnchor(null)
      refreshAfterOp(res.moved ?? [])
    } catch (err) {
      setOpError(tr('ops.fail') + String((err as Error)?.message ?? err))
    }
  }

  const copySelection = (mode: 'copy' | 'cut'): void => {
    if (root === null || menu === null) return
    const rels = menu.target !== null && !selected.has(menu.target.rel) ? [menu.target.rel] : [...selected]
    if (rels.length === 0) return
    store.setClipboard({ root, rels, mode })
    setMenu(null)
  }

  const pasteAt = async (): Promise<void> => {
    if (menu === null || root === null) return
    const clip = store.getClipboard()
    if (clip === null || !sameRootPath(clip.root, root)) {
      setOpError(tr('ops.err.root'))
      setMenu(null)
      return
    }
    const target = menu.target
    const destRel = target === null ? '' : (target.type === 'directory' ? target.rel : parentFromRel(target.rel))
    const method = clip.mode === 'cut' ? 'move' : 'copy'
    setMenu(null)
    try {
      const res = await api<OpResult>(method, { root, sources: clip.rels, destRel })
      if (!res.ok) { setOpError(opErrorText(res.error)); return }
      if (clip.mode === 'cut') store.clearClipboard()
      setSelected(new Set())
      setSelAnchor(null)
      // copy 保留原预览;cut 才把被移动的预览改到新路径。
      refreshAfterOp(clip.mode === 'cut' ? (res.moved ?? []) : [])
    } catch (err) {
      setOpError(tr('ops.fail') + String((err as Error)?.message ?? err))
    }
  }

  const startRename = (entry: WsEntry): void => {
    renameCommitGuardRef.current = false
    setRenaming({ rel: entry.rel, value: entry.name })
    setMenu(null)
  }

  const commitRename = async (): Promise<void> => {
    const current = renaming
    if (current === null || root === null || renameCommitGuardRef.current) return
    renameCommitGuardRef.current = true
    setRenaming(null)
    const newName = current.value.trim()
    if (newName === '' || newName === nameFromRel(current.rel)) return
    try {
      const res = await api<OpResult>('rename', { root, rel: current.rel, newName })
      if (!res.ok || typeof res.rel !== 'string') { setOpError(opErrorText(res.error)); return }
      setSelected(new Set())
      setSelAnchor(null)
      refreshAfterOp([{ from: current.rel, to: res.rel }])
    } catch (err) {
      setOpError(tr('ops.fail') + String((err as Error)?.message ?? err))
    }
  }

  const deleteSelection = async (): Promise<void> => {
    if (root === null || menu === null) return
    const rels = menu.target !== null && !selected.has(menu.target.rel) ? [menu.target.rel] : [...selected]
    if (rels.length === 0) return
    if (!window.confirm(tr('ops.confirm.delete', { n: rels.length }))) { setMenu(null); return }
    setMenu(null)
    try {
      const res = await api<{ ok: boolean; error?: string; deleted?: string[] }>('delete', { root, sources: rels })
      if (!res.ok) { setOpError(opErrorText(res.error)); return }
      setSelected(new Set())
      setSelAnchor(null)
      // 预览文件被删除则清空预览,避免继续指向不存在的路径。
      const cur = previewRef.current
      if (cur !== null && (res.deleted ?? []).includes(cur.entry.rel)) {
        dispatchPanel({ type: 'PREVIEW_REF_SET', ref: null })
        savePreviewRef(sessionId, root, '', '', 0)
      }
      invalidateFileCache()
      for (const rel of Object.keys(dirsRef.current)) void loadDir(root, rel)
    } catch (err) {
      setOpError(tr('ops.fail') + String((err as Error)?.message ?? err))
    }
  }

  const refPath = (entry: WsEntry): string => (c.refStyle === 'relative' && root === cwd) ? displayPath(entry.rel) : displayPath(entry.path)
  /** 生成 @引用 文本:目录带 / 后缀,文件带扩展名 */
  const refAt = (entry: WsEntry): string => entry.type === 'directory' ? `@${refPath(entry)}/` : `@${refPath(entry)}`
  const insertMarker = (entry: WsEntry): void => { getBridge()?.insert(refAt(entry)) }

  // 整文件预览:≤512KB 一次加载全文、面板内滚动查看,不再按行分页;
  // 超大文件(>512KB)才走分页(保内存、保渲染流畅),此时保留上一页/下一页
  // (512KB 约装 25 万字,已覆盖绝大多数文档;上限与 host WHOLE_MAX_BYTES 一致,
  //  更大时 whole 自动回落分页,MD 渲染门限 hasMore!==true 照旧生效)
  const loadPreviewPage = useCallback(async (entry: WsEntry, page: number, keepMode = false): Promise<void> => {
    const seq = ++previewLoadSeqRef.current
    setPreview((prev) => ({
      entry, loading: true, data: null, error: null, page,
      mode: keepMode && prev?.entry.rel === entry.rel ? prev.mode : 'preview',
      editContent: keepMode && prev?.entry.rel === entry.rel ? prev.editContent : '',
      dirty: keepMode && prev?.entry.rel === entry.rel ? prev.dirty : false,
      saving: false, saveError: null,
    }))
    try {
      const tooLarge = (entry.size ?? 0) > WHOLE_MAX
      // entry.path 已由 savedPreview.root 构造;恢复外部文件时必须用该根,
      // 不能退回当前文件树根。仅路径不齐的普通条目才回退为当前 root。
      const pRoot = rootFromEntryPath(entry.path, entry.rel, null) ?? root ?? ''
      const res = tooLarge
        ? await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, offset: page * 200, limit: 200 })
        : await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, whole: true })
      if (!res.ok) throw new Error(res.error ?? 'unknown')
      if (seq !== previewLoadSeqRef.current) return
      setPreview((prev) => ({
        entry, loading: false, data: res, error: null, page,
        mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
        editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
        dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
        saving: false, saveError: null,
      }))
      // 恢复预览滚动:内容就绪下一帧滚到桶里存的位置。真正可滚的是内层
      // md/pre 容器(.dshwe-md/.dshwe-preview-pre, overflow:auto),外层
      // preview-tab 是 overflow:hidden 写 scrollTop 无效(0.13.14 的 bug)。
      const wantScroll = previewScrollRef.current
      if (wantScroll > 0) {
        requestAnimationFrame(() => {
          if (previewScrollRef.current !== wantScroll) return
          const inner = findPreviewScrollHost()
          if (inner) inner.scrollTop = wantScroll
          previewScrollRef.current = 0
        })
      }
    } catch (err) {
      if (seq !== previewLoadSeqRef.current) return
      setPreview((prev) => ({
        entry, loading: false, data: null, error: String((err as Error)?.message ?? err), page,
        mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
        editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
        dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
        saving: false, saveError: null,
      }))
    }
  }, [root])
  useEffect(() => { loadPreviewPageRef.current = async (entry, page, keepMode) => { await loadPreviewPage(entry, page, keepMode); return true } }, [loadPreviewPage])
  // 预览自身的根目录:从当前预览 entry 的绝对路径与 rel 反推(同一文件必然对齐);
  // 工作区外文件预览时文件树根已切回工作区,peek/write 必须用预览自身根。
  const previewRoot = preview ? rootFromEntryPath(preview.entry.path, preview.entry.rel, root) : null
  const openPreview = (entry: WsEntry): void => {
    setMdView('rendered')
    saveMdView('rendered')
    setHtmlView('rendered')
    saveHtmlView('rendered')
    const pRoot = rootFromEntryPath(entry.path, entry.rel, root)
    if (pRoot !== null) savePreviewRef(sessionId, pRoot, entry.rel, entry.name, entry.size)
    // 同步状态机预览引用:后续根/会话 effect 的 cleanup 依赖它持久化当前会话,
    // 只切 tab 会在 cleanup 中把刚打开的预览恢复为空。
    dispatchPanel({ type: 'OPEN_PREVIEW', entry, previewRoot: pRoot, sessionId, root })
    savePreviewTab(sessionId, root, 'preview')
    // 手动打开新文件:清掉待恢复的预览滚动,新文件从顶部开始(恢复路径不经此处)
    previewScrollRef.current = 0
    void loadPreviewPage(entry, 0)
  }
  // 接管转交落点:右栏正文选中文件后发 PreviewOpenRequest,这里转成弹窗预览页打开。
  // Panel 挂载晚于请求时靠 latest 留存补执行;root 不一致时只切根不标已处理,
  // 等 root effect 的 pending 分支真正打开时再标——提前标 handled 会让切根后
  // 的 pending 分支因 seq 已处理跳过(只切目录没内容)。
  const handledOpenSeqRef = useRef(panelRef.current.handledOpenSeq)
  useEffect(() => { handledOpenSeqRef.current = panelRef.current.handledOpenSeq }, [panelTick])
  const consumeOpenRequest = useCallback((req: { sessionId: string | null; root: string; rel: string; name: string; seq: number }): void => {
    if (req.seq <= handledOpenSeqRef.current) return
    // 请求归属别的会话:不消费(旧会话的接管请求不能把文件带进当前会话)。
    if (!previewOpenRequestForSession(req, sessionId)) return
    // 显式打开请求:停留在该根,不再被会话 cwd 同步拉回
    dispatchPanel({ type: 'SET_FOLLOW', follow: false })
    setTab('preview')
    savePreviewTab(sessionId, root, 'preview')
    if (root === null || !sameRootPath(req.root, root)) {
      if (root === null || !sameRootPath(req.root, root)) setRoot(req.root)
      return
    }
    dispatchPanel({ type: 'MARK_HANDLED', seq: req.seq })
    // 一次性:消费即作废,Panel 卸载重挂(关抽屉/切会话)不再重放旧文件。
    clearPreviewOpenRequest(req.seq)
    openPreview({ name: req.name, type: 'file', path: `${root.replace(/\/+$/, '')}/${req.rel}`, rel: req.rel, size: null })
  }, [root, loadPreviewPage, dispatchPanel, sessionId])
  useEffect(() => {
    const off = subscribePreviewOpen(consumeOpenRequest)
    const latest = getLatestPreviewOpenRequest()
    if (latest !== null) consumeOpenRequest(latest)
    return off
  }, [consumeOpenRequest])
  const previewPrev = (): void => { if (preview && preview.page > 0 && !preview.loading) void loadPreviewPage(preview.entry, preview.page - 1) }
  const previewNext = (): void => { if (preview && preview.data?.hasMore && !preview.loading) void loadPreviewPage(preview.entry, preview.page + 1) }
  // 「插入内容」:小文件(≤32KB)整文件取回
  const insertContent = async (): Promise<void> => {
    if (!preview || preview.loading || preview.error || !preview.data || root === null) return
    const d = preview.data
    if (d.binary || (d.size ?? 0) > 32768) return
    const pRoot = previewRoot ?? root
    const res = await api<PeekResult>('peek', { root: pRoot, rel: preview.entry.rel, whole: true })
    if (!res.ok || res.content == null) return
    const b = getBridge()
    if (b) b.insert(res.content)
  }

  // ---------- 编辑模式 ----------
  const enterEditMode = async (): Promise<void> => {
    if (!preview || preview.loading || preview.error || !preview.data || root === null) return
    // 加载完整文件内容用于编辑
    const d = preview.data
    let fullContent = d.content ?? ''
    if (d.binary || (d.size ?? 0) > WHOLE_MAX) return // 超大文件不编辑
    if (d.hasMore) {
      // 超大文件分页内容不完整,加载全文
      const pRoot2 = previewRoot ?? root
      const res = await api<PeekResult>('peek', { root: pRoot2, rel: preview.entry.rel, whole: true })
      if (!res.ok || res.content == null) return
      fullContent = res.content
    }
    setPreview((prev) => prev ? { ...prev, mode: 'edit', editContent: fullContent, dirty: false, saveError: null } : prev)
  }
  const updateEditContent = (content: string): void => {
    setPreview((prev) => prev ? { ...prev, editContent: content, dirty: true } : prev)
  }
  const saveFile = async (): Promise<void> => {
    if (!preview || !root || preview.mode !== 'edit') return
    setPreview((prev) => prev ? { ...prev, saving: true, saveError: null } : prev)
    try {
      const pRoot3 = previewRoot ?? root
      const res = await api<{ ok: boolean; error?: string; size?: number }>('write', {
        root: pRoot3, rel: preview.entry.rel, content: preview.editContent, expectedSize: preview.entry.size,
      })
      if (!res.ok) {
        if (res.error === 'file-changed') {
          setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + '文件已被外部修改' } : prev)
        } else {
          setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + (res.error ?? 'unknown') } : prev)
        }
        return
      }
      // 保存成功:更新 entry.size,用已保存内容刷新预览 data,切回预览模式
      setPreview((prev) => prev ? {
        ...prev, saving: false, saveError: null, dirty: false, mode: 'preview',
        entry: { ...prev.entry, size: res.size ?? prev.entry.size },
        data: prev.data ? {
          ...prev.data,
          content: prev.editContent,
          lineCount: prev.editContent.length === 0 ? 0 : prev.editContent.split('\n').length,
        } : prev.data,
      } : prev)
      // 刷新文件树(反映可能的大小变化)
      if (root) void loadDir(root, '')
    } catch (err) {
      setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + String((err as Error)?.message ?? err) } : prev)
    }
  }
  const discardEdit = (): void => {
    if (preview?.dirty && !window.confirm(tr('edit.confirm.discard'))) return
    setPreview((prev) => prev ? { ...prev, mode: 'preview', editContent: '', dirty: false, saveError: null } : prev)
  }
  const cancelEdit = (): void => {
    setPreview((prev) => prev ? { ...prev, mode: 'preview', editContent: '', dirty: false, saveError: null } : prev)
  }

  // 拖拽:文件 → 引用标记;目录 → 目录树文本(落点处异步生成)
  const onDragStart = (ev: React.DragEvent, entry: WsEntry): void => {
    // 触摸菜单已终局这次按压的行不许再发射拖放数据;触摸拖拽进行中由手势代码接管,也不走原生路径。
    const active = gestureRef.current
    if (gestureMenuRelRef.current === entry.rel || (active !== null && (active.phase === 'armed' || active.phase === 'dragging'))) { ev.preventDefault(); return }
    ev.dataTransfer.setData('text/plain', entry.type === 'directory' ? entry.name : refAt(entry))
    ev.dataTransfer.setData(MARKER, JSON.stringify({ root, rel: entry.rel, name: entry.name, type: entry.type }))
    ev.dataTransfer.effectAllowed = 'copy'
    props.onDraggingChange(entry.type === 'directory' ? 'dir' : 'file')
  }
  const readDropPayload = (ev: React.DragEvent): { root?: string | null; rel?: string; type?: string } | null => {
    try {
      const raw = ev.dataTransfer.getData(MARKER)
      return raw ? JSON.parse(raw) as { root?: string | null; rel?: string; type?: string } : null
    } catch { return null }
  }
  const onRowDragOver = (ev: React.DragEvent, entry: WsEntry): void => {
    if (entry.type !== 'directory') return
    if (!Array.from(ev.dataTransfer.types ?? []).includes(MARKER)) return
    ev.preventDefault()
    ev.dataTransfer.dropEffect = 'move'
    setDropTarget(entry.rel)
  }
  const onRowDragLeave = (entry: WsEntry): void => {
    setDropTarget((cur) => cur === entry.rel ? null : cur)
  }
  const onRowDrop = async (ev: React.DragEvent, entry: WsEntry): Promise<void> => {
    ev.preventDefault()
    ev.stopPropagation()
    setDropTarget(null)
    props.onDraggingChange(null)
    const action = decideDrop(readDropPayload(ev), entry.rel, entry.type, root)
    if (action.kind !== 'move') return
    try {
      const res = await api<OpResult>('move', { root: action.root, sources: [action.source], destRel: action.destRel })
      if (!res.ok) { setOpError(opErrorText(res.error)); return }
      setSelected(new Set())
      setSelAnchor(null)
      refreshAfterOp(res.moved ?? [])
    } catch (err) {
      setOpError(tr('ops.fail') + String((err as Error)?.message ?? err))
    }
  }

  const addWorkspace = async (): Promise<void> => {
    if (!getWorkspacesSvc()) return
    try {
      const svc = getWorkspacesSvc(); if (!svc) return; const p = await svc.pickDirectory()
      if (!p) return
      if (!svc) return; await svc.create({ path: p })
      // root 跟随会话 cwd:新建后等用户切会话,面板自动跟过去,不再手动 setRoot
    } catch (err) {
      console.warn('addWorkspace failed', String((err as Error)?.message ?? err))
    }
  }

  const q = filter.trim().toLowerCase()
  // 搜索时使用 fetchAllFiles 获取所有文件（包括未展开的目录）
  const [searchFiles, setSearchFiles] = useState<FlatFile[]>([])

  // 当搜索框有内容时，异步加载所有文件用于搜索
  useEffect(() => {
    if (q === '' || !root) {
      setSearchFiles([])
      return
    }
    let cancelled = false
    /*setSearchLoading(true)*/
    fetchAllFiles(root).then((files) => {
      if (!cancelled) {
        setSearchFiles(files)
        /*setSearchLoading(false)*/
      }
    })
    return () => { cancelled = true }
  }, [q, root])

  const collectMatches = (rel: string, out: WsEntry[]): void => {
    const data = dirs[rel]
    if (!data) return
    for (const entry of visibleEntries(data.entries, c.hideNoise)) {
      if (entry.name.toLowerCase().includes(q)) out.push(entry)
      if (entry.type === 'directory') collectMatches(entry.rel, out)
    }
  }

  // 搜索所有文件（包括未展开的目录）;面板内搜索是展示,跟随隐藏开关(@ 菜单走 searchFiles 全量,不受影响)
  const collectAllMatches = (out: WsEntry[]): void => {
    for (const f of visibleEntries(searchFiles, c.hideNoise)) {
      if (f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q)) {
        out.push({
          name: f.name,
          type: f.type as 'directory' | 'file',
          path: f.path,
          rel: f.rel,
          size: null,
        })
      }
    }
  }

  // 当前可见条目(平铺):搜索模式取匹配,否则按展开树顺序
  const flatVisible = (): WsEntry[] => {
    if (q !== '') {
      const hits: WsEntry[] = []
      collectAllMatches(hits)
      return hits
    }
    const out: WsEntry[] = []
    const walk = (rel: string): void => {
      const data = dirs[rel]
      if (!data) return
      for (const entry of visibleEntries(data.entries, c.hideNoise)) {
        out.push(entry)
        if (entry.type === 'directory' && expanded[entry.rel]) walk(entry.rel)
      }
    }
    walk('')
    return out
  }
  // 行点击:Shift 扩展选择区间,⌘/Ctrl 切换选择;普通点击:目录展开 / 文件打开预览(分享走左侧 @ 按钮)
  const onRowClick = (ev: React.MouseEvent, entry: WsEntry): void => {
    if (suppressClickRef.current) { suppressClickRef.current = false; ev.preventDefault(); ev.stopPropagation(); return }
    const isDir = entry.type === 'directory'
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
      ev.preventDefault()
      if (ev.shiftKey && selAnchor !== null) {
        const list = flatVisible()
        const a = list.findIndex((e) => e.rel === selAnchor)
        const b = list.findIndex((e) => e.rel === entry.rel)
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a]
          const range = list.slice(lo, hi + 1).map((e) => e.rel)
          setSelected((prev) => new Set([...prev, ...range]))
        }
      } else {
        setSelected((prev) => {
          const n = new Set(prev)
          if (n.has(entry.rel)) n.delete(entry.rel); else n.add(entry.rel)
          return n
        })
      }
      setSelAnchor(entry.rel)
    } else if (isDir) {
      toggle(entry.rel)
    } else {
      openPreview(entry)
    }
  }
  // 批量插入所选:文件 → 引用;目录 → 目录树文本
  const insertSelected = async (): Promise<void> => {
    const b = getBridge()
    if (!b) return
    const rels = new Set(selected)
    const list = flatVisible().filter((e) => rels.has(e.rel))
    // 统一:文件和目录都插入 @引用(与面板点击、@菜单一致)
    const parts: string[] = []
    for (const e of list) {
      parts.push(refAt(e))
    }
    if (parts.length > 0) b.insert(parts.join('\n'))
    setSelected(new Set())
    setSelAnchor(null)
  }

  const rowFor = (entry: WsEntry, depth: number, isExp: boolean): React.ReactNode => {
    const isDir = entry.type === 'directory'
    const isSel = selected.has(entry.rel)
    const isPreviewActive = preview?.entry.rel === entry.rel
    return (
      <div key={entry.rel} role="button" tabIndex={0}
        data-dshwe-row="" data-dshwe-rel={entry.rel} data-dshwe-type={entry.type}
        className={C('dshwe-row') + (isDir ? ` ${C('dshwe-row-dir')}` : ` ${C('dshwe-row-file')}`) + (isSel ? ` ${C('dshwe-row-sel')}` : '') + (isPreviewActive ? ` ${C('dshwe-row-active')}` : '') + (gestureArmed === entry.rel ? ` ${C('dshwe-row-armed')}` : '') + (dropTarget === entry.rel ? ` ${C('dshwe-row-drop-target')}` : '')}
        style={gestureArmed === entry.rel ? { paddingLeft: 10 + depth * 16, touchAction: 'none' } : { paddingLeft: 10 + depth * 16 }}
        onTouchStartCapture={(ev) => { if (ev.touches.length === 1) (ev.currentTarget as HTMLElement).style.touchAction = 'none' }}
        title={isDir ? undefined : tr('row.tip')}
        draggable
        onDragStart={(ev) => onDragStart(ev, entry)}
        onDragOver={(ev) => onRowDragOver(ev, entry)}
        onDragLeave={() => onRowDragLeave(entry)}
        onDrop={(ev) => { void onRowDrop(ev, entry) }}
        onClick={(ev) => onRowClick(ev, entry)}
        onContextMenu={(ev) => openMenuAt(ev, entry)}
        onTouchStart={(ev) => onRowTouchStart(ev, entry)}
        onTouchMove={onRowTouchMove}
        onTouchEnd={onRowTouchEnd}
        onTouchCancel={(ev) => onRowTouchEnd(ev, true)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (isDir) toggle(entry.rel); else openPreview(entry) }
          else if (ev.key === '@' || ev.key === 'i') { ev.preventDefault(); insertMarker(entry) }
        }}>
        <span className={C('dshwe-chev-slot')}>{isDir ? <ChevronSvg open={isExp} /> : null}</span>
        <button type="button" className={C('dshwe-share-btn') + (isPreviewActive ? ` ${C('dshwe-share-btn-on')}` : '')}
            title={tr('share.tip')} aria-label={tr('share.tip')}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
            onClick={(e) => { e.stopPropagation(); insertMarker(entry) }}>
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M17 7 7 17" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              <path d="M17 17H7V7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        {iconFor(entry, isExp)}
        {renaming?.rel === entry.rel ? (
          <input className={C('dshwe-rename-input')} value={renaming.value} autoFocus
            aria-label={tr('ops.rename')}
            onClick={(ev) => { ev.preventDefault(); ev.stopPropagation() }}
            onChange={(ev) => setRenaming({ rel: renaming.rel, value: ev.target.value })}
            onKeyDown={(ev) => {
              ev.stopPropagation()
              if (ev.key === 'Enter') { ev.preventDefault(); void commitRename() }
              else if (ev.key === 'Escape') { ev.preventDefault(); renameCommitGuardRef.current = true; setRenaming(null) }
            }}
            onBlur={() => { if (!renameCommitGuardRef.current) void commitRename() }} />
        ) : (
          <span className={C('dshwe-name')}>{entry.name}</span>
        )}
        {!isDir && c.showSize && entry.size != null ? <span className={C('dshwe-size')}>{fmtSize(entry.size)}</span> : null}
        {!isDir && isPreviewActive ? <span className={C('dshwe-row-preview-dot')} /> : null}
      </div>
    )
  }

  const renderTree = (rel: string, depth: number): React.ReactNode[] => {
    const data = dirs[rel]
    if (!data) return []
    const rows: React.ReactNode[] = []
    for (const entry of visibleEntries(data.entries, c.hideNoise)) {
      const isDir = entry.type === 'directory'
      const isExp = isDir && !!expanded[entry.rel]
      rows.push(rowFor(entry, depth, isExp))
      if (isExp) rows.push(...renderTree(entry.rel, depth + 1))
    }
    const noteKey = (tag: string): string => `${rel}::${tag}`
    if (data.truncated) rows.push(<div key={noteKey('trunc')} className={C('dshwe-note')}>{tr('truncated', { n: data.entries.length })}</div>)
    if (data.loading) rows.push(<div key={noteKey('load')} className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('loading')}</div>)
    if (data.error) rows.push(<div key={noteKey('err')} className={C('dshwe-note dshwe-note-err')}>{tr('load.fail')}{data.error}</div>)
    return rows
  }

  let body: React.ReactNode
  if (q !== '') {
    const hits: WsEntry[] = []
    collectAllMatches(hits)
    body = (
      <>
        <div className={C('dshwe-note')}>{tr('hit', { n: hits.length })}</div>
        {hits.length ? hits.map((h) => rowFor(h, 0, false)) : <div className={C('dshwe-empty')}>{tr('hit.none', { q: filter })}</div>}
      </>
    )
  } else if (root === null) {
    body = (
      <div className={C('dshwe-empty')}>
        <div className={C('dshwe-empty-ico')}>
          <svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d={"M2 4h12v9H2z"} fill="currentColor" /></svg>
        </div>
        <div>{tr('empty.title')}</div>
        <button type="button" className={C('dshwe-addbtn')} onClick={() => void addWorkspace()}>{tr('empty.add')}</button>
      </div>
    )
  } else {
    body = <>{renderTree('', 0)}</>
  }

  // 小窗头部是全路径的唯一常驻显示处:按当前页签显示——预览页显示文件全路径,
  // 文件/设置页显示当前文件树根(外部预览切回「文件」时头部回到工作区根,不粘预览根);
  // 窗内各处(预览头、文件树行)不再常驻路径,避免同一路径两处出现造成混淆。
  // 与预览自身根一致,避免回「文件」切根后头部路径跳变到工作区根
  const previewRootRender = previewRoot ?? root
  const headPath = displayPath(tab === 'preview' && preview ? preview.entry.path : (root ?? ''))

  let pv: React.ReactNode = null
  if (preview) {
    const d = preview.data
    const isEdit = preview.mode === 'edit'
    const canInline = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === undefined && (d.size ?? 0) <= 32768
    const canEdit = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === undefined && (d.size ?? 0) <= WHOLE_MAX
    const metaBits: string[] = []
    if (preview.entry.size != null) metaBits.push(fmtSize(preview.entry.size))
    if (d?.lineCount != null && d.lineCount > 0) metaBits.push(tr('preview.lines', { n: d.lineCount }))
    if (!isEdit && (preview.page > 0 || d?.hasMore === true)) metaBits.push(tr('preview.page', { n: preview.page + 1 }))
    if (isEdit && preview.dirty) metaBits.push(tr('edit.dirty'))

    let contentArea: React.ReactNode
    const isMd = isMarkdownFile(preview.entry.name)
    const isHtml = isHtmlFile(preview.entry.name)
    // MD/HTML 渲染视图只在整读成功、无分页时启用(分页内容不完整,渲染会断裂)
    const mdRendered = isMd && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0
    const htmlRendered = isHtml && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0
    if (preview.loading) {
      contentArea = <div className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('read')}</div>
    } else if (preview.error) {
      contentArea = <div className={C('dshwe-note dshwe-note-err')}>{tr('read.fail')}{preview.error}</div>
    } else if (mediaTypeOf(preview.entry.name) !== undefined) {
      contentArea = <MediaPreview root={previewRootRender ?? ''} rel={preview.entry.rel} name={preview.entry.name} />
    } else if (d?.binary) {
      contentArea = <div className={C('dshwe-note')}>{tr('binary')}</div>
    } else if (isEdit) {
      contentArea = (
        <textarea className={C('dshwe-editor')} value={preview.editContent}
          onChange={(e) => updateEditContent(e.target.value)}
          spellCheck={false} />
      )
    } else if (mdRendered && mdView === 'rendered') {
      // 不在渲染中写 previewState:切会话的过渡渲染可能仍持有旧会话的 preview
      // 对象,此时写入会把 A 的引用落入 B 的桶。恢复记忆在 openPreview/恢复时写。
      contentArea = <div className={C('dshwe-md')} style={{ fontSize: `${fontScale}em` }} onScroll={(e) => { previewScrollRef.current = e.currentTarget.scrollTop }}>{renderMdBlocks(parseMarkdown(d?.content ?? ''), preview.entry.rel, { root: previewRootRender ?? '', mdRel: preview.entry.rel })}</div>
    } else if (htmlRendered && htmlView === 'rendered') {
      // 简单 HTML 渲染:sandbox 空(禁脚本/同源/表单/顶层跳转)只做静态展示,无清洗器依赖
      contentArea = <iframe className={C('dshwe-html')} sandbox="" srcDoc={d?.content ?? ''} title={preview.entry.name} referrerPolicy="no-referrer" />
    } else {
      contentArea = <pre className={C('dshwe-preview-pre')} style={{ fontSize: `${fontScale}em` }} onScroll={(e) => { previewScrollRef.current = e.currentTarget.scrollTop }}>{d?.content ?? ''}</pre>
    }

    pv = (
      <div ref={previewContainerRef} className={C('dshwe-preview-tab')}>
        <div className={C('dshwe-preview-head')}>
          <div className={C('dshwe-preview-name')} title={preview.entry.name}>{preview.entry.name}</div>
          {(() => {
            // 工作区外提醒:预览根不在会话工作区内时,在预览头加小标签(温和提示,不阻断阅读)
            const pRoot = previewRoot
            const ws = cwd ?? effRoot
            return pRoot !== null && ws !== null && !sameRootPath(pRoot, ws)
              ? <span className={C('dshwe-outside-tag')} title={displayPath(pRoot)}>{tr('preview.outside')}</span>
              : null
          })()}
          <div className={C('dshwe-preview-meta')}>{metaBits.join(' · ')}</div>
          {isEdit ? (
            <>
              {preview.saving ? <span className={C('dshwe-edit-saving')}>{tr('edit.saving')}</span> : null}
              {preview.saveError ? <span className={C('dshwe-edit-saveerr')}>{preview.saveError}</span> : null}
              <button type="button" className={C('dshwe-prevbtn')} onClick={() => void saveFile()} disabled={preview.saving || !preview.dirty}>{tr('edit.save')}</button>
              <button type="button" className={C('dshwe-prevbtn')} onClick={discardEdit}>{tr('edit.discard')}</button>
              <button type="button" className={C('dshwe-prevbtn')} style={{ width: 28, padding: 0 }} onClick={cancelEdit} title={tr('edit.cancel')} aria-label={tr('edit.cancel')}>
                <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
              </button>
            </>
          ) : (
            <>
              {(preview.page > 0 || d?.hasMore === true) && !preview.loading ? (
                <>
                  <button type="button" className={C('dshwe-pager-btn')} disabled={preview.page === 0 || preview.loading} onClick={previewPrev} title={tr('preview.prev')} aria-label={tr('preview.prev')}>‹</button>
                  <button type="button" className={C('dshwe-pager-btn')} disabled={d?.hasMore !== true || preview.loading} onClick={previewNext} title={tr('preview.next')} aria-label={tr('preview.next')}>›</button>
                </>
              ) : null}
              <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep <= -1 || preview.loading || (htmlRendered && htmlView === 'rendered')} onClick={fontDec} title={tr('font.dec')} aria-label={tr('font.dec')}>A-</button>
              <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep >= 3 || preview.loading || (htmlRendered && htmlView === 'rendered')} onClick={fontInc} title={tr('font.inc')} aria-label={tr('font.inc')}>A+</button>
              {mdRendered ? (
                <button type="button" className={C('dshwe-prevbtn') + (mdView === 'source' ? ` ${C('dshwe-prevbtn-on')}` : '')}
                  onClick={() => { const v = mdView === 'rendered' ? 'source' : 'rendered'; setMdView(v); saveMdView(v) }}
                  title={mdView === 'rendered' ? tr('md.source.tip') : tr('md.rendered.tip')}>
                  {mdView === 'rendered' ? tr('md.source') : tr('md.rendered')}
                </button>
              ) : null}
              {htmlRendered ? (
                <button type="button" className={C('dshwe-prevbtn') + (htmlView === 'source' ? ` ${C('dshwe-prevbtn-on')}` : '')}
                  onClick={() => { const v = htmlView === 'rendered' ? 'source' : 'rendered'; setHtmlView(v); saveHtmlView(v) }}
                  title={htmlView === 'rendered' ? tr('html.source.tip') : tr('html.rendered.tip')}>
                  {htmlView === 'rendered' ? tr('html.source') : tr('html.rendered')}
                </button>
              ) : null}
              {canEdit ? <button type="button" className={C('dshwe-prevbtn')} onClick={() => void enterEditMode()}>{tr('edit')}</button> : null}
              <button type="button" className={C('dshwe-icobtn')} onClick={() => {
                setPreview(null); /*clearSavedPreview(sessionId, root)*/
                // 关闭外部预览同样回到工作区文件页(与「文件」tab 同逻辑)
                // 先钉页签再切根,避免恢复分支抢回 preview(连点两次的同因)
                dispatchPanel({ type: 'SET_FOLLOW', follow: true })
                const wsRoot = cwd ?? effRoot
                if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot)
                setTab('files'); savePreviewTab(sessionId, wsRoot ?? root, 'files')
              }} title={tr('close.preview')} aria-label={tr('close.preview')}>
                <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
              </button>
            </>
          )}
        </div>
        {contentArea}
        {!isEdit ? (
          <div className={C('dshwe-preview-actions')}>
            <button type="button" className={C('dshwe-prevbtn')} onClick={() => insertMarker(preview.entry)}>{tr('btn.ref')}</button>
            <button type="button" className={C('dshwe-prevbtn')} disabled={!canInline}
              title={canInline ? tr('btn.content.tip') : tr('btn.content.no')} onClick={() => void insertContent()}>{tr('btn.content')}</button>
          </div>
        ) : null}
      </div>
    )
  }

  const filesBody = (
    <>
      <div className={C('dshwe-filterrow')} style={{ paddingTop: 12 }}>
        <input className={C('dshwe-filter')} type="text" value={filter} placeholder={tr('search.ph')} onChange={(e) => setFilter(e.target.value)} />
        {filter !== '' ? (
          <button type="button" className={C('dshwe-filter-clear')} onClick={() => setFilter('')} title={tr('close')} aria-label={tr('close')}>
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
          </button>
        ) : null}
      </div>
      <div className={C('dshwe-hintline')}>{tr('hint')}</div>
      {opError !== null ? (
        <div role="alert" className={C('dshwe-operr')}>
          <span>{opError}</span>
          <button type="button" className={C('dshwe-filter-clear')} onClick={() => setOpError(null)} title={tr('close')} aria-label={tr('close')}>
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
          </button>
        </div>
      ) : null}
      <div ref={treeRef} data-testid="file-tree" className={C('dshwe-tree')}
        onContextMenu={(ev) => openMenuAt(ev, null)}
        onScroll={(e) => { treeScrollRef.current = e.currentTarget.scrollTop }}>{body}</div>
      {selected.size > 0 ? (
        <div className={C('dshwe-selbar')}>
          <span className={C('dshwe-selbar-count')}>{tr('sel.count', { n: selected.size })}</span>
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => void insertSelected()}>{tr('sel.insert')}</button>
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => { setSelected(new Set()); setSelAnchor(null) }}>{tr('sel.clear')}</button>
        </div>
      ) : null}
    </>
  )

  return (
    <div ref={panelRootRef} className={C('dshwe-panel')}>
      <div className={C('dshwe-head')}>
        <span className={C('dshwe-head-ico')}>
          <svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d={"M2 4h12v9H2z"} fill="currentColor" /></svg>
        </span>
        <div className={C('dshwe-title')} title={headPath || tr('panel.title')}>{headPath !== '' ? headPath : tr('panel.title')}</div>
        <button type="button" className={C('dshwe-icobtn')} onClick={refresh} title={tr('refresh')} aria-label={tr('refresh')}>
          <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.61-3.89M13.5 1.5v3h-3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
        </button>
        <button type="button" className={C('dshwe-icobtn')} onClick={props.onToggleFullscreen}
          title={props.fullscreen ? tr('fullscreen.off') : tr('fullscreen.on')}
          aria-label={props.fullscreen ? tr('fullscreen.off') : tr('fullscreen.on')}>
          {props.fullscreen ? (
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <button type="button" className={C('dshwe-closebtn')} onClick={closeDrawer} title={tr('close')} aria-label={tr('close')}>
          <svg viewBox="0 0 16 16" width={20} height={20} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className={C('dshwe-tabs')} role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'files'}
          className={C('dshwe-tab') + (tab === 'files' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => {
            // 回到「文件」:停留在外部根只对预览有意义,切回文件应回到会话工作区
            // 先钉页签再切根:根恢复分支读到 files 就不抢回 preview(连点两次的根因)
            dispatchPanel({ type: 'SET_FOLLOW', follow: true })
            savePreviewTab(sessionId, cwd ?? effRoot ?? root, 'files')
            const wsRoot = cwd ?? effRoot
            if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot)
            setTab('files'); savePreviewTab(sessionId, wsRoot ?? root, 'files')
          }}>
          <TabFolderSvg /><span>{tr('tab.files')}</span><span className={C('dshwe-tab-ind')} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'preview'}
          className={C('dshwe-tab') + (tab === 'preview' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => {
            setTab('preview'); savePreviewTab(sessionId, root, 'preview')
            // 预览为空时按已保存预览恢复一次(回「文件」切根后点「预览」应回到上次文件,
            // 含工作区外文件——按其自身根恢复,而非当前文件树根)
            if (preview === null) {
              const saved = getSavedPreview(sessionId, root)
              const pRoot = saved ? saved.root : root
              if (saved && pRoot !== null) {
                void loadPreviewPage({ name: saved.name, type: 'file', path: `${pRoot.replace(/\/+$/, '')}/${saved.rel}`, rel: saved.rel, size: saved.size }, 0)
              }
            }
          }}>
          <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" /></svg><span>{tr('tab.preview')}</span><span className={C('dshwe-tab-ind')} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settings'}
          className={C('dshwe-tab') + (tab === 'settings' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => { setTab('settings'); savePreviewTab(sessionId, root, 'settings') }}>
          <GearSvg /><span>{tr('tab.settings')}</span><span className={C('dshwe-tab-ind')} />
        </button>
      </div>
      {tab === 'files' ? (
        <div className={C('dshwe-body')}>
          <div className={C('dshwe-tree-col')}>{filesBody}</div>
        </div>
      ) : tab === 'preview' ? (
        <div className={C('dshwe-tabbody')}>{pv ?? <div className={C('dshwe-empty')}><div className={C('dshwe-empty-ico')}><svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d="M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" /></svg></div><div>{tr('preview.empty')}</div></div>}</div>
      ) : <div className={C('dshwe-tabbody')}><SettingsView onChange={setCfg} onReset={resetCfg} /></div>}
      {menu !== null ? (
        <div ref={menuRef} role="menu" className={C('dshwe-menu')} style={{ left: menu.x, top: menu.y }}>
          <button type="button" role="menuitem" disabled={selected.size === 0 && menu.target === null} onClick={() => copySelection('copy')}>{tr('ops.copy')}</button>
          <button type="button" role="menuitem" disabled={selected.size === 0 && menu.target === null} onClick={() => copySelection('cut')}>{tr('ops.cut')}</button>
          <button type="button" role="menuitem"
            disabled={clipboard === null || root === null || !sameRootPath(clipboard.root, root)}
            onClick={() => void pasteAt()}>{tr('ops.paste')}</button>
          <button type="button" role="menuitem" disabled={menu.target === null}
            onClick={() => { if (menu.target !== null) startRename(menu.target) }}>{tr('ops.rename')}</button>
          <button type="button" role="menuitem" className={C('dshwe-menu-danger')}
            disabled={selected.size === 0 && menu.target === null}
            onClick={() => void deleteSelection()}>{tr('ops.delete')}</button>
        </div>
      ) : null}
    </div>
  )
}
