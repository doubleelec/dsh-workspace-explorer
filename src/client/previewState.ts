/**
 * 预览恢复状态(模块级内存,Panel 卸载后仍保留)。
 *
 * 只记 Tab + 预览文件(root/rel/name/size) + MD/HTML 渲染/源码视图;
 * mermaid 渲染态不记——MermaidBlock 每次挂载都从 idle 开始,
 * 重开预览即回到「渲染图表」按钮,不自动拉 CDN。
 */

export type PreviewTab = 'files' | 'preview' | 'settings'
export type MdView = 'rendered' | 'source'
export type HtmlView = 'rendered' | 'source'

export interface SavedPreviewRef {
  root: string
  rel: string
  name: string
  size: number | null
}

let savedTab: PreviewTab = 'files'
let savedPreview: SavedPreviewRef | null = null
let savedMdView: MdView = 'rendered'
let savedHtmlView: HtmlView = 'rendered'

export function getSavedTab(): PreviewTab {
  return savedTab
}

export function savePreviewTab(t: PreviewTab): void {
  savedTab = t
}

export function getSavedPreview(): SavedPreviewRef | null {
  return savedPreview
}

export function savePreviewRef(root: string, rel: string, name: string, size: number | null): void {
  savedPreview = { root, rel, name, size }
}

export function clearSavedPreview(): void {
  savedPreview = null
}

export function getSavedMdView(): MdView {
  return savedMdView
}

export function saveMdView(v: MdView): void {
  savedMdView = v
}

export function getSavedHtmlView(): HtmlView {
  return savedHtmlView
}

export function saveHtmlView(v: HtmlView): void {
  savedHtmlView = v
}

/** 同 root 才恢复预览(工作区切换后旧 rel 不再有效)。 */
export function shouldRestorePreview(saved: SavedPreviewRef | null, root: string | null): saved is SavedPreviewRef {
  return saved !== null && root !== null && saved.root === root
}

// ---------- 右栏接管转交:会话里点文件 → 本弹窗预览页 ----------
// 右栏正文(FileTabBody)选型命中后把目标发到这里;Panel 订阅后转换成
// openPreview(entry) 打开弹窗预览页。模块级最新值留存:请求到达时 Panel
// 若尚未挂载,挂载后 effect 读最新值补执行(同会话内不丢)。
export interface PreviewOpenRequest { root: string; rel: string; name: string; size: number | null; seq: number }

const openListeners = new Set<(r: PreviewOpenRequest) => void>()
let latestOpenRequest: PreviewOpenRequest | null = null
let openSeq = 0

export function requestPreviewOpen(root: string, rel: string, name: string, size: number | null): void {
  const req: PreviewOpenRequest = { root, rel, name, size, seq: ++openSeq }
  latestOpenRequest = req
  openListeners.forEach((fn) => { try { fn(req) } catch { /* 单个订阅者抛错不阻断其余 */ } })
}

export function getLatestPreviewOpenRequest(): PreviewOpenRequest | null {
  return latestOpenRequest
}

export function subscribePreviewOpen(fn: (r: PreviewOpenRequest) => void): () => void {
  openListeners.add(fn)
  return () => { openListeners.delete(fn) }
}

/** 测试用:清空记忆(生产代码勿调)。 */
export function __resetPreviewStateForTest(): void {
  savedTab = 'files'
  savedPreview = null
  savedMdView = 'rendered'
  savedHtmlView = 'rendered'
  latestOpenRequest = null
  openListeners.clear()
}
