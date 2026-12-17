import {
  isAbsoluteFsPath,
  normalizeAbsPath,
  parseAbsoluteFileAddress,
  parseSessionFileAddress,
  relFromAbs,
  splitAbsDirBase,
} from './format'
import * as store from './store'

export const FILE_TAB_ID = '@doubleelec/dsh-file-pop'
export const REVIEW_TAB_ID = '@doubleelec/dsh-file-pop/changes-review'
export const FILE_FALLBACK_KIND = 'dshwe-file'
export const REVIEW_FALLBACK_KIND = 'dshwe-changes-review'
export const WHOLE_MAX = 512 * 1024
export const PAGE_SIZE = 200

export interface SidebarRightLike {
  isExpanded?: () => boolean
  toggleExpanded?: () => void
  active?: () => { kind?: string; providerId?: string; ownerId?: string } | undefined
}

let sidebarRightSvc: SidebarRightLike | null = null

export function setSidebarRightSvc(svc: SidebarRightLike | null): void {
  sidebarRightSvc = svc
}

export function getSidebarRightSvc(): SidebarRightLike | null {
  return sidebarRightSvc
}

/**
 * 判断一个右栏标签是不是本插件的:按 tab 身份(providerId/ownerId 为插件 id),
 * 不再按 kind 等值——接管标签的 kind 可能是插件私有 kind(dshwe-file /
 * dshwe-changes-review)或与内置同名(text),按 kind 判断会把内置标签也误认
 * 成自己的,导致持续隐藏侧栏整列、展开按钮一并消失。
 */
export function isOwnTab(tab: { providerId?: string; ownerId?: string; kind?: string } | null | undefined): boolean {
  if (!tab) return false
  if (tab.providerId === FILE_TAB_ID || tab.ownerId === FILE_TAB_ID) return true
  if (tab.providerId === REVIEW_TAB_ID || tab.ownerId === REVIEW_TAB_ID) return true
  return false
}

/** 转交后关掉右侧栏本标签;正文在布局阶段(绘制前)调用时标签尚未进 layout、closeIn 会落空,故下一帧再试一次;关闭后恢复整列可见性。 */
export const closeTabAfterHandoff = (close: (() => void) | undefined): void => {
  close?.()
  window.setTimeout(() => { close?.(); showSidebarColumn() }, 320)
}

/** 若右侧栏还展开着则收起整列(用户诉求:进小窗时右侧栏别打开)。 */
export const collapseSidebarIfExpanded = (): void => {
  try {
    if (sidebarRightSvc?.isExpanded?.() === true) sidebarRightSvc.toggleExpanded?.()
  } catch { /* 无屏幕会话时忽略 */ }
}

// 转交前隐藏右侧栏整列:宿主在正文挂载前就展开了列,直接删 data 属性会被
// React 下一渲染覆盖,故改用标记类 + 全局式样(同悬停对比抑制的式样块管理),
// 标签关掉后移除标记恢复。仅隐藏视觉,不改布局状态。
export const hideSidebarColumn = (): void => {
  document.documentElement.classList.add('dshwe-takeover-hide-sidebar')
}
export const showSidebarColumn = (): void => {
  document.documentElement.classList.remove('dshwe-takeover-hide-sidebar')
}

/**
 * 地址 → {root, rel} 或拒绝原因。同时认 session / absolute 两种文件地址:
 * - 工作区内:root = 会话 cwd,rel = 相对部分;
 * - 工作区外(含 ../ 出圈):归一化绝对路径后拆「父目录 + 文件名」转交弹窗
 *   (root = 父目录,rel = 文件名),不再直接返回 outside 落回内置侧栏。
 */
export function resolveTakeoverTarget(
  address: string,
  sessionId: string | undefined,
  cwdFor: (id: string) => string | null,
): { root: string; rel: string } | { error: string } {
  const parsed = parseSessionFileAddress(address)
  const absolute = parsed === undefined ? parseAbsoluteFileAddress(address) : undefined
  if (!parsed && !absolute) return { error: 'invalid' }
  const rawPath = parsed ? parsed.path : absolute!.path
  const p = rawPath.replace(/\\/g, '/')
  if (p === '') return { error: 'dir' }
  const cwd = parsed ? (cwdFor(parsed.sessionId) ?? (parsed.sessionId === sessionId ? store.getActiveCwd() : null)) : (sessionId ? cwdFor(sessionId) : null) ?? store.getActiveCwd() ?? null
  if (isAbsoluteFsPath(p)) {
    const abs = normalizeAbsPath(p)
    // 工作区内:root = cwd,rel = 相对部分
    if (cwd) {
      const rel = relFromAbs(cwd, abs)
      if (rel !== undefined) {
        if (rel === '') return { error: 'dir' }
        return { root: cwd, rel }
      }
    }
    // 工作区外:拆父目录 + 文件名转交
    const { dir, base } = splitAbsDirBase(abs)
    if (base === '') return { error: 'dir' }
    return { root: dir, rel: base }
  }
  // 相对路径:先与 cwd 一起归一(处理 ../),再按上面的绝对规则分流
  if (!cwd) return { error: 'noroot' }
  const abs = normalizeAbsPath(p, cwd)
  const rel = relFromAbs(cwd, abs)
  if (rel !== undefined) {
    if (rel === '') return { error: 'dir' }
    return { root: cwd, rel }
  }
  const { dir, base } = splitAbsDirBase(abs)
  if (base === '') return { error: 'dir' }
  return { root: dir, rel: base }
}
