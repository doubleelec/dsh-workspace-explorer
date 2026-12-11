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

/** 1-based 行号 → 0-based 页号(与 peek 分页 pageSize 对齐)。 */
export function pageForLine(line: number, pageSize: number): number {
  if (!Number.isFinite(line) || line <= 1) return 0
  const size = pageSize > 0 ? Math.floor(pageSize) : 200
  return Math.floor((Math.floor(line) - 1) / size)
}