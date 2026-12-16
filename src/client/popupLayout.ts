/**
 * 弹窗高度纯函数(无 DOM / 无副作用,可单元测试)。
 *
 * 背景:默认几何 = 会话区实测(顶部盖住 header 胶囊、底部盖住输入框上部、
 * 宽度取会话列宽的 55%),输入框多行变高、手机键盘弹起、会话切换后旧监听
 * 没更新都会让它忽高忽矮;旧下限 200 被头部+搜索框吃完就只剩几行。
 * 对策:自动测量保底 320 + 左下拖拽手动覆盖(存 localStorage,双击恢复自动)。
 */

/** 自动/手动高度下限:保底能看清 ~10 行文件。 */
export const POPUP_MIN_H = 320
/** 手动高度 localStorage key。 */
export const POPUP_MANUAL_KEY = 'dshwe.popupH.v1'
/** 手动宽度下限:再窄目录树没法看。 */
export const POPUP_MIN_W = 280
/** 手动宽度 localStorage key。 */
export const POPUP_MANUAL_W_KEY = 'dshwe.popupW.v1'
/** 默认顶部距视口顶的边距(与全屏 top=0 同锚点,留 8px;必然盖住 header 胶囊)。 */
export const POPUP_TOP_MARGIN = 8
/** 默认底部盖住输入框顶部的深度(固定像素:不超过半行文字,见 autoPopupBottom)。 */
export const POPUP_BOTTOM_OVERLAP_PX = 12
/** 默认宽度 = 会话列宽比例(略过半)。 */
export const POPUP_DEFAULT_WIDTH_RATIO = 0.55

/**
 * 自动高度数学(measurePopup 的 DOM-free 部分)。
 * @param top - 弹窗顶部(固定视口顶边距,与全屏同锚点)。
 * @param bottomLimit - 底部上限(输入框顶部 + 盖深,无输入框时 vh − 48)。
 * @param vh - 视口高度(移动端取 min(innerHeight, visualViewport.height))。
 * @returns 钳制到 [minH, vh − top − 16] 的高度;空间不足保底 minH(允许轻微盖住输入框)。
 */
export function autoPopupHeight(top: number, bottomLimit: number, vh: number, minH = POPUP_MIN_H): number {
  const maxH = Math.max(minH, vh - top - 16)
  // 保底可用:minH 优先(旧下限 200 被头部吃完只剩几行的教训),上限 maxH=max(minH, vh-top-16)
  // 保证不矮于 minH;当 vh-top-16 < minH(生产 top 恒 8 故极矮视口才可能)时 maxH=minH,
  // 弹窗可轻微压住输入框上沿(与盖深同向,可接受),不试图在装不下时硬缩到不可用。
  return Math.min(Math.max(minH, bottomLimit - top), maxH)
}

/**
 * 默认顶部:上界 = max(POPUP_TOP_MARGIN, 标题栏高度, header 顶部)。
 * 桌面宿主正式契约:根元素带 data-windows-titlebar 且内联
 * --dsh-windows-titlebar-height(px 标题栏高度),dockkit 浮窗同款读法
 * (floatBounds().top;CSS calc(var(--dsh-windows-titlebar-height) + 20px),
 * 全屏回落 20px)。普通态与全屏共用此下限,测不到(普通浏览器无此属性)
 * 退 header 顶部,再退 POPUP_TOP_MARGIN。不判断宿主类型,一套公式通用。
 */
export function autoPopupTop(headerTop?: number | null, titlebarHeight?: number | null): number {
  const bounds = [headerTop, titlebarHeight].filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
  if (bounds.length === 0) return POPUP_TOP_MARGIN
  return Math.max(POPUP_TOP_MARGIN, ...bounds.map((n) => Math.round(n)))
}

/**
 * 解析桌面标题栏高度 CSS 变量值(纯函数):'36px' → 36;非法/空 → null。
 * 调用方从根元素 getComputedStyle 取 --dsh-windows-titlebar-height。
 */
export function parseTitlebarHeight(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  const n = Number.parseFloat(String(raw).trim())
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 默认底部上限:输入框顶部 + 固定盖深(12px,不超过半行文字)。无输入框时退 vh − 48。
 */
export function autoPopupBottom(composerTop: number | null, vh: number): number {
  if (composerTop === null || !Number.isFinite(composerTop)) return vh - 48
  return Math.round(composerTop) + POPUP_BOTTOM_OVERLAP_PX
}

/**
 * 默认宽度:会话列宽 * 55%(略过半),钳制到 [minW, vw − 32]。
 * 会话列宽不可测时退设置页宽度(c.width)。
 */
export function autoPopupWidth(colWidth: number | null, vw: number, fallback: number, minW = POPUP_MIN_W): number {
  const base = colWidth !== null && Number.isFinite(colWidth) && colWidth > 0 ? Math.round(colWidth * POPUP_DEFAULT_WIDTH_RATIO) : fallback
  return clampPopupWidth(base, vw, minW)
}

/**
 * 手动高度钳制(拖拽中 / 渲染时用,顺手取整)。
 */
export function clampPopupHeight(h: number, top: number, vh: number, minH = POPUP_MIN_H): number {
  const maxH = Math.max(minH, vh - top - 16)
  return Math.min(Math.max(minH, Math.round(h)), maxH)
}

/**
 * 读手动高度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落自动高度)。
 */
export function loadManualHeight(key = POPUP_MANUAL_KEY): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(key)
    if (raw == null || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/**
 * 写手动高度:null 清除(恢复自动);存储不可用时静默忽略,自动高度兜底。
 */
export function saveManualHeight(h: number | null, key = POPUP_MANUAL_KEY): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    if (h == null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, String(Math.round(h)))
  } catch {
    /* 存储不可用时忽略,自动高度兜底 */
  }
}

/**
 * 手动宽度钳制(拖拽中 / 渲染时用,顺手取整)。
 * @param w - 拖拽目标宽度;左边缘左拉变宽(增量为负),右推变窄。
 * @param vw - 视口宽度;最大留 16px 边距,手机上自动收窄不挤出屏幕。
 */
export function clampPopupWidth(w: number, vw: number, minW = POPUP_MIN_W): number {
  const maxW = Math.max(minW, vw - 32)
  return Math.min(Math.max(minW, Math.round(w)), maxW)
}

/**
 * 读手动宽度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落设置页宽度)。
 */
export function loadManualWidth(key = POPUP_MANUAL_W_KEY): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(key)
    if (raw == null || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/**
 * 写手动宽度:null 清除(恢复设置页宽度);存储不可用时静默忽略。
 */
export function saveManualWidth(w: number | null, key = POPUP_MANUAL_W_KEY): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    if (w == null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, String(Math.round(w)))
  } catch {
    /* 存储不可用时忽略,设置页宽度兜底 */
  }
}

/**
 * 渲染时钳制已存的手动尺寸:localStorage 的旧值可能来自更大的视口,
 * 直接使用会溢出当前窗口。null 保持 null(回落自动高度/设置宽度)。
 */
export function clampStoredHeight(h: number | null, top: number, vh: number): number | null {
  return h == null ? null : clampPopupHeight(h, top, vh)
}

/** 渲染时钳制已存的手动宽度,逻辑同上。 */
export function clampStoredWidth(w: number | null, vw: number): number | null {
  return w == null ? null : clampPopupWidth(w, vw)
}
