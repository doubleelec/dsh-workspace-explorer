/**
 * 纯格式化工具(浏览器端,无 DOM / 无副作用),供面板与单元测试复用。
 */

/** 人类可读文件大小(空值返回空串)。 */
export const fmtSize = (n: number | null | undefined): string => {
  if (n == null) return ''
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1048576).toFixed(1)} MB`
}

/** 浏览器安全的 basename(兼容正斜杠结尾;DSH 内不依赖 node:path)。 */
export const basename = (p: string): string => { const s = p.replace(/\/+$/, ''); const i = s.lastIndexOf('/'); return i >= 0 ? s.slice(i + 1) : s }

/** 路径归一化(比较用):反斜杠转正斜杠、去尾斜杠、小写——Windows 下会话 cwd 与工作区 path 常在三处不一致。 */
export const normPath = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/** 根目录相等比较(归一化后):反斜杠转正斜杠、去尾斜杠;不做大小写折叠以免误判 Linux 目录。 */
const normRoot = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
export function sameRootPath(a: string, b: string): boolean {
  return normRoot(a) === normRoot(b)
}
/** 导出归一函数:previewState 的恢复比较与此处共用一份逻辑(禁止两处各写一遍)。 */
export { normRoot }

/**
 * 显示用路径:统一分隔符为当前系统原生形式(Windows 用反斜杠,其余用正斜杠)。
 * 内部拼接/比较一律用正斜杠归一形态,仅展示与 @ 引用文本走这里,避免
 * 同一路径 D:\...\a/b.md 混用两种分隔符。
 */
export function displayPath(p: string): string {
  const sep = typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent || '') ? '\\' : '/'
  return p.replace(/\\/g, '/').split('/').join(sep)
}

/** 取小写扩展名;点开头(隐藏文件)或无扩展名返回空串。 */
export const extOf = (name: string): string => { const i = name.lastIndexOf('.'); return i <= 0 ? '' : name.slice(i + 1).toLowerCase() }

/** 展示层噪声目录名单(与 host 名单一致,前端展示过滤用,host 不动)。 */
export const NOISE_DIRS = ['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'dist', 'build', '.next', '.nuxt', 'coverage', '.idea', 'target']

/** 展示层噪声判断(纯前端,host 不动):名单命中的目录必藏;hideNoise 开时外加所有 `.` 开头目录。点开头文件永远保留。 */
export function isNoiseDir(name: string, hideNoise: boolean): boolean {
  return NOISE_DIRS.includes(name) || (hideNoise && name.startsWith('.'))
}

export interface VisibleEntry { name: string; type: 'directory' | 'file' }

/** 展示层过滤:文件树渲染前调用;host 返回全量,@ 搜索走原数据不受影响。 */
export function visibleEntries<T extends VisibleEntry>(entries: T[], hideNoise: boolean): T[] {
  if (!hideNoise) return entries.filter((e) => !(e.type === 'directory' && NOISE_DIRS.includes(e.name)))
  return entries.filter((e) => e.type !== 'directory' || !isNoiseDir(e.name, true))
}

/** 目录树文本节点。 */
interface TreeFormatNode { name: string; type: string; children: TreeFormatNode[] }

/** 把 /dsh-we/api/tree 的平铺条目渲染成带缩进与树形连线的文本块(目录拖拽 / 多选批量插入共用)。 */
export function formatTreeBlock(name: string, entries: Array<{ rel: string; type: string; name: string }>, truncated: boolean): string {
  const root: TreeFormatNode = { name, type: 'directory', children: [] }
  const map = new Map<string, TreeFormatNode>([['', root]])
  for (const e of entries) {
    const segs = e.rel.split('/')
    const node: TreeFormatNode = { name: e.name, type: e.type, children: [] }
    map.set(e.rel, node)
    const parent = segs.length > 1 ? segs.slice(0, -1).join('/') : ''
    map.get(parent)?.children.push(node)
  }
  const out: string[] = []
  const walk = (node: TreeFormatNode, prefix: string, isLast: boolean, isRoot: boolean): void => {
    if (isRoot) {
      out.push(`${node.name}/`)
    } else {
      out.push(`${prefix}${isLast ? '└── ' : '├── '}${node.name}${node.type === 'directory' ? '/' : ''}`)
      prefix += isLast ? '    ' : '│   '
    }
    node.children.forEach((c, i) => walk(c, prefix, i === node.children.length - 1, false))
  }
  walk(root, '', true, true)
  if (truncated) out.push('…')
  return out.join('\n')
}

// ---------- 右栏 tab 接管:宿主文件地址(dsh-resource://file/session/<id>/<path>)----------
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/'

/** 解析 session 域文件地址;absolute 域/非法地址返回 undefined(与宿主 parseFileAddress 同款语义)。 */
export function parseSessionFileAddress(address: string): { sessionId: string; path: string } | undefined {
  if (!address.startsWith(FILE_ADDRESS_PREFIX)) return undefined
  const end = address.search(/[?#]/)
  const body = end === -1 ? address.slice(FILE_ADDRESS_PREFIX.length) : address.slice(FILE_ADDRESS_PREFIX.length, end)
  const segs = body.split('/')
  if (segs[0] !== 'session') return undefined
  const rawId = segs[1]
  const rawPath = segs.slice(2)
  if (!rawId || rawPath.length === 0) return undefined
  try {
    return { sessionId: decodeURIComponent(rawId), path: rawPath.map((s) => decodeURIComponent(s)).join('/') }
  } catch {
    return undefined
  }
}

/**
 * 解析 absolute 域文件地址(dsh-resource://file/absolute/<绝对路径>):无 session,
 * 路径直接还原为绝对文件系统路径。工作区外的文件经此转交弹窗预览,不再落回内置侧栏。
 */
export function parseAbsoluteFileAddress(address: string): { path: string } | undefined {
  if (!address.startsWith(FILE_ADDRESS_PREFIX)) return undefined
  const end = address.search(/[?#]/)
  const body = end === -1 ? address.slice(FILE_ADDRESS_PREFIX.length) : address.slice(FILE_ADDRESS_PREFIX.length, end)
  const segs = body.split('/')
  if (segs[0] !== 'absolute') return undefined
  const rawPath = segs.slice(1)
  if (rawPath.length === 0 || rawPath.every((s) => s === '')) return undefined
  try {
    return { path: rawPath.map((s) => decodeURIComponent(s)).join('/') }
  } catch {
    return undefined
  }
}

/** 地址末段文件名(tab 标题用,逐段解码)。 */
export function basenameOfAddress(address: string): string {
  const clean = address.split(/[?#]/)[0] ?? address
  const last = clean.slice(clean.lastIndexOf('/') + 1)
  if (last === '') return address
  try { return decodeURIComponent(last) } catch { return last }
}

/** 绝对文件系统路径?盘符形(C:/)、根形(/…)、UNC(//server)均算,反斜杠先归一。 */
export function isAbsoluteFsPath(p: string): boolean {
  const n = p.replace(/\\/g, '/')
  return n.startsWith('/') || /^[A-Za-z]:(\/|$)/.test(n)
}

/**
 * 把可能是相对/混杂形态的路径归一化为绝对路径:
 * - 反斜杠转正斜杠,先剥前导斜杠盘符形态 /C:/…(地址段还原常见,否则会拼出
 *   C:/C:/… 双盘符,Host 侧 stat 报 ENOENT);
 * - 绝对路径(盘符/根/UNC)原样归一(去尾斜杠、合并 .. 与 .);
 * - 相对路径先与 cwd 一起归一(处理 ../),再拆;
 * - 无 cwd 时相对路径原样返回(交给调用方拒)。
 */
export function normalizeAbsPath(p: string, cwd?: string): string {
  let n = p.replace(/\\/g, '/')
  // 盘符前导斜杠:/C:/... → C:/...('/C:' 的 ':' 后必须是 / 或串尾,避免误伤普通根路径)
  if (/^\/[A-Za-z]:(\/|$)/.test(n)) n = n.slice(1)
  const isAbs = isAbsoluteFsPath(n)
  if (!isAbs) {
    if (!cwd) return n.replace(/\/+$/, '')
    const base = cwd.replace(/\\/g, '/')
    const baseAbs = /^\/[A-Za-z]:(\/|$)/.test(base) ? base.slice(1) : base
    n = `${baseAbs.replace(/\/+$/, '')}/${n}`
  }
  // 合并 . 与 .. 段(绝对路径语义;PC 前导段保留盘符/根)
  const unc = n.startsWith('//')
  const drive = /^[A-Za-z]:/.test(n) ? n.slice(0, 2) : ''
  const rest = drive ? n.slice(2) : n
  const segs: string[] = []
  for (const seg of rest.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') { segs.pop(); continue }
    segs.push(seg)
  }
  const joined = segs.join('/')
  if (drive) return joined ? `${drive}/${joined}` : `${drive}/`
  if (unc) return `//${joined}`
  return `/${joined}`
}

/**
 * 把归一化后的绝对路径拆成 { dir, base }:dir 为父目录(Host 根目录约束用),
 * base 为文件名。盘符根目录文件的 dir 退化为盘符根(C:/)。
 */
export function splitAbsDirBase(abs: string): { dir: string; base: string } {
  const n = normalizeAbsPath(abs)
  const i = n.lastIndexOf('/')
  if (i < 0) return { dir: n, base: '' }
  let dir = n.slice(0, i) || '/'
  // 盘符根目录文件(C:/a.txt):切点在盘符斜杠上,父目录须保留成 C:/ 而非 C:(Host 按根约束解析)
  if (/^[A-Za-z]:$/.test(dir)) dir = `${dir}/`
  const base = n.slice(i + 1)
  return { dir, base }
}

/**
 * 由条目绝对路径与相对 rel 反推其根目录(预览自身根):abs 必须以 rel 结尾,
 * 切掉尾部 rel 段即根;对不齐(手造 entry)返回 null 由调用方退到当前树根。
 * 直接用 entry 自身数据推导,避免用「已保存预览」的根——会话桶忽略 root 时
 * 会串到上一个文件的根,导致工作区外文件按工作区根去读(ENOENT)。
 */
export function rootFromEntryPath(absPath: string, rel: string, fallback: string | null): string | null {
  const a = absPath.replace(/\\/g, '/').replace(/\/+$/, '')
  const r = rel.replace(/\\/g, '/').replace(/^\/+/, '')
  if (r === '') return fallback
  const suffix = `/${r}`
  if (a.toLowerCase().endsWith(suffix.toLowerCase())) {
    const root = a.slice(0, a.length - suffix.length)
    return root === '' ? '/' : root
  }
  return fallback
}

/**
 * abs 在 root 之下时返回相对部分(相等返回 ''),不在其下返回 undefined。
 * 比较大小写不敏感(Windows 盘符/路径大小写惯例),切片用原始归一串保大小写。
 */
export function relFromAbs(root: string, abs: string): string | undefined {
  const nr = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const na = abs.replace(/\\/g, '/').replace(/\/+$/, '')
  if (nr === '') return undefined
  if (na.toLowerCase() === nr.toLowerCase()) return ''
  const prefix = nr.toLowerCase() + '/'
  if (!na.toLowerCase().startsWith(prefix)) return undefined
  return na.slice(nr.length + 1)
}

/** 可在预览页用浏览器原生元素渲染的媒体类型(按扩展名);图/PDF/音/视,
 *  其余二进制仍只提示引用(系统/宿主能力之外不堆代码)。 */
const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  avif: 'image/avif',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
}

/** 文件名 → 媒体 MIME(小写扩展名匹配),非媒体返回 undefined。 */
export function mediaTypeOf(name: string): string | undefined {
  const dot = name.lastIndexOf('.')
  if (dot < 0) return undefined
  return MEDIA_TYPES[name.slice(dot + 1).toLowerCase()]
}

/** 媒体文件路由(绝对路径,与文本接口 api() 的 /dsh-we/api/* 同形);页面 <base href="./"> 下相对路径会落到站点根而非插件路由。 */
export function mediaFileUrl(root: string, rel: string): string {
  return `/dsh-we/api/media?${new URLSearchParams({ root, rel }).toString()}`
}

/**
 * Markdown 内嵌图片 src → 可直接放进 <img> 的地址(纯函数,供渲染层与单测共用)。
 * - http(s)://、//、data:(大小写不敏感)外链原样返回;
 * - 相对路径以 md 工作区相对路径(mdRel)所在目录为基:归一化 `.`/`..` 段,
 *   越出工作区根返回 null,decode 后须命中 mediaTypeOf;
 * - 空串、根路径/反斜杠开头、任何 scheme(file:、C: 等)一律 null——
 *   调用方据此回退纯文本 alt,不会拼出可外跳地址。
 * 返回值是已归一的 rel 或原样外链;工作区外链由 mediaFileUrl(root, rel) 拼装。
 */
export function resolveEmbeddedMediaRel(src: string, mdRel: string): string | null {
  const s = src.trim().replace(/^<|>$/g, '')
  if (s === '') return null
  if (/^https?:\/\//i.test(s) || s.startsWith('//') || /^data:/i.test(s)) return s
  if (s.startsWith('/') || s.startsWith('\\') || /^[a-z][a-z0-9+.-]*:/i.test(s)) return null
  const dir = mdRel.includes('/') ? mdRel.slice(0, mdRel.lastIndexOf('/')) : ''
  const joined = dir === '' ? s : `${dir}/${s}`
  const parts: string[] = []
  for (const seg of joined.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') { if (parts.length === 0) return null; parts.pop(); continue }
    parts.push(seg)
  }
  const rel = parts.join('/')
  if (rel === '') return null
  let decoded: string
  try { decoded = decodeURIComponent(rel) } catch { return null }
  if (mediaTypeOf(decoded) === undefined) return null
  return decoded
}

/** resolveEmbeddedMediaRel 的结果是否外链(http(s)://、//、data:),原样可放进 <img src>;否则为工作区相对路径,须经 mediaFileUrl 拼装。 */
export function isExternalEmbeddedSrc(resolved: string): boolean {
  return /^https?:\/\//i.test(resolved) || resolved.startsWith('//') || /^data:/i.test(resolved)
}

/** 1-based 行号 → 0-based 页号(与 peek 分页 pageSize 对齐)。 */
export function pageForLine(line: number, pageSize: number): number {
  if (!Number.isFinite(line) || line <= 1) return 0
  const size = pageSize > 0 ? Math.floor(pageSize) : 200
  return Math.floor((Math.floor(line) - 1) / size)
}

// ---------- 右栏接管:宿主 changes-review 地址与数据(已修改文件点开的是 review 标签而非文件地址)----------
const CHANGES_REVIEW_PREFIX = 'dsh-resource://changes-review/session/'

export interface ChangesReviewCoordinates { sessionId: string; seq: number; turn: number }

/** 解析 changes-review 地址(与宿主 parseChangesReviewAddress 同款语义)。 */
export function parseChangesReviewAddress(address: string): ChangesReviewCoordinates | undefined {
  if (!address.startsWith(CHANGES_REVIEW_PREFIX)) return undefined
  const parts = address.slice(CHANGES_REVIEW_PREFIX.length).split('/')
  if (parts.length !== 3) return undefined
  const [rawId, seqText, turnText] = parts as [string, string, string]
  if (rawId === '' || !/^\d+$/.test(seqText) || !/^[1-9]\d*$/.test(turnText)) return undefined
  try {
    return { sessionId: decodeURIComponent(rawId), seq: Number(seqText), turn: Number(turnText) }
  } catch {
    return undefined
  }
}

/** 摘要路由(document-relative,与宿主 changesSummaryUrl 同形)。 */
export function changesSummaryUrl(sessionId: string, seq: number): string {
  return `api/changes.summary?${new URLSearchParams({ sessionId, seq: String(seq) }).toString()}`
}

/** 单文件对比路由(与宿主 changesDiffUrl 同形)。 */
export function changesDiffUrl(sessionId: string, seq: number, index: number): string {
  return `api/changes.diff?${new URLSearchParams({ sessionId, seq: String(seq), index: String(index) }).toString()}`
}

/** 逐段编码(保留盘符冒号),与宿主 sessionFileAddress 同款。 */
function encodeAddressPath(path: string): string {
  return path.split('/').map((seg) => encodeURIComponent(seg).replace(/%3A/gi, ':')).join('/')
}

/**
 * 本地版 fileAddressFor(review 正文「打开文件本身」用):
 * 工作区内相对/绝对路径 → 相对段,工作区外绝对路径保持绝对拼法,仍在 session 域内。
 */
export function sessionFileAddressLocal(sessionId: string, cwd: string | undefined, path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  const rel = isAbsoluteFsPath(normalized) && cwd ? relFromAbs(cwd, normalized) : undefined
  const inner = isAbsoluteFsPath(normalized) ? (rel !== undefined && rel !== '' ? rel : normalized) : normalized
  return `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${encodeAddressPath(inner)}`
}

/** 已改文件路径 → 工作区相对路径(转交弹窗预览页用);工作区外/越界返回 undefined。 */
export function changedFileRelLocal(cwd: string | undefined, path: string): string | undefined {
  const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  if (normalized === '' || normalized === '..' || normalized.startsWith('../')) return undefined
  if (isAbsoluteFsPath(normalized)) {
    if (!cwd) return undefined
    const rel = relFromAbs(cwd, normalized)
    return rel !== undefined && rel !== '' ? rel : undefined
  }
  return normalized
}

export interface ChangedFileLike {
  path: string; display: string; added: number; deleted: number; binary?: true; oversized?: true
}
export interface ChangesSummaryLike {
  turn: number; files: ChangedFileLike[]; total: number; added: number; deleted: number
}
export interface DiffHunkLike { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
export type ChangesDiffLike =
  | { kind: 'text'; path: string; display: string; before: boolean; after: boolean; hunks: DiffHunkLike[]; coarse: boolean }
  | { kind: 'binary' | 'oversized'; path: string; display: string }

function isRecordLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isChangesSummaryLike(value: unknown): value is ChangesSummaryLike {
  if (!isRecordLike(value)) return false
  const { turn, files, total, added, deleted } = value
  return Number.isSafeInteger(turn) && (turn as number) >= 1
    && Number.isSafeInteger(total) && Number.isSafeInteger(added) && Number.isSafeInteger(deleted)
    && Array.isArray(files) && files.every((f) => isRecordLike(f)
      && typeof f.path === 'string' && f.path.length > 0
      && typeof f.display === 'string' && f.display.length > 0
      && Number.isSafeInteger(f.added) && Number.isSafeInteger(f.deleted)
      && (f.binary === undefined || f.binary === true)
      && (f.oversized === undefined || f.oversized === true))
}

export function isChangesDiffLike(value: unknown): value is ChangesDiffLike {
  if (!isRecordLike(value)) return false
  const { kind, path, display } = value
  if (typeof path !== 'string' || path.length === 0 || typeof display !== 'string' || display.length === 0) return false
  if (kind === 'binary' || kind === 'oversized') return true
  if (kind !== 'text') return false
  const { before, after, hunks, coarse } = value
  return typeof before === 'boolean' && typeof after === 'boolean' && typeof coarse === 'boolean'
    && Array.isArray(hunks) && hunks.every((h) => isRecordLike(h)
      && [h.oldStart, h.oldLines, h.newStart, h.newLines].every((n) => Number.isSafeInteger(n) && (n as number) >= 0)
      && Array.isArray(h.lines) && h.lines.every((line) => typeof line === 'string' && /^[+ -]/.test(line)))
}

/** 一个 hunk 的统一视图行(与宿主 hunkRows 同款编号规则)。 */
export interface DiffRowLike { kind: 'add' | 'del' | 'context'; oldNo?: number; newNo?: number; text: string }
export function diffRows(hunk: DiffHunkLike): DiffRowLike[] {
  let oldNo = hunk.oldStart
  let newNo = hunk.newStart
  return hunk.lines.map((line) => {
    const text = line.slice(1)
    switch (line[0]) {
      case '+': return { kind: 'add', newNo: newNo++, text }
      case '-': return { kind: 'del', oldNo: oldNo++, text }
      default: return { kind: 'context', oldNo: oldNo++, newNo: newNo++, text }
    }
  })
}

/** 一个 hunk 的双列行:删除段与紧随的 additions 逐行配对。 */
export interface SplitDiffRowLike {
  left?: { no: number; text: string; kind: 'del' | 'context' }
  right?: { no: number; text: string; kind: 'add' | 'context' }
}
export function splitDiffRows(hunk: DiffHunkLike): SplitDiffRowLike[] {
  const rows: SplitDiffRowLike[] = []
  let dels: NonNullable<SplitDiffRowLike['left']>[] = []
  let adds: NonNullable<SplitDiffRowLike['right']>[] = []
  const flush = (): void => {
    for (let at = 0; at < Math.max(dels.length, adds.length); at += 1) {
      const left = dels[at]
      const right = adds[at]
      rows.push({ ...(left === undefined ? {} : { left }), ...(right === undefined ? {} : { right }) })
    }
    dels = []
    adds = []
  }
  for (const row of diffRows(hunk)) {
    if (row.kind === 'del') dels.push({ no: row.oldNo as number, text: row.text, kind: 'del' })
    else if (row.kind === 'add') adds.push({ no: row.newNo as number, text: row.text, kind: 'add' })
    else {
      flush()
      rows.push({ left: { no: row.oldNo as number, text: row.text, kind: 'context' }, right: { no: row.newNo as number, text: row.text, kind: 'context' } })
    }
  }
  flush()
  return rows
}
