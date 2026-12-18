import { useEffect, useRef, useState } from 'react'
import { displayPath } from './format'
import { measurePopup, measureFullscreen, measureDefaultWidth, viewportHeight } from './hostDom'
import { tr } from './i18n'
import { Panel } from './Panel'
import {
  clampPopupHeight,
  clampPopupWidth,
  clampStoredHeight,
  clampStoredWidth,
  loadManualHeight,
  loadManualWidth,
  saveManualHeight,
  saveManualWidth,
} from './popupLayout'
import * as store from './store'
import { C } from './styles'
import { MARKER, closeDrawer, getBridge, getCfg, getEffectiveRoot } from './workspace'
// ---------- 弹窗根:浮动面板,位于顶部 header 与输入框之间,带展开/收起动画 ----------
// 注意:同 Panel,DSH 0.2 起 slot 传空 props,此处不再声明/透传 use* 注入。
export function DrawerRoot() {
  // Drawer must follow the observable store: HeaderAction toggles store.open
  // directly, and a one-time useState snapshot never re-renders this component.
  const on = store.useOpen()
  const [shown, setShown] = useState(on)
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
      const inPopup = !!target?.closest('[data-dshwe-popup]')
      // 面板内的行级落点(move 到文件夹)由 Panel 在 React 层处理;这里只处理输入框插入。
      if (inPopup && !inComposer) { setDragKind(null); return }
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
