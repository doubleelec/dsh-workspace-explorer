/**
 * 预览恢复状态(模块级内存,Panel 卸载后仍保留)。
 *
 * 按会话分桶(0.13.13):每个会话独立记 Tab + 预览文件(root/rel/name/size)
 * + 浏览位置(展开的目录 rel 列表、文件树滚动、预览滚动、搜索词,0.13.14),
 * 会话 id 未知时以根目录字符串为 key 的单例桶兜底(resume 场景).
 * 同一会话切走再切回恢复其预览与浏览位置;切到没有记忆的会话默认落在
 * 文件夹页,不再把上一个会话的页签状态带过去显空预览。
 * 只记 Tab + 预览文件 + 浏览位置 + MD/HTML 渲染/源码视图(全局展示偏好);
 * mermaid 渲染态不记——MermaidBlock 每次挂载都从 idle 开始。
 */

import { normRoot, sameRootPath } from './format'

export type PreviewTab = 'files' | 'preview' | 'settings'
export type MdView = 'rendered' | 'source'
export type HtmlView = 'rendered' | 'source'

export interface SavedPreviewRef {
  root: string
  rel: string
  name: string
  size: number | null
}

/** 文件浏览位置(0.13.14):展开目录、两处滚动、搜索词;缺省全零/空(无记忆)。 */
export interface SavedBrowseState {
  expanded: string[]
  treeScrollTop: number
  previewScrollTop: number
  filter: string
}

interface SessionBucket {
  tab: PreviewTab
  preview: SavedPreviewRef | null
  browse: SavedBrowseState
}

const buckets = new Map<string, SessionBucket>()
let savedMdView: MdView = 'rendered'
let savedHtmlView: HtmlView = 'rendered'

/** key 归一:空会话 id 返回 null(无桶)。避免未知会话共用根目录桶导致
 *  预览状态跨会话 carry-over:未知会话不落桶,读取给默认值、写入为空操作。 */
function bucketKey(sessionId: string | null | undefined, root: string | null): string | null {
  if (typeof sessionId !== 'string' || sessionId === '') return null
  return `s:${sessionId}`
}

function bucket(sessionId: string | null | undefined, root: string | null): SessionBucket | null {
  const key = bucketKey(sessionId, root)
  if (key === null) return null
  let b = buckets.get(key)
  if (!b) { b = { tab: 'files', preview: null, browse: { expanded: [], treeScrollTop: 0, previewScrollTop: 0, filter: '' } }; buckets.set(key, b) }
  return b
}

/** 取该会话记忆的页签(无记忆/未知会话返回 null 或 'files'——切会话没命中就是文件夹页)。 */
export function getSavedTab(sessionId: string | null | undefined, root: string | null): PreviewTab | null {
  const b = bucket(sessionId, root)
  return b ? b.tab : null
}

export function savePreviewTab(sessionId: string | null | undefined, root: string | null, t: PreviewTab): void {
  const b = bucket(sessionId, root)
  if (b) b.tab = t
}

export function getSavedPreview(sessionId: string | null | undefined, root: string | null): SavedPreviewRef | null {
  const b = bucket(sessionId, root)
  return b ? b.preview : null
}

export function savePreviewRef(sessionId: string | null | undefined, root: string, rel: string, name: string, size: number | null): void {
  const b = bucket(sessionId, root)
  if (b) b.preview = { root, rel, name, size }
}

export function clearSavedPreview(sessionId: string | null | undefined, root: string | null): void {
  const b = bucket(sessionId, root)
  if (b) b.preview = null
}

/** 浏览位置:取/存整份(存时深拷贝展开列表,防外部 mutate 串扰桶)。 */
export function getSavedBrowse(sessionId: string | null | undefined, root: string | null): SavedBrowseState {
  const b = bucket(sessionId, root)
  if (!b) return { expanded: [], treeScrollTop: 0, previewScrollTop: 0, filter: '' }
  const bb = b.browse
  return { expanded: [...bb.expanded], treeScrollTop: bb.treeScrollTop, previewScrollTop: bb.previewScrollTop, filter: bb.filter }
}

export function saveBrowse(sessionId: string | null | undefined, root: string | null, s: SavedBrowseState): void {
  const b = bucket(sessionId, root)
  if (b) b.browse = { expanded: [...s.expanded], treeScrollTop: s.treeScrollTop, previewScrollTop: s.previewScrollTop, filter: s.filter }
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

/**
 * 可恢复预览(按自身根恢复):
 * - 无保存 / saved.root 为空 → 不恢复(空根读不到文件);
 * - saved.root 为根 '/' 本身(合法根,归一后为空串形态)→ 恢复;
 * - saved.root 与当前文件树根归一相等 → 恢复(工作区内);
 * - saved.root 非空但与当前树根不同 → 恢复(工作区外文件,读用 saved.root,
 *   回「文件」切回工作区后重挂载仍能找回,B 条不丢失)。
 * 判定:任一非空 saved.root 都可恢复;归一相等与否只决定读路径用 saved.root
 * 还是当前根(读恒用 saved.root,见调用方)。'/' 经 normRoot 变空串,故单列合法。
 */
export function shouldRestorePreview(saved: SavedPreviewRef | null, root: string | null): saved is SavedPreviewRef {
  if (saved === null || saved.root === '') return false
  if (root === null || root === '') return true
  if (saved.root === '/') return true
  return sameRootPath(saved.root, root) || normRoot(saved.root) !== ''
}

/**
 * 宿主 tab 注册表的共存规则镜像(纯函数,供接管注册选择与单测)。
 * 与 @deepseek-ai/dsh-client-ui-sidebar-right 的 coexists 逐字同款:
 * extension 与 builtin 可成对占同一 kind(extension 在位、builtin 恢复),
 * fallback 与任何档都不共存,同档第二份也不行。
 * 桌面宿主把 text 注册为 fallback 时,插件以 extension 抢注原 kind 必抛——
 * 注册侧据此改走自有 kind 兜底(见 client/index.tsx 的 registerWithFallback)。
 */
export function coexistsForTest(heldBand: 'extension' | 'builtin' | 'fallback', heldShadowed: boolean, band: 'extension' | 'builtin' | 'fallback'): boolean {
  return band !== 'fallback' && heldBand !== 'fallback' && heldBand !== band && !heldShadowed
}

// ---------- 右栏接管转交:会话里点文件 → 本弹窗预览页 ----------
// 右栏正文(FileTabBody)选型命中后把目标发到这里;Panel 订阅后转换成
// openPreview(entry) 打开弹窗预览页。模块级最新值留存:请求到达时 Panel
// 若尚未挂载,挂载后 effect 读最新值补执行(同会话内不丢)。
//
// sessionId 必带(未知为 null):Panel 关抽屉/切会话会卸载重挂,而模块级
// latestOpenRequest 不会随之清空。若请求不带会话、且消费后不作废,下一
// 个会话新挂载的 Panel 会把它当"待补执行"重放,把上一个会话的文件预览
// 带进新会话(0.15.6 仍复现的 carry-over)。sessionId 管归属,clear 管一次性。
export interface PreviewOpenRequest {
  sessionId: string | null
  root: string
  rel: string
  name: string
  seq: number
}

const openListeners = new Set<(r: PreviewOpenRequest) => void>()
let latestOpenRequest: PreviewOpenRequest | null = null
let openSeq = 0

export function requestPreviewOpen(root: string, rel: string, name: string, sessionId: string | null = null): void {
  const req: PreviewOpenRequest = { sessionId, root, rel, name, seq: ++openSeq }
  latestOpenRequest = req
  openListeners.forEach((fn) => { try { fn(req) } catch { /* 单个订阅者抛错不阻断其余 */ } })
}

export function getLatestPreviewOpenRequest(): PreviewOpenRequest | null {
  return latestOpenRequest
}

/** 归属判断:未知会话(null)的请求沿用旧行为对任意 Panel 开放;已知则须同会话。 */
export function previewOpenRequestForSession(req: PreviewOpenRequest | null, sessionId: string | null): req is PreviewOpenRequest {
  if (req === null) return false
  return req.sessionId === null || req.sessionId === sessionId
}

/** 请求已被所属会话消费:作废,避免 Panel 卸载重挂后再次执行(seq 只用于防止误清后到的新请求)。 */
export function clearPreviewOpenRequest(seq?: number): void {
  if (seq === undefined || latestOpenRequest?.seq === seq) latestOpenRequest = null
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
