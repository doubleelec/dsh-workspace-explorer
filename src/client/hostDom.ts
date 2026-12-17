import { autoPopupTop, autoPopupBottom, autoPopupHeight, autoPopupWidth, clampPopupHeight, clampPopupWidth, clampStoredHeight, clampStoredWidth, loadManualHeight, loadManualWidth, parseTitlebarHeight, saveManualHeight, saveManualWidth } from './popupLayout'
import styles from './panel.module.css'
const C = (k: string): string => styles[k] ?? k
export const viewportHeight = (): number => Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight)
export const measurePopup = (): { top: number; height: number } => {
  const vh = viewportHeight()
  const header = queryHeader()
  const hr = rectOf(header)
  // 桌面标题栏高度(宿主正式契约):根元素 data-windows-titlebar +
  // --dsh-windows-titlebar-height;普通浏览器无此属性时为 null,退 header 顶。
  const top = autoPopupTop(isVisibleRect(hr) ? hr.top : null, measureTitlebarHeight())
  const composer = queryComposer()
  const cr = rectOf(composer)
  const bottomLimit = autoPopupBottom(isVisibleRect(cr) ? cr.top : null, vh)
  return { top, height: autoPopupHeight(top, bottomLimit, vh) }
}

/** 读桌面标题栏高度:根元素 data-windows-titlebar + CSS 变量(与 dockkit 同款)。 */
export const measureTitlebarHeight = (): number | null => {
  try {
    const root = document.documentElement
    if (!root.hasAttribute('data-windows-titlebar')) return null
    return parseTitlebarHeight(getComputedStyle(root).getPropertyValue('--dsh-windows-titlebar-height'))
  } catch { return null }
}

/** 默认宽度测量:会话列宽(主窗口去掉左侧边栏)的 55%;不可测退设置页宽度。 */
export const measureDefaultWidth = (fallback: number): number => {
  try {
    const composer = queryComposer()
    const cr = rectOf(composer)
    if (composer instanceof HTMLElement && isVisibleRect(cr)) {
      let p: HTMLElement | null = composer.parentElement
      while (p && p !== document.body) {
        const r = rectOf(p)
        if (isVisibleRect(r) && r.width >= cr.width + 40 && r.top <= cr.top - 100) {
          return autoPopupWidth(r.width, window.innerWidth, fallback)
        }
        p = p.parentElement
      }
    }
  } catch { /* 无屏幕会话时退兜底宽度 */ }
  return clampPopupWidth(fallback, window.innerWidth)
}

// 全屏测量:只罩会话消息区。
// 左边界顺输入框向上冒泡找会话列容器:输入框恒可见且必在会话列内,
// 向上爬的第一个"明显比输入框宽"的可见祖先即会话列(收起 x=56 / 展开 x=280,
// 实时跟随侧边栏伸缩)。这比查 [data-slot="sidebar"]/会话列槽位可靠 ——
// 槽位可能是 0 宽占位、会话列可能有隐藏副本,冒泡只认有盒子的祖先。
// 右 = 可见 details 栏左 edge - 8(没打开时退视口右 edge);
// 上 = 桌面标题栏高度(dockkit 同款:--dsh-windows-titlebar-height,全屏回落 20px;
//     无此属性的普通浏览器为 0,仍顶满视口,工具栏全盖住;纵向空间全给文件预览);
// 下 = 视口底 - 8(盖住输入框:用户要求最大化时输入框也盖住,关弹窗即可恢复输入;
//     底部仅留 8px 边距,不再为输入框预留——代价是全屏时打不了字,退出全屏/关闭即恢复)。
export const measureFullscreen = (): { top: number; left: number; width: number; height: number } => {
  const vh = viewportHeight()
  const vw = window.innerWidth
  const header = queryHeader()
  const composer = queryComposer()
  const details = pickVisible('[data-slot="details"]')
  const composerRect = rectOf(composer)
  const dtRect = rectOf(details)
  // 会话列:从输入框向上冒泡。注意包输入框的栈容器虽宽、顶部却与输入框齐平,
  // 必须跳过 —— 只要"更宽且向上延伸至少 100px"(盖住消息区)的可见祖先。
  // 同时记下最深宽容器的 left(短会话列的极端 fallback,至少保证左侧让位正确)。
  let colRect: DOMRect | null = null
  let colLeft: number | null = null
  if (composer instanceof HTMLElement && isVisibleRect(composerRect)) {
    let p: HTMLElement | null = composer.parentElement
    while (p && p !== document.body) {
      const r = rectOf(p)
      if (isVisibleRect(r) && r.width >= composerRect.width + 40) {
        if (colLeft === null) colLeft = r.left
        if (r.top <= composerRect.top - 100) { colRect = r; break }
      }
      p = p.parentElement
    }
  }
  // 冒泡失败才退到槽位查询(只认可见节点)
  if (!colRect) {
    const col = queryConvCol(header)
    const r = rectOf(col)
    if (isVisibleRect(r)) colRect = r
  }
  const left = colRect ? Math.round(colRect.left) + 8 : colLeft !== null ? Math.round(colLeft) + 8 : 16
  const right = isVisibleRect(dtRect) && dtRect.left > left ? Math.round(dtRect.left) - 8 : vw - 16
  // 上:桌面标题栏高度(系统按钮行不盖),测不到回落 0 顶满视口(与 dockkit 全屏回落同向)
  const top = measureTitlebarHeight() ?? 0
  // 下:视口底 - 8 —— 全屏覆盖输入框(用户要求)。composerRect 仅供冒泡找会话列,
  // 不再用于底部收窄;输入框被盖住期间打不了字,退出全屏/关闭弹窗即恢复。
  const bottomLimit = vh - 8
  const out = {
    top,
    left,
    width: Math.max(320, right - left),
    height: Math.max(320, bottomLimit - top),
  }
  return out
}

// 可见节点挑选:页面可能有多个会话副本(非活跃会话的隐藏节点 rect 全 0),
// 只选非零面积最大的;一个都不可见时返回 null(由调用方 fallback,不再用隐藏节点)
export const rectOf = (el: Element | null): DOMRect | null =>
  el instanceof HTMLElement ? el.getBoundingClientRect() : null
export const isVisibleRect = (r: DOMRect | null): r is DOMRect =>
  !!r && r.width > 0 && r.height > 0
export function pickVisible(sel: string): Element | null {
  const all = Array.from(document.querySelectorAll(sel))
  let best: Element | null = null
  let bestArea = 0
  for (const el of all) {
    const r = rectOf(el)
    if (!isVisibleRect(r)) continue
    const area = r.width * r.height
    if (area > bestArea) { bestArea = area; best = el }
  }
  return best
}
// composer 锚点:输入框容器(实测 data-slot="conversation.composer.bar",
// 旧 [data-composer-card] 在当前壳不存在,仅作兼容 fallback)
export const queryComposer = (): Element | null =>
  pickVisible('[data-slot="conversation.composer.bar"], [data-slot="conversation.composer"], [data-composer-card]')
// 会话列锚点:只认可见节点 —— 可见 header 的会话祖先(且该祖先可见)优先,
// 否则直接取面积最大的可见会话列。header 本身常被压成 0 高,不可靠时直接忽略它。
export const queryConvCol = (header: Element | null): Element | null => {
  const viaHeader = header instanceof HTMLElement ? header.closest('[data-slot="conversation"]') : null
  if (viaHeader instanceof HTMLElement && isVisibleRect(rectOf(viaHeader))) return viaHeader
  return pickVisible('[data-slot="conversation"]')
}
export const queryHeader = (): Element | null =>
  pickVisible('[data-slot="conversation.session.header"]')










