/**
 * 预览恢复状态(模块级内存,Panel 卸载后仍保留)。
 *
 * 按会话分桶(0.13.13):每个会话独立记 Tab + 预览文件(root/rel/name/size),
 * 会话 id 未知时以根目录字符串为 key 的单例桶兜底(resume 场景).
 * 同一会话切走再切回恢复其预览;切到没有记忆的会话默认落在文件夹页,
 * 不再把上一个会话的页签状态带过去显空预览。
 * 只记 Tab + 预览文件 + MD/HTML 渲染/源码视图(全局,不随会话分,只是展示偏好);
 * mermaid 渲染态不记——MermaidBlock 每次挂载都从 idle 开始。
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

interface SessionBucket {
  tab: PreviewTab
  preview: SavedPreviewRef | null
}

const buckets = new Map<string, SessionBucket>()
let savedMdView: MdView = 'rendered'
let savedHtmlView: HtmlView = 'rendered'

/** key 归一:空会话 id 退根目录键(未知会话的兜底桶)。 */
function bucketKey(sessionId: string | null | undefined, root: string | null): string {
  if (typeof sessionId === 'string' && sessionId !== '') return `s:${sessionId}`
  return `r:${root ?? ''}`
}

function bucket(sessionId: string | null | undefined, root: string | null): SessionBucket {
  const key = bucketKey(sessionId, root)
  let b = buckets.get(key)
  if (!b) { b = { tab: 'files', preview: null }; buckets.set(key, b) }
  return b
}

/** 取该会话记忆的页签(无记忆返回 'files'——切会话没命中就是文件夹页)。 */
export function getSavedTab(sessionId: string | null | undefined, root: string | null): PreviewTab {
  return bucket(sessionId, root).tab
}

export function savePreviewTab(sessionId: string | null | undefined, root: string | null, t: PreviewTab): void {
  bucket(sessionId, root).tab = t
}

export function getSavedPreview(sessionId: string | null | undefined, root: string | null): SavedPreviewRef | null {
  return bucket(sessionId, root).preview
}

export function savePreviewRef(sessionId: string | null | undefined, root: string, rel: string, name: string, size: number | null): void {
  bucket(sessionId, root).preview = { root, rel, name, size }
}

export function clearSavedPreview(sessionId: string | null | undefined, root: string | null): void {
  bucket(sessionId, root).preview = null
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

/** 同会话 + 同 root 才恢复预览(会话桶已隔离后主要防根目录变化让旧 rel 失效)。 */
export function shouldRestorePreview(saved: SavedPreviewRef | null, root: string | null): saved is SavedPreviewRef {
  return saved !== null && root !== null && saved.root === root
}

// ---------- 右栏接管转交:会话里点文件 → 本弹窗预览页 ----------
// 右栏正文(FileTabBody)选型命中后把目标发到这里;Panel 订阅后转换成
// openPreview(entry) 打开弹窗预览页。模块级最新值留存:请求到达时 Panel
// 若尚未挂载,挂载后 effect 读最新值补执行(同会话内不丢)。
export interface PreviewOpenRequest { root: string; rel: string; name: string; seq: number }

const openListeners = new Set<(r: PreviewOpenRequest) => void>()
let latestOpenRequest: PreviewOpenRequest | null = null
let openSeq = 0

export function requestPreviewOpen(root: string, rel: string, name: string): void {
  const req: PreviewOpenRequest = { root, rel, name, seq: ++openSeq }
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
  buckets.clear()
  savedMdView = 'rendered'
  savedHtmlView = 'rendered'
  latestOpenRequest = null
  openListeners.clear()
}
