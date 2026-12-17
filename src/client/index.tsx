/**
 * dsh-file-pop — Client 半区(原生包 v0.3)
 *
 * 交互对标 dsh-better-sidebar:面板顶部 Tab 栏(文件 / 设置)切换页面;
 * 设置页逐项开关/下拉实时生效;并注册 DSH 设置壳的 settings.section 页。
 * 通过 /dsh-we/api/* JSON 路由调用 Host(list / peek / config)。
 * 浏览器 bundle(src/client/index.tsx → lib/client.js,__ModuleLoader__ 格式)。
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { InputTriggerSource } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import { basename, basenameOfAddress, changedFileRelLocal, changesDiffUrl, changesSummaryUrl, displayPath, extOf, fmtSize, formatTreeBlock, isAbsoluteFsPath, isChangesDiffLike, isChangesSummaryLike, isExternalEmbeddedSrc, mediaFileUrl, mediaTypeOf, normalizeAbsPath, pageForLine, parseAbsoluteFileAddress, parseChangesReviewAddress, parseSessionFileAddress, relFromAbs, resolveEmbeddedMediaRel, rootFromEntryPath, sameRootPath, sessionFileAddressLocal, splitAbsDirBase, visibleEntries } from './format'
import type { ChangedFileLike, ChangesDiffLike } from './format'
import { isMarkdownFile, parseMarkdown } from './markdown'
import type { MdInline, MdNode } from './markdown'
import { isMermaidLang } from './mermaid'
import { autoPopupBottom, autoPopupHeight, autoPopupTop, autoPopupWidth, clampPopupHeight, clampPopupWidth, clampStoredHeight, clampStoredWidth, loadManualHeight, loadManualWidth, parseTitlebarHeight, saveManualHeight, saveManualWidth } from './popupLayout'
import pkg from '../../package.json'
import { clearSavedPreview, getLatestPreviewOpenRequest, getSavedBrowse, getSavedHtmlView, getSavedMdView, getSavedPreview, getSavedTab, requestPreviewOpen, saveBrowse, saveHtmlView, saveMdView, savePreviewRef, savePreviewTab, shouldRestorePreview, subscribePreviewOpen } from './previewState'
import { isHtmlFile } from './html'
import * as store from './store'
import { decideRootRestore, initialPanelState, panelReducer, snapshotForPersist, type PanelAction, type PanelEffect, type PanelState, type PanelTransition } from './panelReducer'
import { DiffHunks } from './reviewDiff'
import { SettingsView } from './SettingsView'
import { DockBridge, insertAtCaret, type InputActionsLike } from './DockBridge'
import { HeaderAction } from './HeaderAction'
import { api } from './hostApi'
import { C } from './styles'
import type { ConfigResult, ListResult, PeekResult, TreeResult, WsEntry } from './types'
import { MediaPreview } from './MediaPreview'
import { ReviewTabBody } from './ReviewTabBody'
import { FileTabBody, type TabPropsLike } from './FileTabBody'
import { Panel } from './Panel'
import {
  closeTabAfterHandoff,
  collapseSidebarIfExpanded,
  FILE_FALLBACK_KIND,
  FILE_TAB_ID,
  hideSidebarColumn,
  getSidebarRightSvc,
  isOwnTab,
  PAGE_SIZE,
  resolveTakeoverTarget,
  REVIEW_FALLBACK_KIND,
  REVIEW_TAB_ID,
  setSidebarRightSvc,
  showSidebarColumn,
  WHOLE_MAX,
  type SidebarRightLike,
} from './takeover'
import {
  MARKER,
  closeDrawer,
  emitRoot,
  fetchAllFiles,
  fetchTreeText,
  getActiveSessionId,
  getBridge,
  getCfg,
  getEffectiveRoot,
  getOpen,
  getSessionCwd,
  getWorkspacesSvc,
  invalidateFileCache,
  notifySessionCwds,
  resetCfg,
  setActiveCwd,
  setActiveRoot,
  setActiveSessionId,
  setBridge,
  setCfg,
  setSessionCwd,
  setSessionsCwdRoot,
  setWorkspacesSvc,
  subscribeCfg,
  subscribeSessionCwds,
  syncHostCfg,
  useActiveCwd,
  useActiveSessionId,
  useCwdVersion,
  useEffectiveRoot,
  useTakeoverCfg,
  type FlatFile,
  type WorkspacesSvcLike,
} from './workspace'

import { DICTS, NS, tr, rebindLocale, makeLocaleTr } from './i18n'

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

import { MdImageBlock, renderMdInline, renderMdBlocks, type MdRenderCtx } from './mdRender'
import { measurePopup, measureFullscreen, measureDefaultWidth, measureTitlebarHeight, viewportHeight, pickVisible, queryComposer, queryConvCol, queryHeader, rectOf, isVisibleRect } from './hostDom'
import { FOLDER_D, GLYPHS, FILE_META, DEFAULT_META, FolderSvg, FileSvg, ChevronSvg, TabFolderSvg, GearSvg, iconFor } from './icons'
// ---------- 右栏接管 tab(extension 档接管内置 kind:会话里点文件经选型转交弹窗预览页) ----------
// 宿主选型:tab 注册表按档位 extension > builtin > fallback 排名(内置 text 是
// fallback、与任何档都不共存;changes-review 是 builtin)。因此接管必须走
// 插件私有 kind + extension 档:私有 kind 不与内置共存规则冲突,靠档位压过
// 内置 fallback/builtin 选型胜出;开关(canOpen)关闭时内置定义自动恢复。
// (桌面端 0.3.0-rc.2 实测:以同名 text + extension 注册会被注册表以
//  "tab kind already registered" 拒绝,接管永远落不到本插件。)
// 正文(FileTabBody)挂载后把文件转交到弹窗「预览」页(requestPreviewOpen)并关掉
// 右侧栏标签;解析失败/会话根目录未知时保留正文兜底渲染,不依赖宿主 Remote 读文件接口。
// ---------- 共享状态(面板开关 / 输入桥) ----------
// Delegates to store (single source of truth)
// ---------- 弹窗根:浮动面板,位于顶部 header 与输入框之间,带展开/收起动画 ----------
// 注意:同 Panel,DSH 0.2 起 slot 传空 props,此处不再声明/透传 use* 注入。
function DrawerRoot() {
  const [on, setOn] = useState(getOpen())
  const [shown, setShown] = useState(getOpen())
  const [closing, setClosing] = useState(false)
  const [rect, setRect] = useState({ top: 48, height: 480 })
  // 手动高度:localStorage 持久化,打开弹窗时恢复;双击拖拽条清除回自动
  const [manualH, setManualH] = useState<number | null>(() => loadManualHeight())
  // 手动宽度:localStorage 持久化,优先于设置页三档;双击竖条清除回设置宽度
  const [manualW, setManualW] = useState<number | null>(() => loadManualWidth())
  const [dragKind, setDragKind] = useState<'file' | 'dir' | null>(null)
  // 全屏:弹窗覆盖整个会话区(愿望:点一下展开看大文件,再点恢复)
  const [fullscreen, setFullscreen] = useState(false)
  // 全屏矩形:只罩会话消息区,跟随会话列/composer 实时重测
  const [fullRect, setFullRect] = useState({ top: 16, left: 16, width: 640, height: 480 })
  // 切换全屏时同步算一次矩形(不等 effect),避免首帧闪错位
  const toggleFullscreen = (): void => {
    if (!fullscreen) setFullRect(measureFullscreen())
    setFullscreen((v) => !v)
  }
  const c = store.useCfg()
  // 打开/收起动画:打开先挂载再置 shown,关闭保留挂载 ~200ms 让过渡播完
  useEffect(() => {
    if (on) {
      setClosing(false)
      setShown(false)
      const raf = requestAnimationFrame(() => setShown(true))
      return () => cancelAnimationFrame(raf)
    }
    setShown(false)
    setClosing(true)
    const t = setTimeout(() => setClosing(false), 200)
    return () => clearTimeout(t)
  }, [on])
  // Esc 关闭弹窗;全屏时先退全屏,再按才关
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      let handled = false
      setFullscreen((v) => { if (v) { handled = true; return false } return v })
      if (!handled) closeDrawer()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // 点击外部自动关闭:点中面板自身 / 输入框(composer) / 头部胶囊按钮都不关,
  // 点聊天区等其它位置才关(避免打字定位光标、拖拽插入时误关);全屏时不自动关。
  // 胶囊按钮用 data-dshwe-toggle 定位(CSS Module 类名经哈希,document 级 closest 认不出);
  // 关后 300ms 内忽略该按钮的 pointerdown —— 否则"点按钮关闭"这一下:
  // pointerdown 先关、随后的 click(toggle) 再开,看起来就像"刷新"。
  const closeAtRef = useRef(0)
  useEffect(() => { if (!on) closeAtRef.current = Date.now() }, [on])
  useEffect(() => {
    if (!on || fullscreen) return
    const onDown = (e: PointerEvent): void => {
      const t = e.target instanceof HTMLElement ? e.target : null
      if (!t) return
      if (t.closest('[data-dshwe-popup], [data-composer-card], [data-dshwe-toggle]')) return
      closeDrawer()
    }
    const onDownGuarded = (e: PointerEvent): void => {
      // 刚关闭(300ms 内)且点的是胶囊按钮:跳过,让 click 的 toggle 生效(保持关闭)
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('[data-dshwe-toggle]') && Date.now() - closeAtRef.current < 300) return
      onDown(e)
    }
    document.addEventListener('pointerdown', onDownGuarded, true)
    return () => document.removeEventListener('pointerdown', onDownGuarded, true)
  }, [on, fullscreen])
  // 动态测量弹窗区域:顶部固定视口顶(与全屏同锚点)、底部 = composer 顶部 + 浅盖深;
  // 窗口尺寸/布局变化时实时更新(顶部不再依赖 header,普通态不绑 header 节点)
  // 加固点(针对忽高忽矮):①弹窗打开时强制重测一次;②composer 高度变化(多行输入)
  // 走同一 ResizeObserver;③会话切换导致 composer 替换时重新绑定节点;
  // ④移动端键盘弹起 visualViewport.resize 触发更新。手动拖过高度时以手动为准。
  const rectRef = useRef(rect)
  rectRef.current = rect
  useEffect(() => {
    const update = (): void => setRect(measurePopup())
    update()
    const observed = new Set<Element>()
    const ro = new ResizeObserver(update)
    const bind = (): void => {
      for (const el of Array.from(document.querySelectorAll('[data-slot="conversation.composer.bar"], [data-slot="conversation.composer"], [data-composer-card]'))) {
        if (!observed.has(el)) { observed.add(el); ro.observe(el) }
      }
    }
    bind()
    // 会话切换/布局重挂载时节点被替换,MutationObserver 补绑新节点并重测
    const mo = new MutationObserver(() => { bind(); update() })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [])
  // 弹窗每次打开时重测(避免沿用上一次会话/键盘状态的旧高度);关闭不重置手动高度
  useEffect(() => { if (on) setRect(measurePopup()) }, [on])
  // 左下角拉手:一次拖动同时改宽高(左拉变宽/右推变窄,下拉变高/上推变矮),
  // 松开即存 localStorage;双击同时恢复自动高度 + 设置宽度(鼠标 + 触屏);
  // 全屏时拉手仍可见,第一次拖动即退出全屏(窗口状态同步恢复普通弹窗)
  const resizeRef = useRef<{ startX: number; startY: number; startW: number; startH: number; curW: number; curH: number; moved: boolean; wasFullscreen: boolean } | null>(null)
  const fullscreenRef = useRef(fullscreen)
  fullscreenRef.current = fullscreen
  const fullRectRef = useRef(fullRect)
  fullRectRef.current = fullRect
  const applyResizeDelta = (clientX: number, clientY: number): void => {
    const st = resizeRef.current
    if (!st) return
    // 全屏中拖拽 = 退出最大化(第一次真正移动时退,单纯点按不动不退)
    if (!st.moved) {
      st.moved = true
      if (st.wasFullscreen) setFullscreen(false)
    }
    const vh = viewportHeight()
    const w = clampPopupWidth(st.startW - (clientX - st.startX), window.innerWidth)
    const h = clampPopupHeight(st.startH + (clientY - st.startY), rectRef.current.top, vh)
    st.curW = w
    st.curH = h
    setManualW(w)
    setManualH(h)
    setRect((r) => ({ ...r, height: h }))
  }
  const endResize = (): void => {
    // 点按无移动:直接丢弃(尤其全屏下点一下不应把全屏尺寸存成手动尺寸)
    if (resizeRef.current?.moved) { saveManualWidth(resizeRef.current.curW); saveManualHeight(resizeRef.current.curH) }
    resizeRef.current = null
    document.removeEventListener('mousemove', onResizeMove)
    document.removeEventListener('mouseup', endResize)
    document.removeEventListener('touchmove', onResizeTouchMove)
    document.removeEventListener('touchend', endResize)
  }
  const onResizeMove = (ev: MouseEvent): void => applyResizeDelta(ev.clientX, ev.clientY)
  const onResizeTouchMove = (ev: TouchEvent): void => {
    if (ev.touches.length > 0) applyResizeDelta(ev.touches[0].clientX, ev.touches[0].clientY)
  }
  const onResizeDown = (e: React.MouseEvent): void => {
    e.preventDefault()
    // 全屏中起拖:起点取全屏矩形,退出后从当前视觉尺寸连续收缩,不跳变;
    // 普通态起点取手动/自动尺寸(与之前一致)
    const wasFullscreen = fullscreenRef.current
    const fr = fullRectRef.current
    const startW = wasFullscreen ? fr.width : manualW ?? c.width
    const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height
    resizeRef.current = { startX: e.clientX, startY: e.clientY, startW, startH, curW: startW, curH: startH, moved: false, wasFullscreen }
    document.addEventListener('mousemove', onResizeMove)
    document.addEventListener('mouseup', endResize)
  }
  const onResizeTouchStart = (e: React.TouchEvent): void => {
    if (e.touches.length === 0) return
    const wasFullscreen = fullscreenRef.current
    const fr = fullRectRef.current
    const startW = wasFullscreen ? fr.width : manualW ?? c.width
    const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height
    resizeRef.current = { startX: e.touches[0].clientX, startY: e.touches[0].clientY, startW, startH, curW: startW, curH: startH, moved: false, wasFullscreen }
    document.addEventListener('touchmove', onResizeTouchMove, { passive: false })
    document.addEventListener('touchend', endResize)
  }
  const onResizeReset = (): void => {
    // 全屏时双击同样先退全屏,再恢复自动高度 + 设置宽度
    if (fullscreenRef.current) setFullscreen(false)
    setManualH(null); saveManualHeight(null); setManualW(null); saveManualWidth(null); setRect(measurePopup())
  }
  const popupH = clampStoredHeight(manualH, rect.top, viewportHeight()) ?? rect.height
  // 默认宽度:无手动宽度时按会话列宽 55%(主窗口去掉左侧边栏后的一半多一点),
  // 有手动宽度仍优先手动(拖拽结果不被默认覆盖)。
  const popupW = clampStoredWidth(manualW, window.innerWidth) ?? measureDefaultWidth(c.width)
  useEffect(() => {
    const hasMarker = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes(MARKER)
    const readPayload = (e: DragEvent): { root?: string; rel?: string; name?: string; type?: string } | null => {
      const raw = e.dataTransfer?.getData(MARKER) ?? ''
      try { return raw ? JSON.parse(raw) as { root?: string; rel?: string; name?: string; type?: string } : null } catch { return null }
    }
    const onDragOver = (e: DragEvent): void => { if (!hasMarker(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy' }
    const onDrop = (e: DragEvent): void => {
      if (!hasMarker(e)) return
      const payload = readPayload(e)
      const target = e.target instanceof HTMLElement ? e.target : null
      const inComposer = !!target?.closest('[data-composer-card] textarea')
      // 目录:插入 @引用(与面板点击一致)
      if (payload?.type === 'directory') {
        e.preventDefault(); e.stopPropagation(); setDragKind(null)
        const b = getBridge()
        if (b && payload.rel) {
          const root = payload.root ?? getEffectiveRoot()
          const useRel = getCfg().refStyle === 'relative' && root !== null && root === store.getActiveCwd()
          const absPath = root ? `${root.replace(/\/+$/, '')}/${payload.rel}` : payload.rel
          const p = useRel ? displayPath(payload.rel) : displayPath(absPath)
          b.insert(`@${p}/`)
        } else if (!b) {
          console.warn('[dsh-file-pop] drop: bridge not set, cannot insert directory reference')
        }
        return
      }
      // 文件:插入 @引用
      if (inComposer) { setDragKind(null); return }
      e.preventDefault(); e.stopPropagation(); setDragKind(null)
      const b = getBridge()
      if (b && payload?.rel) {
        const isDir = payload.type === 'directory'
        // 统一格式:尊重 refStyle 设置
        const root = payload.root ?? getEffectiveRoot()
        const useRel = getCfg().refStyle === 'relative' && root !== null && root === store.getActiveCwd()
        const absPath = root ? `${root.replace(/\/+$/, '')}/${payload.rel}` : payload.rel
        const p = useRel ? displayPath(payload.rel) : displayPath(absPath)
        b.insert(isDir ? `@${p}/` : `@${p}`)
      } else if (!b) {
        console.warn('[dsh-file-pop] drop: bridge not set, cannot insert file reference')
      }
    }
    const onDragEnd = (): void => setDragKind(null)
    document.addEventListener('dragover', onDragOver, true)
    document.addEventListener('drop', onDrop, true)
    document.addEventListener('dragend', onDragEnd)
    return () => {
      document.removeEventListener('dragover', onDragOver, true)
      document.removeEventListener('drop', onDrop, true)
      document.removeEventListener('dragend', onDragEnd)
    }
  }, [])
  // 全屏矩形:只罩会话消息区,跟随会话列/composer 实时重测(初始值只在 effect 跑之前闪一下)
  useEffect(() => {
    if (!fullscreen) return
    const update = (): void => setFullRect(measureFullscreen())
    update()
    const observed = new Set<Element>()
    const ro = new ResizeObserver(update)
    const bind = (): void => {
      for (const el of Array.from(document.querySelectorAll('[data-slot="conversation"], [data-slot="conversation.session.header"], [data-slot="conversation.composer.bar"], [data-slot="conversation.composer"]'))) {
        if (!observed.has(el)) { observed.add(el); ro.observe(el) }
      }
    }
    bind()
    const mo = new MutationObserver(() => { bind(); update() })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update) }
  }, [fullscreen, on])
  return (
    <div className={C('dshwe-layer')}>
      {dragKind !== null ? <div className={C('dshwe-hint')}><div className={C('dshwe-hint-chip')}><svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true"><path d="M8 3.5v6M5.7 7.2L8 9.5l2.3-2.3M3.5 12.5h9" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></svg>{dragKind === 'dir' ? tr('drop.hint.dir') : tr('drop.hint')}</div></div> : null}
      {on || closing ? <div data-dshwe-popup="" className={C('dshwe-popup') + (shown ? ` ${C('dshwe-popup-on')}` : '') + (fullscreen ? ` ${C('dshwe-popup-full')}` : '')} style={fullscreen ? { top: fullRect.top, left: fullRect.left, width: fullRect.width, height: fullRect.height } as React.CSSProperties : { top: rect.top, height: popupH, width: popupW, '--dshwe-base-w': `${popupW}px` } as React.CSSProperties}><Panel onDraggingChange={setDragKind} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} /><div className={C('dshwe-resize-corner')} onMouseDown={onResizeDown} onTouchStart={onResizeTouchStart} onDoubleClick={onResizeReset} title={tr('resize.tip')} role="separator" aria-orientation="horizontal" aria-label={tr('resize.tip')}><span className={C('dshwe-resize-corner-bar')} /></div></div> : null}
    </div>
  )
}

// ---------- i18n / 入口 ----------

interface SlotsLike {
  inject(name: string, fn: () => unknown): () => void
  register(options: { name: string; id?: string; key?: string; order?: number; label?: string | (() => string) }, component: (props: never) => React.ReactNode): unknown
}
interface SidebarRightTabsLike {
  register(definition: {
    id: string
    kind: string
    multiple?: boolean
    patterns?: readonly string[]
    priority?: 'extension' | 'builtin' | 'fallback'
    canOpen?: (address: string) => boolean
    title: (address: string) => string
  }): () => void
}
interface CtxLike {
  get(name: string): unknown
  effect(fn: () => () => void): void
  inject(deps: string[], callback: (scope: unknown) => unknown): void
}

export const inject = ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight']

export function apply(ctx: CtxLike): void {
  store.resetExplorerStore()
  syncHostCfg()
  setSidebarRightSvc((ctx.get('sidebarRight') as SidebarRightLike | undefined) ?? null)
  const slots = ctx.get('slots') as SlotsLike | undefined
  if (slots === undefined) return
  setWorkspacesSvc((ctx.get('workspaces') as WorkspacesSvcLike | undefined) ?? null)
  const locale = ctx.get('locale') as LocaleLike | undefined
  if (locale !== undefined) {
    try {
      ctx.effect(() => {
        const d1 = locale.register(NS, 'zh', DICTS.zh)
        const d2 = locale.register(NS, 'en', DICTS.en)
        return () => { d1(); d2() }
      })
      rebindLocale(makeLocaleTr(locale.bind(NS)))
    } catch (err) {
      console.warn('locale init failed, fallback zh', String(err))
    }
  }

  // ---------- 自动推导工作区根目录(面板未打开时,从 sessions 服务获取 cwd) ----------
  // 这样 @ 触发源即使面板未打开也能搜索文件
  // 注意(DSH 0.2 起):SessionListState 已无 `current` 字段(选择态在 Controller 之外);
  // 当前会话取主视图 retain 的行(retainedBy.mainView > 0,官方同款写法),退化取 ids[0]。
  try {
    ctx.inject(['sessions'], (scope) => {
      const sessions = (scope as unknown as { sessions?: { list: { subscribe: (fn: () => void) => () => void; getSnapshot: () => { ids?: string[]; byId?: Record<string, { cwd?: string; retainedBy?: { mainView?: number } }> } } } }).sessions
      if (sessions === undefined) return
      const update = (): void => {
        let snap
        try { snap = sessions.list.getSnapshot() }
        catch { return }
        const rows = snap.byId ? Object.values(snap.byId) : []
        const main = rows.find((r) => (((r.retainedBy as { mainView?: number } | undefined)?.mainView) ?? 0) > 0)
        const firstId = snap.ids && snap.ids.length > 0 ? snap.ids[0] : undefined
        const cwd = main?.cwd ?? (firstId !== undefined && snap.byId !== undefined ? snap.byId[firstId]?.cwd : undefined) ?? rows[0]?.cwd ?? null
        // 当前会话 id(mainView 行;预览记忆按它分桶。无 mainView 行退第一行)
        const mainId = main !== undefined
          ? (Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === main) ?? null)
          : (firstId ?? null)
        setActiveSessionId(mainId)
        // 顺带把每会话 cwd 灌进表(右栏接管按地址 sessionId 查根;先于 setActiveCwd,订阅它的正文重渲染时已就绪)
        if (snap.byId) {
          let cwdsChanged = false
          for (const [id, row] of Object.entries(snap.byId)) {
            if (row && typeof row.cwd === 'string' && row.cwd !== '') { if (setSessionCwd(id, row.cwd)) cwdsChanged = true }
            else if (row) { if (setSessionCwd(id, null)) cwdsChanged = true }
          }
          if (cwdsChanged) notifySessionCwds()
        }
        setActiveCwd(cwd)
        // 只在面板未主动设置根目录时使用 sessions cwd 作为 fallback
        if (store.getActiveWorkspaceRoot() === null) {
          if (store.getSessionsCwdRoot() !== cwd) {
            store.setSessionsCwdRoot(cwd)
            if (cwd !== null) {
              console.info('[dsh-file-pop] auto-discovered workspace root from session:', cwd)
            }
            emitRoot()
          }
        }
      }
      update()
      return sessions.list.subscribe(update)
    })
  } catch {
    // sessions 服务不可用时静默忽略(不影响核心功能)
  }

  // ---------- 自动设置输入桥:从 conversation.input 服务获取 inputActions ----------
  // DockBridge 可能未挂载(会话未激活或 dock 槽位未渲染),这里作为 fallback
  try {
    ctx.inject(['sessions', 'conversation'], (scope) => {
      const sessions = (scope as unknown as { sessions?: { list: { subscribe: (fn: () => void) => () => void; getSnapshot: () => { ids?: string[]; byId?: Record<string, { retainedBy?: { mainView?: number } }> } }; scope: (id: string) => unknown } }).sessions
      const conversation = (scope as unknown as { conversation?: { input: { for: (scope: unknown) => { actions?: InputActionsLike } } } }).conversation
      if (sessions === undefined || conversation === undefined) return
      const update = (): void => {
        const snap = sessions.list.getSnapshot()
        const rows = snap.byId ? Object.values(snap.byId) : []
        const mainRow = rows.find((r) => (((r.retainedBy as { mainView?: number } | undefined)?.mainView) ?? 0) > 0)
        const mainId = (Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === mainRow)) ?? (snap.ids && snap.ids.length > 0 ? snap.ids[0] : undefined)
        const currentId = mainId
        if (!currentId) return
        try {
          const actx = sessions.scope(currentId)
          if (actx === undefined) return
          const inputFace = conversation.input.for(actx)
          const inputActions = inputFace?.actions
          if (inputActions && (typeof inputActions.insertText === 'function' || typeof inputActions.setDraft === 'function')) {
            // 只在 bridge 未设置时更新(DockBridge 优先)
            // 注意:会话切换后 actions 身份会变,需刷新 bridge 闭包,否则插到旧会话 ——
            // 因此每次 update 都重设(以当前会话的 actions 为准)。
            setBridge({
              insert(text: string) {
                // 1) 光标插入(官方契约,不碰原文其余部分)
                if (insertAtCaret(inputActions, text)) return
                // 2) 退化:基于 input face 当前 draft 做末尾追加(不再读 DOM,旧选择器在新壳不存在)
                if (typeof inputActions.setDraft !== 'function') return
                let draft = ''
                try {
                  const st = (inputFace as unknown as { state?: { getSnapshot: () => { draft?: string } } }).state?.getSnapshot()
                  draft = typeof st?.draft === 'string' ? st.draft : ''
                } catch { draft = '' }
                const sep = draft === '' || draft.endsWith('\n') ? '' : '\n'
                inputActions.setDraft(draft + sep + text)
              },
            })
          }
        } catch {
          // session scope 不可用时忽略
        }
      }
      update()
      return sessions.list.subscribe(update)
    })
  } catch {
    // conversation 服务不可用时静默忽略
  }

  // ---------- 注册 @ 触发源:工作区文件搜索(@纯文本引用) ----------
  // inputTriggers 由 @deepseek-ai/dsh-client-ui-input-trigger 在独立 fiber 上提供(非 root),
  // 直接 ctx.inputTriggers 会抛 "cannot get property inputTriggers without inject"。
  // 用 ctx.inject 动态注入:inputTriggers 就绪时注册源、卸载时自动摘除,且不阻塞主插件。
  ctx.inject(['inputTriggers'], (scope) => {
    const triggers = (scope as unknown as { inputTriggers?: { registerSource(src: InputTriggerSource): () => void } }).inputTriggers
    if (triggers === undefined) return
    console.info('[dsh-file-pop] registering @ trigger source')
    return triggers.registerSource({
          trigger: '@',
          name: 'workspace-files',
          order: 10,

          async candidates(_session, req) {
            const root = getEffectiveRoot()
            if (!root) {
              console.debug('[dsh-file-pop] @ candidates: no workspace root available')
              return []
            }
            const files = await fetchAllFiles(root)
            const q = req.query.toLowerCase()
            const list = q !== ''
              ? files.filter((f) => f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q))
              : files
            console.debug(`[dsh-file-pop] @ candidates: ${list.length} files from ${root}`)
            return list.slice(0, 50).map((f) => ({
              name: f.name,
              description: f.type === 'directory' ? `${f.rel}/` : f.rel,
            }))
          },

          onPick(pick) {
            // 统一格式:与面板 refAt 一致 — @前缀 + 尊重 refStyle 设置
            const desc = pick.candidate.description ?? pick.candidate.name
            const isDir = desc.endsWith('/')
            const rel = isDir ? desc.slice(0, -1) : desc
            // 从文件缓存查找对应的绝对路径
            const cached = store.getFileCache().files.find((f) => f.rel === rel)
            const absPath = cached?.path ?? rel
            const root = getEffectiveRoot()
            const useRel = getCfg().refStyle === 'relative' && root !== null && root === store.getActiveCwd()
            const p = useRel ? displayPath(rel) : displayPath(absPath)
            console.debug('[dsh-file-pop] @ onPick:', isDir ? `@${p}/` : `@${p}`)
            return { text: isDir ? `@${p}/` : `@${p}` }
          },

          lexicon(_session) {
            // 返回文件路径,让 @path/to/file 被高亮装饰
            const root = getEffectiveRoot()
            const cache = store.getFileCache()
            if (!root || cache.files.length === 0 || cache.root !== root) return undefined
            const paths: string[] = []
            for (const f of cache.files) {
              paths.push(f.type === 'directory' ? `${f.rel}/` : f.rel)
              if (paths.length >= 500) break
            }
            return paths
          },
        })
  })

  // 槽位注册一律经 ctx.effect 持有 disposer(与下方右栏 tab 同款):
  // 裸 slots.inject 的返回值被丢弃,Cordis 会话重组时根注册被摘除且不会重挂,
  // 新会话头部就看不到胶囊(老会话残留还在)——四处头部/浮层/dock/设置全改此形态。
  // 另外:空白/新会话 (hero 阶段) 的会话头部 utilities 会被 hideChrome 隐藏,
  // 胶囊在新会话不显示;因此在 hero.options (新会话顶栏右侧,始终渲染) 再挂一份,
  // 保证新会话也能打开文件抽屉。两处分别只在对应阶段渲染,不会重复。
  ctx.effect(() => slots.inject('conversation.session.header.utilities', () => slots.register(
    { name: 'conversation.session.header.utilities', id: 'workspace-explorer-drawer', order: 20, label: () => tr('drawer.tip') },
    () => <HeaderAction />,
  )))
  ctx.effect(() => slots.inject('conversation.hero.options', () => slots.register(
    { name: 'conversation.hero.options', id: 'workspace-explorer-drawer', order: 20, label: () => tr('drawer.tip') },
    () => <HeaderAction />,
  )))
  // 占位注册:顶掉旧版原生包在侧边栏底部的「文件」按钮(用户要求仅保留会话头部入口)
  ctx.effect(() => slots.inject('sidebar.footer.action', () => slots.register(
    { name: 'sidebar.footer.action', id: 'workspace-explorer' },
    () => null,
  )))
  ctx.effect(() => slots.inject('shell.overlay', () => slots.register(
    { name: 'shell.overlay', id: 'workspace-explorer-panel' },
    // DSH 0.2 起 slot 传空 props;root 改经 cordis sessions 服务订阅,不再经 props 注入
    () => <DrawerRoot />,
  )))
  ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
    { name: 'conversation.input.dock', id: 'workspace-explorer-bridge' },
    // 同上:DockBridge 自带无 props 防护 + apply 内 conversation.input fallback
    () => <DockBridge />,
  )))
  ctx.effect(() => slots.inject('settings.section', () => slots.register(
    { name: 'settings.section', id: 'workspace-explorer', order: 30, label: () => tr('settings.nav') },
    () => <div className={C('dshwe-setpage')}><SettingsView onChange={setCfg} onReset={resetCfg} /></div>,
  )))

  // 接管开启时抑制宿主「已编辑文件」卡片的悬停对比(HoverCard):
  // 捕获阶段拦锚点上的进入事件防它打开 + 全局式样兜底隐藏其内容根节点。
  // 只在 cfg.takeover 为真时生效(开关关闭即恢复宿主行为),不拦截 click。
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-dshwe-takeover-hover-suppress', '')
    style.textContent = '[data-changes-hover-preview]{display:none!important}html.dshwe-takeover-hide-sidebar [data-rightbar-col]{display:none!important}'
    const syncStyle = (): void => {
      style.disabled = !getCfg().takeover
      if (!getCfg().takeover) showSidebarColumn()
    }
    syncStyle()
    document.head.appendChild(style)
    // Observer 提前隐藏:整列一展开就查当前激活标签,是本插件的 tab(按身份
    // providerId/ownerId 判断,不再按 kind 等值)时立刻加标记类——赶在浏览器
    // 绘制前,比正文挂载后的布局回调更早一拍。活动标签不是自己的(或已无
    // 活动标签)时必须恢复整列可见,不能只藏不恢复,否则展开按钮会消失。
    const observer = new MutationObserver(() => {
      if (!getCfg().takeover) return
      try {
        if (isOwnTab(getSidebarRightSvc()?.active?.())) hideSidebarColumn()
        else showSidebarColumn()
      } catch { /* 无屏幕会话时忽略 */ }
    })
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-rightbar-open', 'data-sidebar-right-open', 'data-rightbar-collapsed'] })
    const offCfg = subscribeCfg(syncStyle)
    const guard = (e: Event): void => {
      if (!getCfg().takeover) return
      const t = e.target
      if (t instanceof Element && t.closest('[data-changed-files]') !== null) e.stopPropagation()
    }
    const events = ['pointerover', 'mouseover', 'focusin'] as const
    events.forEach((name) => document.addEventListener(name, guard, true))
    return () => {
      events.forEach((name) => document.removeEventListener(name, guard, true))
      observer.disconnect()
      offCfg()
      style.remove()
    }
  })

  // ---------- 右栏接管 tab 注册(extension 档,会话里点文件经选型转交弹窗预览页) ----------
  // sidebarRightTabs 由宿主 ui-sidebar-right 提供;走静态注入(文件顶部 inject 数组
  // + package.json 的 dsh.client.inject 提供方行声明),服务未就绪时 apply 根本不
  // 执行,故走到这里服务必然在手,直接注册、卸载时自动摘除(register 返回 disposer)。
  // 此前走 ctx.inject 动态注入一直静默失效:该服务不在静态 inject 中,子上下文读它
  // 为 undefined,注册代码从未执行——与内置样板包(documentpreview)静态注入的形态对齐。
  // canOpen 动态读 cfg.takeover:关开关后新打开的文件地址交回内置 fallback 预览,
  // 已打开的本插件标签不受影响(选型只发生在打开时刻)。
  // 注册形态对齐宿主内置包:definition 与正文都由 ctx.effect 持有 disposer。
  const tabs = ctx.get('sidebarRightTabs') as SidebarRightTabsLike | undefined
  if (tabs !== undefined) {
    // 注册容错(0.13.17):直注册自有 kind,不再先抢内置 kind 碰运气——内置
    // text 在桌面/新版宿主是 fallback 档(fallback 与任何档都不共存),抢注
    // 原 kind 无论先后都会有一方抛错(我们抛、或内置抛),整插件跟着挂。
    // 自有 kind 以 extension 档 + 同款 pattern 注册,选型排名压过内置
    // fallback/builtin(canOpen 否决关闭时交回内置);注册再失败只记日志
    // 降级为无接管,绝不拖垮设置页/气泡等主体功能。
    const registerOwn = (id: string, kind: string, def: (k: string) => Parameters<SidebarRightTabsLike['register']>[0]): string | null => {
      try {
        ctx.effect(() => tabs.register(def(kind)))
        return kind
      } catch (err) {
        console.warn(`[dsh-file-pop] takeover register for ${id} (kind ${kind}) failed, takeover disabled this run:`, String((err as Error)?.message ?? err))
        return null
      }
    }
    registerOwn(FILE_TAB_ID, FILE_FALLBACK_KIND, (k) => ({
      id: FILE_TAB_ID,
      kind: k,
      multiple: true,
      // 与内置 text 同款 pattern(字符类重复含点段,picomatch globstar 会漏);
      // 档位 extension 压过内置 fallback,pattern 长度相同时仍以档位胜出。
      patterns: ['dsh-resource://file/[\\s\\S]+'],
      priority: 'extension',
      canOpen: (address) => getCfg().takeover && (parseSessionFileAddress(address) !== undefined || parseAbsoluteFileAddress(address) !== undefined || parseChangesReviewAddress(address) !== undefined),
      title: (address) => basenameOfAddress(address),
    }))
    ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register(
      // keyed 槽位按 key 分发(与内置 text 同形状);id 同步给作兼容双写。
      { name: 'sidebar.right.pane.tab', key: FILE_TAB_ID, id: FILE_TAB_ID },
      (props: never) => <FileTabBody {...(props as unknown as TabPropsLike)} />,
    )))
    // 已修改文件点开的是 changes-review 地址(非 file 地址):用独立 id 接管,
    // 正文直接挂 ReviewTabBody,不再靠同 id 双 kind 的隐式分发。
    // extension 档压过内置的 changes-review;自有 kind 直注册同上。
    registerOwn(REVIEW_TAB_ID, REVIEW_FALLBACK_KIND, (k) => ({
      id: REVIEW_TAB_ID,
      kind: k,
      multiple: true,
      patterns: ['dsh-resource://changes-review/**'],
      priority: 'extension',
      canOpen: (address) => getCfg().takeover && parseChangesReviewAddress(address) !== undefined,
      title: (address) => {
        const c = parseChangesReviewAddress(address)
        return c === undefined ? address : tr('review.title', { turn: c.turn })
      },
    }))
    ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register(
      { name: 'sidebar.right.pane.tab', key: REVIEW_TAB_ID, id: REVIEW_TAB_ID },
      (props: never) => {
        const p = props as unknown as TabPropsLike
        const tabInfo = typeof p.useTabInfo === 'function' ? p.useTabInfo() : undefined
        const contentId = tabInfo?.tab.contentId ?? ''
        const coords = parseChangesReviewAddress(contentId)
        if (coords === undefined) return <div className={C('dshwe-tabpage')}><div className={C('dshwe-note')}>{tr('takeover.invalid')}</div></div>
        return <ReviewTabBody
          coords={coords}
          navParams={tabInfo?.tab.navigation?.params as { index?: number } | undefined}
          revision={tabInfo?.tab.navigation?.revision ?? 0}
          sessionId={p.sessionId}
          tabActions={tabInfo?.tab.actions}
        />
      },
    )))
  }
}




