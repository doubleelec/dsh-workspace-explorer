/**
 * dsh-file-pop — Host 半区(原生包)
 *
 * 通过 webServer 注册 /dsh-we/api/* 路由(list/peek/tree/config/branch/media/rename/copy/move/delete),供浏览器客户端调用。
 * - list : 列一个目录层级(懒加载)
 * - peek : 按行分页读取文本文件(offset/limit),whole 整读(预览 ≤512KB);
 *   「插入内容」复用 whole 分支,客户端另限 32KB 防刷屏
 * - tree : 递归生成目录树节点(限深/限条目),供目录拖拽与多选批量插入
 * - branch: 当前工作区的 Git 分支(读 .git/HEAD,无仓库回 branch:null)
 * - config: 运行期配置(噪声目录 / 最大条目 / 预览行数)
 * - media : GET 流式取媒体字节(图片/PDF/音/视,根目录约束 + 扩展名白名单,支持 Range)
 *
 * 安全边界:list/peek/tree 全部以「工作区根目录 + 相对路径」寻址,服务端校验 rel
 * 不含 ''/./.. 段,任何文件读写都被约束在工作区根目录内,杜绝任意路径读取。
 */
import { createReadStream } from 'node:fs'
import { cp, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import type { Context } from 'cordis'

/** 请求面(结构子集:URL/method/headers + 异步 body 迭代)。 */
export interface WsHttpRequest {
  url?: string
  method?: string
  headers: Record<string, string | string[] | undefined>
  [Symbol.asyncIterator](): AsyncIterator<string | Uint8Array>
}

/** 响应面(结构子集:status/header/body 写)。 */
export interface WsHttpResponse {
  statusCode: number
  headersSent?: boolean
  writeHead(status: number, headers?: Record<string, string>): void
  write(chunk: Uint8Array | string): boolean
  once(event: string, listener: () => void): void
  end(body?: string | Uint8Array): void
}

/** 一行目录条目。 */
export interface WsEntry {
  name: string
  type: 'directory' | 'file'
  path: string
  rel: string
  size: number | null
}

/** cordis Context 增强:webServer 路由注册面(镜像 @deepseek-ai/dsh-host-webserver 的 WebRoute)。 */
declare module 'cordis' {
  interface Context {
    webServer: {
      register(route: { kind: 'exact' | 'prefix'; path: string; handler: (req: WsHttpRequest, res: WsHttpResponse) => void | Promise<void> }): () => void
    }
  }
}

const DEFAULT_IGNORED = ['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'dist', 'build', '.next', '.nuxt', 'coverage', '.idea', 'target']
// 运行期配置:客户端 POST /dsh-we/api/config 可实时调整(噪声目录 / 最大条目 / 预览行数)
/** @internal 运行期配置(供单元测试调整),不构成公开 API。 */
export const cfg = {
  ignore: [...DEFAULT_IGNORED],
  max: 400,
  peekMaxLines: 60,
}

/**
 * 预览整读上限:whole=true 且 size ≤ WHOLE_MAX_BYTES 时一次返回全文,更大自动回落分页。
 * 取值说明:100KB 文档约装 5 万字,已覆盖绝大多数文档;512KB 留约 5 倍余量,
 * 本地回环传输毫秒级、渲染无卡顿。「插入内容」复用 whole 分支,但客户端另限
 * 32KB(防刷屏聊天框),与此上限互不干扰。老客户端只发 offset/limit,走分页
 * 路径,不受影响——协议兼容,无需版本号。
 */
const WHOLE_MAX_BYTES = 512 * 1024     // 预览/编辑整读上限(插入内容客户端另限 32KB)
const SMALL_FILE_MAX = 4 * 1024 * 1024     // 整读阈值:小于它直接 split 行,行数精确
const PAGE_SCAN_CHUNK = 256 * 1024         // 大文件分页扫描的块大小
const TREE_MAX_DEPTH = 10                  // 目录树最大递归深度(支持深层级搜索)
const TREE_MAX_ENTRIES = 5000              // 目录树默认条目预算(支持大量文件搜索)
const MAX_CACHED_LINES = 2_000_000         // 行偏移缓存上限(超过则退化为无缓存扫描)
const LINE_CACHE_MAX_FILES = 64            // 行偏移缓存最多保留的文件数

/** @internal 大文件行起始字节缓存(key=绝对路径),供单元测试断言,不构成公开 API。 */
export const lineIndexCache = new Map<string, { offsets: number[]; scannedBytes: number; size: number }>()

async function readJsonBody(req: WsHttpRequest): Promise<Record<string, unknown>> {
  let raw = ''
  for await (const chunk of req) raw += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf-8')
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed !== null && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function writeJson(res: WsHttpResponse, value: unknown, status = 200): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' })
  res.end(JSON.stringify(value))
}

/** 媒体类型表(与客户端 format.ts 的 MEDIA_TYPES 对齐):图片/PDF/音/视。 */
export const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  avif: 'image/avif',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
}

/** 媒体流分块大小:Range/全量都走 createReadStream,大文件不整份进内存。 */
const MEDIA_CHUNK_BYTES = 1024 * 1024

function streamMediaRange(res: WsHttpResponse, abs: string, range: { start: number; end: number }): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const stream = createReadStream(abs, { start: range.start, end: range.end, highWaterMark: MEDIA_CHUNK_BYTES })
    let settled = false
    const done = (err?: Error): void => {
      if (settled) return
      settled = true
      if (err) reject(err)
      else resolve()
    }
    stream.on('data', (chunk: string | Buffer) => {
      try {
        if (!res.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))) {
          stream.pause()
          res.once('drain', () => stream.resume())
        }
      } catch (e) {
        stream.destroy()
        done(e instanceof Error ? e : new Error(String(e)))
      }
    })
    stream.on('error', (err: Error) => done(err))
    stream.on('end', () => {
      try { res.end() } catch { /* client disconnected */ }
      done()
    })
  })
}

function writeMediaStream(res: WsHttpResponse, abs: string, contentType: string, size: number, range: { start: number; end: number } | null): Promise<void> {
  const start = range === null ? 0 : range.start
  const end = range === null ? size - 1 : range.end
  const len = Math.max(0, end - start + 1)
  const headers: Record<string, string> = {
    'content-type': contentType,
    'content-length': String(len),
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
    'content-disposition': 'inline',
  }
  let status = 200
  if (range !== null) {
    status = 206
    headers['content-range'] = `bytes ${start}-${end}/${size}`
  }
  res.writeHead(status, headers)
  if (len === 0) {
    res.end()
    return Promise.resolve()
  }
  return streamMediaRange(res, abs, { start, end })
}

/** 解析 `Range: bytes=start-end`（仅单段）,返回 [start,end] 或 null。
 *  边界:不支持多段;start>=size、suffix 为 0、size 为 0 一律 null(上层回 200 整文件)。 */
export function parseRange(rangeHeader: string | undefined, size: number): { start: number; end: number } | null {
  if (size <= 0) return null
  if (typeof rangeHeader !== 'string' || !rangeHeader.startsWith('bytes=')) return null
  const spec = rangeHeader.slice('bytes='.length).trim()
  if (spec.includes(',')) return null // 多段不支持
  const m = /^(\d*)-(\d*)$/.exec(spec)
  if (!m) return null
  const startStr = m[1] ?? ''
  const endStr = m[2] ?? ''
  let start: number
  let end: number
  if (startStr === '' && endStr === '') return null
  if (startStr === '') {
    // suffix range: 最后 N 字节
    const n = Number(endStr)
    if (!Number.isFinite(n) || n <= 0) return null
    start = Math.max(0, size - n)
    end = size - 1
  } else {
    start = Number(startStr)
    end = endStr === '' ? size - 1 : Number(endStr)
  }
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null
  if (start < 0 || end < 0 || start >= size || start > end) return null
  end = Math.min(end, size - 1)
  return { start, end }
}

/** @internal 把「工作区根目录 + 相对路径」解析为绝对路径,并校验 rel 不含危险段。 */
export function resolveRel(root: string, rel: string): { abs: string } | { error: string } {
  if (root === '') return { error: 'missing-root' }
  // Windows 分隔符:反斜杠段可绕过 '/' 切分,使 '..' 在 OS 层逃逸根目录,必须拒绝。
  // root 本身允许盘符/反斜杠形态(Windows 工作区根即如此);rel 经字符串拼接寻址,
  // 盘符形 rel(如 'C:/x')仍落在根内,不构成逃逸,无需误伤。
  if (rel !== '') {
    if (rel.includes('\\')) return { error: 'bad-rel' }
    const segs = rel.split('/')
    if (segs.some((s) => s === '' || s === '.' || s === '..')) return { error: 'bad-rel' }
  }
  return { abs: rel === '' ? root : root.replace(/\/+$/, '') + '/' + rel }
}

/** @internal 单个条目名校验:只接受同层文件名,拒绝分隔符/点段/NUL/控制字符。 */
function validateEntryName(value: unknown): { name: string } | { error: string } {
  if (typeof value !== 'string' || value === '' || value === '.' || value === '..') return { error: 'bad-name' }
  if (value.includes('/') || value.includes('\\') || value.includes('\0')) return { error: 'bad-name' }
  if (/[\u0000-\u001f]/.test(value)) return { error: 'bad-name' }
  return { name: value }
}

/** @internal rel 的父目录部分(根级条目回 '')。 */
function parentRel(rel: string): string {
  const i = rel.lastIndexOf('/')
  return i < 0 ? '' : rel.slice(0, i)
}

/** @internal 父目录 rel + 条目名 → 子条目 rel。 */
function childRel(parent: string, name: string): string {
  return parent === '' ? name : parent + '/' + name
}

/** @internal 目标已在自己内部时拒绝复制/移动目录,防止无限递归或自覆盖。 */
function isWithin(abs: string, parentAbs: string): boolean {
  const r = relative(parentAbs, abs)
  return r === '' || (r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r))
}

/** @internal 只把 ENOENT 当作“不存在”;EACCES/ENOTDIR/EIO 等真实错误向上抛给路由层如实返回(§8 fail-fast)。 */
function isMissing(err: unknown): boolean {
  return err !== null && typeof err === 'object' && (err as { code?: unknown }).code === 'ENOENT'
}

/** @internal 操作前统一校验:源必须存在且不是根;目标目录必须存在。失败时返回错误,不触碰文件系统。 */
async function resolveOperation(
  root: string, rel: string, destRel: string,
): Promise<{ error: string } | { srcAbs: string; destAbs: string; name: string }> {
  if (rel === '') return { error: 'missing-source' }
  const src = resolveRel(root, rel)
  if ('error' in src) return { error: src.error }
  const dest = resolveRel(root, destRel)
  if ('error' in dest) return { error: dest.error }
  const destInfo = await stat(dest.abs)
  if (!destInfo.isDirectory()) return { error: 'not-directory' }
  await stat(src.abs)
  return { srcAbs: src.abs, destAbs: dest.abs, name: rel.slice(rel.lastIndexOf('/') + 1) }
}

interface BatchResult {
  ok: boolean
  error?: string
  copied?: Array<{ from: string; to: string }>
  moved?: Array<{ from: string; to: string }>
}

/** @internal 批量复制/移动:先全量预检(冲突/自嵌套/重名)再动手,避免预检失败留下半成品。 */
async function applyBatch(root: string, value: unknown, destRel: string, mode: 'copy' | 'move'): Promise<BatchResult> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, error: 'missing-source' }
  const dest = resolveRel(root, destRel)
  if ('error' in dest) return { ok: false, error: dest.error }
  const destInfo = await stat(dest.abs)
  if (!destInfo.isDirectory()) return { ok: false, error: 'not-directory' }
  const seen = new Set<string>()
  const plan: Array<{ from: string; to: string; srcAbs: string; targetAbs: string }> = []
  for (const item of value) {
    if (typeof item !== 'string' || item === '') return { ok: false, error: 'missing-source' }
    let resolved: Awaited<ReturnType<typeof resolveOperation>>
    try {
      resolved = await resolveOperation(root, item, destRel)
    } catch (err) {
      if (isMissing(err)) return { ok: false, error: 'missing-source' }
      throw err
    }
    if ('error' in resolved) return { ok: false, error: resolved.error }
    // 不允许把目录放进自己内部(递归复制会无限增长;移动会把源连根端掉)。
    if (isWithin(resolved.destAbs, resolved.srcAbs)) return { ok: false, error: 'into-self' }
    const to = childRel(destRel, resolved.name)
    if (seen.has(to)) return { ok: false, error: 'duplicate-target' }
    seen.add(to)
    const targetAbs = join(resolved.destAbs, resolved.name)
    // move 到原位置是空操作;copy 到原位置就是重名冲突。
    if (mode === 'move' && targetAbs === resolved.srcAbs) continue
    let exists = true
    try {
      await stat(targetAbs)
    } catch (err) {
      if (isMissing(err)) exists = false
      else throw err
    }
    if (exists) return { ok: false, error: 'target-exists' }
    plan.push({ from: item, to, srcAbs: resolved.srcAbs, targetAbs })
  }
  for (const item of plan) {
    try {
      if (mode === 'copy') await cp(item.srcAbs, item.targetAbs, { recursive: true, force: false, errorOnExist: true })
      else await rename(item.srcAbs, item.targetAbs)
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }
  const pairs = plan.map(({ from, to }) => ({ from, to }))
  return mode === 'copy' ? { ok: true, copied: pairs } : { ok: true, moved: pairs }
}

/** @internal 批量删除:先全量预检(根/路径/存在性/重复),再逐个删除。 */
async function removeBatch(root: string, value: unknown): Promise<{ ok: boolean; error?: string; deleted?: string[] }> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, error: 'missing-source' }
  const seen = new Set<string>()
  const plan: Array<{ rel: string; abs: string }> = []
  for (const item of value) {
    if (typeof item !== 'string' || item === '') return { ok: false, error: 'missing-source' }
    if (seen.has(item)) continue
    seen.add(item)
    const resolved = resolveRel(root, item)
    if ('error' in resolved) return { ok: false, error: resolved.error }
    try {
      await stat(resolved.abs)
    } catch (err) {
      if (isMissing(err)) return { ok: false, error: 'missing-source' }
      throw err
    }
    plan.push({ rel: item, abs: resolved.abs })
  }
  for (const item of plan) {
    try {
      await rm(item.abs, { recursive: true, force: false })
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }
  return { ok: true, deleted: plan.map((item) => item.rel) }
}

/** @internal 列一个目录层级(目录优先、按名排序、噪声目录过滤、400 上限)。 */
export async function listDir(abs: string, baseRel: string): Promise<{ entries: WsEntry[]; truncated: boolean }> {
  const dirents = await readdir(abs, { withFileTypes: true })
  const out: WsEntry[] = []
  for (const d of dirents) {
    if (d.name === '.DS_Store') continue
    if (d.isDirectory() && cfg.ignore.includes(d.name)) continue
    const target = join(abs, d.name)
    let size: number | null = null
    if (d.isFile()) {
      try { size = (await stat(target)).size } catch { /* 忽略 stat 失败 */ }
    }
    out.push({ name: d.name, type: d.isDirectory() ? 'directory' : 'file', path: target, rel: baseRel === '' ? d.name : baseRel + '/' + d.name, size })
  }
  out.sort((a, b) => (a.type !== b.type ? (a.type === 'directory' ? -1 : 1) : a.name.localeCompare(b.name)))
  const truncated = out.length > cfg.max
  return { entries: truncated ? out.slice(0, cfg.max) : out, truncated }
}

/**
 * 按行读取 [offset, offset+limit) 一页内容。
 * 小文件(≤4MB)整读、行数精确;大文件块扫描定位行区间,行数未知(null)。
 * 注意:预览/编辑整读走 `whole` 分支(上限 WHOLE_MAX_BYTES),此处 SMALL_FILE_MAX
 * 只决定分页查询走"整读内存分支"还是"块扫描分支",与 whole 上限是两个独立阈值。
 */
/** @internal 按行读取一页内容。 */
export async function readLinesPage(abs: string, offset: number, limit: number): Promise<{ content: string; startLine: number; lineCount: number | null; hasMore: boolean }> {
  const info = await stat(abs)
  const size = info.size
  if (size <= SMALL_FILE_MAX) {
    const text = (await readFile(abs)).toString('utf-8')
    const lines = text.split('\n')
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    const page = lines.slice(offset, offset + limit)
    return { content: page.join('\n'), startLine: offset, lineCount: lines.length, hasMore: offset + page.length < lines.length }
  }
  return pageScanLarge(abs, size, offset, limit)
}

/** @internal 大文件分页:增量缓存每行起始字节,翻页复用已扫描结果,避免每页从头重扫 O(n)。 */
export async function pageScanLarge(abs: string, size: number, offset: number, limit: number): Promise<{ content: string; startLine: number; lineCount: number | null; hasMore: boolean }> {
  const target = offset + limit
  const fh = await open(abs, 'r')
  try {
    // 目标行号超过缓存上限:退化为无缓存完整扫描(仍正确,但每页 O(n))
    if (target > MAX_CACHED_LINES) {
      let pos = 0
      let newlines = 0
      let startByte = offset === 0 ? 0 : -1
      let endByte = -1
      while (pos < size && endByte === -1) {
        const want = Math.min(PAGE_SCAN_CHUNK, size - pos)
        const chunk = Buffer.allocUnsafe(want)
        await fh.read(chunk, 0, want, pos)
        let idx = chunk.indexOf(0x0a)
        while (idx !== -1) {
          newlines++
          if (newlines === offset) startByte = pos + idx + 1
          if (newlines === target) { endByte = pos + idx + 1; break }
          idx = chunk.indexOf(0x0a, idx + 1)
        }
        pos += want
      }
      if (startByte === -1) startByte = size
      if (endByte === -1) endByte = size
      const len = endByte - startByte
      const buf = len > 0 ? Buffer.allocUnsafe(len) : Buffer.alloc(0)
      if (len > 0) await fh.read(buf, 0, len, startByte)
      return { content: buf.toString('utf-8').replace(/\n$/, ''), startLine: offset, lineCount: null, hasMore: endByte < size }
    }
    let cached = lineIndexCache.get(abs)
    if (!cached || cached.size !== size) {
      if (lineIndexCache.size >= LINE_CACHE_MAX_FILES) lineIndexCache.clear()
      cached = { offsets: [0], scannedBytes: 0, size }
      lineIndexCache.set(abs, cached)
    }
    while (cached.offsets.length <= target && cached.scannedBytes < size) {
      const pos = cached.scannedBytes
      const want = Math.min(PAGE_SCAN_CHUNK, size - pos)
      const chunk = Buffer.allocUnsafe(want)
      await fh.read(chunk, 0, want, pos)
      let idx = chunk.indexOf(0x0a)
      while (idx !== -1) {
        cached.offsets.push(pos + idx + 1)
        idx = chunk.indexOf(0x0a, idx + 1)
      }
      cached.scannedBytes = pos + want
    }
    const startByte = offset < cached.offsets.length ? cached.offsets[offset] : size
    const endByte = target < cached.offsets.length ? cached.offsets[target] : size
    const len = endByte - startByte
    const buf = len > 0 ? Buffer.allocUnsafe(len) : Buffer.alloc(0)
    if (len > 0) await fh.read(buf, 0, len, startByte)
    const fullyScanned = cached.scannedBytes >= size
    const lastOffset = cached.offsets[cached.offsets.length - 1]
    const lineCount = fullyScanned ? cached.offsets.length - (lastOffset === size ? 1 : 0) : null
    return { content: buf.toString('utf-8').replace(/\n$/, ''), startLine: offset, lineCount, hasMore: endByte < size }
  } finally {
    await fh.close()
  }
}

/** @internal 嗅探是否二进制(NUL 字节),只读前 8KB。 */
export async function sniffBinary(abs: string, size: number): Promise<boolean> {
  const probe = Buffer.alloc(Math.min(8192, size))
  if (probe.length === 0) return false
  const fh = await open(abs, 'r')
  try { await fh.read(probe, 0, probe.length, 0) } finally { await fh.close() }
  return probe.includes(0)
}

/**
 * @internal 读工作区当前 Git 分支:自 root 向上找 .git(目录本身或文件 gitdir 指针),
 * 读 HEAD 的 ref;detached 返回短 SHA。无仓库返回 branch:null。
 * 纯文件读,不起 git 子进程(沙箱内 git/ssh 起不来,且分支名不值得子进程开销)。
 * 找到 .git 即停:HEAD 读取失败回 branch:null,不再上溯父目录(防误报上级仓库分支)。
 */
export async function readGitBranch(root: string): Promise<{ branch: string | null; detachedSha?: string }> {
  if (root === '') return { branch: null }
  let dir = root.replace(/\/+$/, '')
  for (let depth = 0; depth < 12 && dir !== ''; depth++) {
    const dot = join(dir, '.git')
    let st
    try { st = await stat(dot) } catch { st = null }
    if (st !== null) {
      // .git 存在即仓库根,任何读取失败都不再上溯(防误报上级仓库分支)。
      try {
        let gitDir = dot
        if (!st.isDirectory()) {
          const ptr = (await readFile(dot, 'utf-8')).trim()
          const m = /^gitdir:\s*(.+)$/.exec(ptr)
          if (!m) return { branch: null }
          gitDir = m[1].startsWith('/') || /^[A-Za-z]:[/\\]/.test(m[1]) ? m[1] : join(dir, m[1])
        }
        const head = (await readFile(join(gitDir, 'HEAD'), 'utf-8')).trim()
        const ref = /^ref:\s*refs\/heads\/(.+)$/.exec(head)
        if (ref) return { branch: ref[1] }
        if (/^[0-9a-f]{7,40}$/i.test(head)) return { branch: null, detachedSha: head.slice(0, 7) }
        return { branch: null }
      } catch {
        return { branch: null }
      }
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return { branch: null }
}

/** @internal 递归收集目录树节点(树根相对 rel 从 '' 开始;受深度/条目预算限制)。 */
export async function buildTreeNodes(
  abs: string, rel: string, depth: number, budget: { remaining: number },
  out: Array<{ name: string; type: 'directory' | 'file'; rel: string }>,
): Promise<void> {
  if (depth < 0 || budget.remaining <= 0) return
  const { entries } = await listDir(abs, rel)
  for (const e of entries) {
    if (budget.remaining <= 0) break
    out.push({ name: e.name, type: e.type, rel: e.rel })
    budget.remaining--
    if (e.type === 'directory') await buildTreeNodes(e.path, e.rel, depth - 1, budget, out)
  }
}

export default {
  inject: ['webServer'],
  apply(ctx: Context) {
    const routes: Array<{ kind: 'exact' | 'prefix'; path: string; handler: (req: WsHttpRequest, res: WsHttpResponse) => void | Promise<void> }> = [
      {
        kind: 'exact',
        path: '/dsh-we/api/config',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          if (Array.isArray(body.ignore)) cfg.ignore = body.ignore.map((s) => String(s)).filter((s) => s !== '')
          if (typeof body.max === 'number' && body.max >= 1 && body.max <= 2000) cfg.max = Math.floor(body.max)
          if (typeof body.peekMaxLines === 'number' && body.peekMaxLines >= 10 && body.peekMaxLines <= 500) cfg.peekMaxLines = Math.floor(body.peekMaxLines)
          return writeJson(res, { ok: true, ignore: cfg.ignore, max: cfg.max, peekMaxLines: cfg.peekMaxLines })
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/list',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const rel = String(body.rel ?? '')
          const resolved = resolveRel(String(body.root ?? body.path ?? ''), rel)
          if ('error' in resolved) return writeJson(res, { ok: false, error: resolved.error })
          const abs = resolved.abs
          try {
            const { entries, truncated } = await listDir(abs, rel)
            return writeJson(res, { ok: true, path: abs, rel, entries, truncated })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/peek',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const resolved = resolveRel(String(body.root ?? ''), String(body.rel ?? ''))
          if ('error' in resolved) return writeJson(res, { ok: false, error: resolved.error })
          const path = resolved.abs
          try {
            const info = await stat(path)
            const size = info.size
            const binary = await sniffBinary(path, size)
            if (binary) return writeJson(res, { ok: true, binary: true, size, lineCount: null, startLine: 0, content: '', hasMore: false })
            // whole:预览/编辑整读(≤WHOLE_MAX_BYTES 一次返回全文,更大自动回落分页)
            if (body.whole === true && size <= WHOLE_MAX_BYTES) {
              const lines = (await readFile(path)).toString('utf-8').split('\n')
              if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
              return writeJson(res, { ok: true, binary: false, size, lineCount: lines.length, startLine: 0, content: lines.join('\n'), hasMore: false })
            }
            const offset = Math.max(0, Math.floor(Number(body.offset) || 0))
            const limit = Math.min(2000, Math.max(1, Math.floor(Number(body.limit) || cfg.peekMaxLines)))
            const page = await readLinesPage(path, offset, limit)
            return writeJson(res, { ok: true, binary: false, size, ...page })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/tree',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const resolved = resolveRel(String(body.root ?? ''), String(body.rel ?? ''))
          if ('error' in resolved) return writeJson(res, { ok: false, error: resolved.error })
          const path = resolved.abs
          const depth = Math.min(TREE_MAX_DEPTH, Math.max(1, Math.floor(Number(body.depth) || 3)))
          const maxEntries = Math.min(TREE_MAX_ENTRIES, Math.max(1, Math.floor(Number(body.maxEntries) || 200)))
          try {
            const name = basename(path.replace(/\/+$/, '')) || basename(path)
            const entries: Array<{ name: string; type: 'directory' | 'file'; rel: string }> = []
            const budget = { remaining: maxEntries }
            await buildTreeNodes(path, '', depth, budget, entries)
            return writeJson(res, { ok: true, name, entries, entryCount: entries.length, truncated: budget.remaining <= 0 })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/media',
        handler: async (req, res) => {
          const q = new URL(req.url ?? '', 'http://localhost').searchParams
          const root = q.get('root') ?? ''
          const rel = q.get('rel') ?? ''
          const resolved = resolveRel(root, rel)
          if ('error' in resolved) return writeJson(res, { ok: false, error: resolved.error }, 403)
          const dot = rel.lastIndexOf('.')
          const contentType = dot >= 0 ? MEDIA_TYPES[rel.slice(dot + 1).toLowerCase()] : undefined
          if (contentType === undefined) return writeJson(res, { ok: false, error: 'not-media' }, 415)
          try {
            const info = await stat(resolved.abs)
            if (!info.isFile()) return writeJson(res, { ok: false, error: 'not-file' }, 404)
            const size = info.size
            const rawRange = req.headers['range'] ?? req.headers['Range']
            const range = parseRange(typeof rawRange === 'string' ? rawRange : undefined, size)
            return await writeMediaStream(res, resolved.abs, contentType, size, range)
          } catch (err) {
            if (res.headersSent) return
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) }, 404)
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/write',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const resolved = resolveRel(String(body.root ?? ''), String(body.rel ?? ''))
          if ('error' in resolved) return writeJson(res, { ok: false, error: resolved.error })
          const abs = resolved.abs
          const content = typeof body.content === 'string' ? body.content : null
          if (content === null) return writeJson(res, { ok: false, error: 'missing-content' })
          try {
            // change detection:对比当前文件大小与客户端传来的 expectedSize
            if (typeof body.expectedSize === 'number') {
              try {
                const info = await stat(abs)
                if (info.size !== body.expectedSize) {
                  return writeJson(res, { ok: false, error: 'file-changed', currentSize: info.size })
                }
              } catch { /* 文件不存在则允许写入(新建) */ }
            }
            await writeFile(abs, content, 'utf-8')
            const info = await stat(abs)
            return writeJson(res, { ok: true, size: info.size })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/branch',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const root = String(body.root ?? '')
          try {
            const info = await readGitBranch(root)
            return writeJson(res, { ok: true, branch: info.branch, detachedSha: info.detachedSha ?? null })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/rename',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          const root = String(body.root ?? '')
          const rel = String(body.rel ?? '')
          const name = validateEntryName(body.newName)
          if ('error' in name) return writeJson(res, { ok: false, error: name.error })
          const src = resolveRel(root, rel)
          if ('error' in src) return writeJson(res, { ok: false, error: src.error })
          if (rel === '') return writeJson(res, { ok: false, error: 'missing-source' })
          const newRel = childRel(parentRel(rel), name.name)
          const target = resolveRel(root, newRel)
          if ('error' in target) return writeJson(res, { ok: false, error: target.error })
          try {
            try {
              await stat(src.abs)
            } catch (err) {
              if (!isMissing(err)) throw err
              return writeJson(res, { ok: false, error: 'missing-source' })
            }
            if (newRel !== rel) {
              try {
                await stat(target.abs)
                return writeJson(res, { ok: false, error: 'target-exists' })
              } catch (err) {
                if (!isMissing(err)) throw err
              }
            }
            await rename(src.abs, target.abs)
            return writeJson(res, { ok: true, rel: newRel, name: name.name })
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/copy',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          try {
            return writeJson(res, await applyBatch(String(body.root ?? ''), body.sources, String(body.destRel ?? ''), 'copy'))
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/move',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          try {
            return writeJson(res, await applyBatch(String(body.root ?? ''), body.sources, String(body.destRel ?? ''), 'move'))
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
      {
        kind: 'exact',
        path: '/dsh-we/api/delete',
        handler: async (req, res) => {
          const body = await readJsonBody(req)
          try {
            return writeJson(res, await removeBatch(String(body.root ?? ''), body.sources))
          } catch (err) {
            return writeJson(res, { ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        },
      },
    ]
    // 真实 webServer.register 只接受单个 route(数组会被静默塞进前缀表导致路由失效);
    // 必须用 ctx.effect 持有 disposer 并在中途失败时回滚已注册的:重载/重组时
    // 先删旧路由,否则第二次 apply() 注册第一条 /dsh-we/api/config 即与残留
    // 路由撞 duplicate exact route 致插件启用失败。
    ctx.effect(() => {
      const disposers: Array<() => void> = []
      try {
        for (const route of routes) disposers.push(ctx.webServer.register(route))
      } catch (error) {
        for (const dispose of disposers) dispose()
        throw error
      }
      return () => { for (const dispose of disposers) dispose() }
    })
  },
}
