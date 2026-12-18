import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import plugin, { buildTreeNodes, cfg, lineIndexCache, listDir, parseRange, readGitBranch, readLinesPage, resolveRel, sniffBinary } from '../src/index'

let dir: string

const originalMax = cfg.max
const originalIgnore = cfg.ignore.slice()

/**
 * 诚实假 ctx:register 返回真 disposer(从 routes 摘除),effect 收集 cleanup 供触发。
 * 不再用 `effect: (fn) => fn()` + `register: (r) => routes.push(r)` 的假路径——
 * 那会丢弃 cleanup 且 register 返数字,掩盖真实注册/释放逻辑(§8 不掩盖失败)。
 */
function fakeWebCtx(routes: any[]) {
  return {
    webServer: {
      register(route: any) {
        routes.push(route)
        return () => {
          const i = routes.indexOf(route)
          if (i >= 0) routes.splice(i, 1)
        }
      },
    },
    effect(fn: any) { return fn() },
  }
}

async function callFileRoute(path: string, body: Record<string, unknown>): Promise<Record<string, any>> {
  const routes: any[] = []
  ;(plugin as any).apply(fakeWebCtx(routes))
  const route = routes.find((r) => r.path === `/dsh-we/api/${path}`)
  expect(route, `missing route /dsh-we/api/${path}`).toBeTruthy()
  const raw = JSON.stringify(body)
  const req: any = {
    url: `/dsh-we/api/${path}`, method: 'POST', headers: {},
    async *[Symbol.asyncIterator]() { yield raw },
  }
  let out = ''
  const res: any = { statusCode: 200, writeHead(s: number) { this.statusCode = s }, end(b: any) { out = String(b) } }
  await route.handler(req, res)
  return JSON.parse(out)
}

async function opsFixture() {
  await mkdir(join(dir, 'src'))
  await mkdir(join(dir, 'src', 'nested'))
  await mkdir(join(dir, 'dest'))
  await writeFile(join(dir, 'src', 'a.txt'), 'a')
  await writeFile(join(dir, 'src', 'nested', 'b.txt'), 'b')
}

beforeEach(async () => {
  cfg.max = originalMax
  cfg.ignore = originalIgnore.slice()
  lineIndexCache.clear()
  dir = await mkdtemp(join(tmpdir(), 'dshwe-test-'))
})

afterEach(async () => {
  cfg.max = originalMax
  cfg.ignore = originalIgnore.slice()
  lineIndexCache.clear()
  await rm(dir, { recursive: true, force: true })
})

describe('readGitBranch', () => {
  it('returns branch null without a repo', async () => {
    await expect(readGitBranch(dir)).resolves.toEqual({ branch: null })
    await expect(readGitBranch('')).resolves.toEqual({ branch: null })
  })

  it('reads the current branch from .git/HEAD', async () => {
    await mkdir(join(dir, '.git'))
    await writeFile(join(dir, '.git', 'HEAD'), 'ref: refs/heads/feature/x\n')
    await expect(readGitBranch(dir)).resolves.toEqual({ branch: 'feature/x' })
  })

  it('walks up from a subdirectory to the repo root', async () => {
    await mkdir(join(dir, '.git'))
    await writeFile(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n')
    await mkdir(join(dir, 'sub', 'deep'), { recursive: true })
    await expect(readGitBranch(join(dir, 'sub', 'deep'))).resolves.toEqual({ branch: 'main' })
  })

  it('follows a .git file pointer (worktree/submodule)', async () => {
    const realGit = join(dir, 'real-gitdir')
    await mkdir(realGit)
    await writeFile(join(realGit, 'HEAD'), 'ref: refs/heads/wt-branch\n')
    await writeFile(join(dir, '.git'), `gitdir: ${realGit}\n`)
    await expect(readGitBranch(dir)).resolves.toEqual({ branch: 'wt-branch' })
  })

  it('reports detached HEAD as a short sha', async () => {
    await mkdir(join(dir, '.git'))
    await writeFile(join(dir, '.git', 'HEAD'), '0123456789abcdef0123456789abcdef01234567\n')
    await expect(readGitBranch(dir)).resolves.toEqual({ branch: null, detachedSha: '0123456' })
  })

  it('stops at the first .git instead of reporting a parent repo', async () => {
    await mkdir(join(dir, '.git'))
    await writeFile(join(dir, '.git', 'HEAD'), 'ref: refs/heads/outer\n')
    await mkdir(join(dir, 'repo'))
    await mkdir(join(dir, 'repo', '.git'))
    await expect(readGitBranch(join(dir, 'repo'))).resolves.toEqual({ branch: null })
  })
})

describe('resolveRel', () => {
  it('rejects a missing root', () => {
    expect(resolveRel('', 'a')).toEqual({ error: 'missing-root' })
  })

  it('rejects dangerous relative path segments', () => {
    expect(resolveRel('/ws', '../x')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('/ws', 'a/../b')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('/ws', 'a//b')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('/ws', 'a/./b')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('/ws', './a')).toEqual({ error: 'bad-rel' })
  })

  it('rejects Windows backslash separators', () => {
    expect(resolveRel('/ws', '..\\x')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('/ws', 'a\\..\\b')).toEqual({ error: 'bad-rel' })
    expect(resolveRel('C:\\ws', '..\\x')).toEqual({ error: 'bad-rel' })
  })

  it('accepts a Windows-style root with a safe rel', () => {
    expect(resolveRel('C:\\ws', 'a/b.ts')).toEqual({ abs: 'C:\\ws/a/b.ts' })
  })

  it('resolves a normal relative path inside the root', () => {
    expect(resolveRel('/ws', 'a/b.ts')).toEqual({ abs: '/ws/a/b.ts' })
  })

  it('normalizes a trailing slash on the root', () => {
    expect(resolveRel('/ws/', 'a')).toEqual({ abs: '/ws/a' })
  })

  it('returns the root unchanged for an empty rel', () => {
    expect(resolveRel('/ws', '')).toEqual({ abs: '/ws' })
  })
})

describe('listDir', () => {
  async function fixture() {
    await mkdir(join(dir, 'zdir'))
    await mkdir(join(dir, 'adir'))
    await mkdir(join(dir, 'node_modules'))
    await mkdir(join(dir, '.git'))
    await writeFile(join(dir, 'b.txt'), 'b')
    await writeFile(join(dir, 'a.txt'), 'a')
    await writeFile(join(dir, '.DS_Store'), 'x')
  }

  it('lists entries with directories first, then by name', async () => {
    await fixture()
    const { entries } = await listDir(dir, '')
    expect(entries.map((e) => e.name)).toEqual(['adir', 'zdir', 'a.txt', 'b.txt'])
  })

  it('skips .DS_Store and noise directories', async () => {
    await fixture()
    const { entries } = await listDir(dir, '')
    const names = entries.map((e) => e.name)
    expect(names).not.toContain('.DS_Store')
    expect(names).not.toContain('node_modules')
    expect(names).not.toContain('.git')
  })

  it('fills sizes for files and null for directories', async () => {
    await fixture()
    const { entries } = await listDir(dir, '')
    const byName = new Map(entries.map((e) => [e.name, e]))
    expect(byName.get('a.txt')?.size).toBe(1)
    expect(byName.get('adir')?.size).toBe(null)
    expect(byName.get('adir')?.type).toBe('directory')
  })

  it('computes nested rel paths from baseRel', async () => {
    await fixture()
    const { entries } = await listDir(dir, 'sub')
    const byName = new Map(entries.map((e) => [e.name, e]))
    expect(byName.get('a.txt')?.rel).toBe('sub/a.txt')
  })

  it('truncates at cfg.max and reports it', async () => {
    await fixture()
    cfg.max = 3
    const { entries, truncated } = await listDir(dir, '')
    expect(truncated).toBe(true)
    expect(entries.length).toBe(3)
    cfg.max = originalMax
    const full = await listDir(dir, '')
    expect(full.truncated).toBe(false)
    expect(full.entries.length).toBe(4)
  })
})

describe('readLinesPage (small file)', () => {
  let file: string
  beforeEach(async () => {
    file = join(dir, 'small.txt')
    await writeFile(file, ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7'].join('\n'))
  })

  it('returns the first page', async () => {
    const page = await readLinesPage(file, 0, 3)
    expect(page.content).toBe('l0\nl1\nl2')
    expect(page.startLine).toBe(0)
    expect(page.lineCount).toBe(8)
    expect(page.hasMore).toBe(true)
  })

  it('returns an interior page', async () => {
    const page = await readLinesPage(file, 3, 2)
    expect(page.content).toBe('l3\nl4')
    expect(page.hasMore).toBe(true)
  })

  it('returns the final partial page', async () => {
    const page = await readLinesPage(file, 6, 10)
    expect(page.content).toBe('l6\nl7')
    expect(page.hasMore).toBe(false)
  })

  it('returns empty content past the end', async () => {
    const page = await readLinesPage(file, 100, 5)
    expect(page.content).toBe('')
    expect(page.hasMore).toBe(false)
  })

  it('drops a trailing empty line', async () => {
    const withTrail = join(dir, 'trail.txt')
    await writeFile(withTrail, 'a\nb\n')
    const page = await readLinesPage(withTrail, 0, 10)
    expect(page.lineCount).toBe(2)
    expect(page.content).toBe('a\nb')
  })
})

describe('peek whole 上限(预览整读 ≤512KB,超限回落分页)', () => {
  async function callPeek(body: Record<string, unknown>): Promise<Record<string, any>> {
    return callFileRoute('peek', body)
  }

  it('100KB 文件 whole:true 返回全文(hasMore=false)', async () => {
    const line = 'lorem ipsum dolor sit amet\n'
    const text = line.repeat(Math.ceil((100 * 1024) / line.length)).replace(/\n$/, '')
    await writeFile(join(dir, 'mid.md'), text)
    const json = await callPeek({ root: dir, rel: 'mid.md', whole: true })
    expect(json.ok).toBe(true)
    expect(json.hasMore).toBe(false)
    expect(json.content).toBe(text)
  })

  it('超限(>512KB) whole:true 自动回落分页(兼容老客户端分页路径)', async () => {
    const line = 'abcdefghij0123456789\n'
    const text = line.repeat(Math.ceil((600 * 1024) / line.length))
    await writeFile(join(dir, 'over.md'), text)
    const json = await callPeek({ root: dir, rel: 'over.md', whole: true })
    expect(json.ok).toBe(true)
    expect(json.hasMore).toBe(true)
    expect(json.content.length).toBeLessThan(text.length)
  })
})

describe('readLinesPage / pageScanLarge (large file >4MB)', () => {
  const N = 100_000
  let file: string
  let lines: string[]
  let big: string

  beforeEach(async () => {
    file = join(dir, 'big.txt')
    lines = Array.from({ length: N }, (_, i) => `line-${String(i).padStart(6, '0')}-${'x'.repeat(40)}`)
    big = lines.join('\n')
    await writeFile(file, big)
  })

  it('takes the large-file scan path', async () => {
    const info = await import('node:fs/promises')
    expect((await info.stat(file)).size).toBeGreaterThan(4 * 1024 * 1024)
  })

  it('returns the first page with unknown line count', async () => {
    const page = await readLinesPage(file, 0, 3)
    expect(page.content).toBe(lines.slice(0, 3).join('\n'))
    expect(page.lineCount).toBe(null)
    expect(page.hasMore).toBe(true)
  })

  it('returns an interior page correctly', async () => {
    const page = await readLinesPage(file, 50_000, 5)
    expect(page.content).toBe(lines.slice(50_000, 50_005).join('\n'))
  })

  it('scans to EOF, computes lineCount and clears hasMore', async () => {
    const page = await readLinesPage(file, N - 3, 10)
    expect(page.content).toBe(lines.slice(N - 3).join('\n'))
    expect(page.lineCount).toBe(N)
    expect(page.hasMore).toBe(false)
  })

  it('reuses the incremental line index cache', async () => {
    await readLinesPage(file, 0, 3)
    const cached = lineIndexCache.get(file)!
    expect(cached.offsets.length).toBeGreaterThan(1)
    expect(cached.scannedBytes).toBeLessThan(big.length)
    const beforeBytes = cached.scannedBytes
    const beforeOffsets = cached.offsets.length
    await readLinesPage(file, 50_000, 5)
    const reused = lineIndexCache.get(file)!
    expect(reused).toBe(cached)
    expect(reused.scannedBytes).toBeGreaterThan(beforeBytes)
    expect(reused.offsets.length).toBeGreaterThan(beforeOffsets)
  })

  it('returns empty content for an offset beyond EOF', async () => {
    const page = await readLinesPage(file, N + 100, 5)
    expect(page.content).toBe('')
    expect(page.hasMore).toBe(false)
  })
})

describe('sniffBinary', () => {
  it('returns false for plain text', async () => {
    const file = join(dir, 'text.txt')
    await writeFile(file, 'hello world')
    expect(await sniffBinary(file, 11)).toBe(false)
  })

  it('returns false for an empty file', async () => {
    const file = join(dir, 'empty.bin')
    await writeFile(file, '')
    expect(await sniffBinary(file, 0)).toBe(false)
  })

  it('detects a NUL byte in the probe window', async () => {
    const file = join(dir, 'nul.bin')
    await writeFile(file, Buffer.concat([Buffer.from('abc'), Buffer.from([0]), Buffer.from('def')]))
    expect(await sniffBinary(file, 7)).toBe(true)
  })

  it('ignores NUL bytes beyond the first 8KB probe window', async () => {
    const file = join(dir, 'late-nul.bin')
    const head = Buffer.alloc(8192, 0x61)
    const tail = Buffer.from([0])
    await writeFile(file, Buffer.concat([head, tail]))
    expect(await sniffBinary(file, head.length + tail.length)).toBe(false)
  })
})

describe('buildTreeNodes', () => {
  beforeEach(async () => {
    await mkdir(join(dir, 'dir1'))
    await mkdir(join(dir, 'dir1/sub'))
    await mkdir(join(dir, 'dir2'))
    await writeFile(join(dir, 'a.txt'), 'a')
    await writeFile(join(dir, 'dir1/b.txt'), 'b')
    await writeFile(join(dir, 'dir1/sub/c.txt'), 'c')
    await writeFile(join(dir, 'dir2/d.txt'), 'd')
  })

  it('collects root entries and one level of children at depth 1', async () => {
    const out: Array<{ name: string; type: 'directory' | 'file'; rel: string }> = []
    const budget = { remaining: 100 }
    await buildTreeNodes(dir, '', 1, budget, out)
    const rels = out.map((e) => e.rel)
    expect(rels).toEqual(expect.arrayContaining(['a.txt', 'dir1', 'dir2']))
    expect(rels).toContain('dir1/b.txt')
    expect(rels).toContain('dir1/sub')
    expect(rels).toContain('dir2/d.txt')
    expect(rels).not.toContain('dir1/sub/c.txt')
  })

  it('respects the entry budget', async () => {
    const out: Array<{ name: string; type: 'directory' | 'file'; rel: string }> = []
    const budget = { remaining: 4 }
    await buildTreeNodes(dir, '', 3, budget, out)
    expect(out.length).toBe(4)
    expect(budget.remaining).toBe(0)
  })

  it('returns immediately when the budget is exhausted', async () => {
    const out: Array<{ name: string; type: 'directory' | 'file'; rel: string }> = []
    const budget = { remaining: 0 }
    await buildTreeNodes(dir, '', 3, budget, out)
    expect(out.length).toBe(0)
  })

  it('excludes noise directories', async () => {
    await mkdir(join(dir, 'node_modules'))
    await writeFile(join(dir, 'node_modules/x.js'), 'x')
    const out: Array<{ name: string; type: 'directory' | 'file'; rel: string }> = []
    const budget = { remaining: 100 }
    await buildTreeNodes(dir, '', 2, budget, out)
    expect(out.map((e) => e.rel)).not.toContain('node_modules')
  })
})

describe('api/media (streamed media + Range)', () => {
  async function callMedia(rel: string, headers: Record<string, string> = {}): Promise<{
    status: number
    headers: Record<string, string>
    body: Buffer
  }> {
    const routes: any[] = []
    ;(plugin as any).apply(fakeWebCtx(routes))
    const media = routes.find((r) => r.path === '/dsh-we/api/media')!.handler
    const chunks: Buffer[] = []
    const resHeaders: Record<string, string> = {}
    const res: any = {
      statusCode: 200,
      headersSent: false,
      writeHead(s: number, h?: Record<string, string>) {
        this.statusCode = s
        this.headersSent = true
        Object.assign(resHeaders, h ?? {})
      },
      write(b: Buffer) { chunks.push(Buffer.from(b)); return true },
      once() { /* drain never needed in tests */ },
      end(b?: Buffer | string) {
        if (b !== undefined) chunks.push(Buffer.isBuffer(b) ? b : Buffer.from(String(b)))
      },
    }
    const qs = new URLSearchParams({ root: dir, rel }).toString()
    const req: any = { url: `/dsh-we/api/media?${qs}`, method: 'GET', headers, async *[Symbol.asyncIterator]() {} }
    await media(req, res)
    return { status: res.statusCode, headers: resHeaders, body: Buffer.concat(chunks) }
  }

  it('serves a whole media file with 200 and accept-ranges', async () => {
    await writeFile(join(dir, 'clip.mp4'), Buffer.from('0123456789abcdef'))
    const r = await callMedia('clip.mp4')
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toBe('video/mp4')
    expect(r.headers['accept-ranges']).toBe('bytes')
    expect(r.headers['content-length']).toBe('16')
    expect(r.body.toString()).toBe('0123456789abcdef')
  })

  it('answers a Range request with 206 and the requested slice', async () => {
    await writeFile(join(dir, 'clip.mp4'), Buffer.from('0123456789abcdef'))
    const r = await callMedia('clip.mp4', { Range: 'bytes=4-9' })
    expect(r.status).toBe(206)
    expect(r.headers['content-range']).toBe('bytes 4-9/16')
    expect(r.body.toString()).toBe('456789')
  })

  it('rejects non-media extensions and escaping rels', async () => {
    await writeFile(join(dir, 'note.txt'), 'hello')
    expect((await callMedia('note.txt')).status).toBe(415)
    expect((await callMedia('../outside.mp4')).status).toBe(403)
  })

  it('streams a file above the old 64MB cap without buffering (no 413)', async () => {
    const { truncate } = await import('node:fs/promises')
    const p = join(dir, 'big.mp4')
    await writeFile(p, Buffer.from('ftyp'))
    await truncate(p, 65 * 1024 * 1024)
    const whole = await callMedia('big.mp4', { Range: 'bytes=0-3' })
    expect(whole.status).toBe(206)
    expect(whole.headers['content-range']).toBe(`bytes 0-3/${65 * 1024 * 1024}`)
    expect(whole.body.toString()).toBe('ftyp')
  })
})

describe('parseRange', () => {
  it('parses bounded, open-ended, and suffix ranges', () => {
    expect(parseRange('bytes=4-9', 16)).toEqual({ start: 4, end: 9 })
    expect(parseRange('bytes=4-', 16)).toEqual({ start: 4, end: 15 })
    expect(parseRange('bytes=-6', 16)).toEqual({ start: 10, end: 15 })
  })

  it('clamps end to the last byte', () => {
    expect(parseRange('bytes=10-999', 16)).toEqual({ start: 10, end: 15 })
  })

  it('returns null for out-of-range, empty, and malformed headers', () => {
    expect(parseRange('bytes=16-', 16)).toBe(null)
    expect(parseRange('bytes=99-', 16)).toBe(null)
    expect(parseRange('bytes=-0', 16)).toBe(null)
    expect(parseRange('bytes=0-1', 0)).toBe(null)
    expect(parseRange('bytes=0-1,4-5', 16)).toBe(null)
    expect(parseRange(undefined, 16)).toBe(null)
    expect(parseRange('items=0-1', 16)).toBe(null)
  })
})

describe('路由注册生命周期(重载不残留 → 不撞 duplicate exact route)', () => {
  function fakeCtx() {
    const paths = new Set<string>()
    const cleanups: Array<() => void> = []
    const ctx: any = {
      webServer: {
        register(route: { path: string }) {
          if (paths.has(route.path)) throw new Error(`duplicate exact route "${route.path}"`)
          paths.add(route.path)
          return () => { paths.delete(route.path) }
        },
      },
      effect(fn: () => (() => void) | void) {
        const cleanup = fn()
        cleanups.push(typeof cleanup === 'function' ? cleanup : () => {})
      },
    }
    return { ctx, paths, cleanups }
  }

  it('effect 清理后可再次 apply 且不撞重复路由', () => {
    const { ctx, paths, cleanups } = fakeCtx()
    ;(plugin as any).apply(ctx)
    const firstPaths = [...paths]
    expect(firstPaths.length).toBeGreaterThan(0)
    expect(firstPaths).toContain('/dsh-we/api/config')
    cleanups.splice(0).forEach((fn) => fn())
    expect(paths.size).toBe(0)
    expect(() => (plugin as any).apply(ctx)).not.toThrow()
    expect([...paths].sort()).toEqual(firstPaths.sort())
  })

  it('中途注册失败时回滚已注册路由(不留半截残路由)', () => {
    const paths = new Set<string>()
    const ctx: any = {
      webServer: {
        register(route: { path: string }) {
          if (route.path === '/dsh-we/api/peek') throw new Error('boom midway')
          if (paths.has(route.path)) throw new Error(`duplicate exact route "${route.path}"`)
          paths.add(route.path)
          return () => { paths.delete(route.path) }
        },
      },
      effect(fn: any) { fn() },
    }
    expect(() => (plugin as any).apply(ctx)).toThrow('boom midway')
    expect(paths.size).toBe(0)
  })

  it('fakeWebCtx 的 cleanup 真释放已注册路由(诚实假路径)', () => {
    const routes: any[] = []
    let cleanup: (() => void) | undefined
    const ctx: any = fakeWebCtx(routes)
    const origEffect = ctx.effect.bind(ctx)
    ctx.effect = (fn: any) => { cleanup = origEffect(fn) as (() => void) | undefined }
    ;(plugin as any).apply(ctx)
    expect(routes.length).toBeGreaterThan(0)
    expect(routes.some((r) => r.path === '/dsh-we/api/config')).toBe(true)
    expect(typeof cleanup).toBe('function')
    cleanup!()
    expect(routes.length).toBe(0)
  })
})

describe('file operations: rename', () => {
  it('renames a file in place and returns its new relative path', async () => {
    await writeFile(join(dir, 'a.txt'), 'hello')
    const res = await callFileRoute('rename', { root: dir, rel: 'a.txt', newName: 'b.txt' })
    expect(res).toMatchObject({ ok: true, rel: 'b.txt', name: 'b.txt' })
    await expect(readFile(join(dir, 'b.txt'), 'utf-8')).resolves.toBe('hello')
    await expect(stat(join(dir, 'a.txt'))).rejects.toThrow()
  })

  it('renames a directory with its contents', async () => {
    await mkdir(join(dir, 'sub'))
    await writeFile(join(dir, 'sub', 'nested.txt'), 'n')
    const res = await callFileRoute('rename', { root: dir, rel: 'sub', newName: 'sub2' })
    expect(res.ok).toBe(true)
    await expect(readFile(join(dir, 'sub2', 'nested.txt'), 'utf-8')).resolves.toBe('n')
  })

  it('refuses to overwrite an existing name', async () => {
    await writeFile(join(dir, 'a.txt'), 'a')
    await writeFile(join(dir, 'b.txt'), 'b')
    const res = await callFileRoute('rename', { root: dir, rel: 'a.txt', newName: 'b.txt' })
    expect(res).toMatchObject({ ok: false, error: 'target-exists' })
    await expect(readFile(join(dir, 'a.txt'), 'utf-8')).resolves.toBe('a')
    await expect(readFile(join(dir, 'b.txt'), 'utf-8')).resolves.toBe('b')
  })

  it('rejects empty, dot, separator and NUL names', async () => {
    await writeFile(join(dir, 'a.txt'), 'a')
    for (const newName of ['', '.', '..', 'a/b', 'a\\b', 'x\0y']) {
      const res = await callFileRoute('rename', { root: dir, rel: 'a.txt', newName })
      expect(res, String(newName)).toMatchObject({ ok: false, error: 'bad-name' })
    }
    await expect(readFile(join(dir, 'a.txt'), 'utf-8')).resolves.toBe('a')
  })

  it('rejects an escaping source rel', async () => {
    const res = await callFileRoute('rename', { root: dir, rel: '../outside.txt', newName: 'b.txt' })
    expect(res).toMatchObject({ ok: false, error: 'bad-rel' })
  })
})

describe('file operations: copy and move', () => {
  it('copies a file into a directory without removing the source', async () => {
    await opsFixture()
    const res = await callFileRoute('copy', { root: dir, sources: ['src/a.txt'], destRel: 'dest' })
    expect(res).toMatchObject({ ok: true, copied: [{ from: 'src/a.txt', to: 'dest/a.txt' }] })
    await expect(readFile(join(dir, 'dest', 'a.txt'), 'utf-8')).resolves.toBe('a')
    await expect(readFile(join(dir, 'src', 'a.txt'), 'utf-8')).resolves.toBe('a')
  })

  it('copies a directory recursively', async () => {
    await opsFixture()
    const res = await callFileRoute('copy', { root: dir, sources: ['src'], destRel: 'dest' })
    expect(res.ok).toBe(true)
    await expect(readFile(join(dir, 'dest', 'src', 'nested', 'b.txt'), 'utf-8')).resolves.toBe('b')
  })

  it('refuses to overwrite an existing target', async () => {
    await opsFixture()
    await writeFile(join(dir, 'dest', 'a.txt'), 'existing')
    const res = await callFileRoute('copy', { root: dir, sources: ['src/a.txt'], destRel: 'dest' })
    expect(res).toMatchObject({ ok: false, error: 'target-exists' })
    await expect(readFile(join(dir, 'dest', 'a.txt'), 'utf-8')).resolves.toBe('existing')
  })

  it('rejects copying a directory into itself', async () => {
    await opsFixture()
    const res = await callFileRoute('copy', { root: dir, sources: ['src'], destRel: 'src/nested' })
    expect(res).toMatchObject({ ok: false, error: 'into-self' })
  })

  it('preflights duplicate target names before copying anything', async () => {
    await opsFixture()
    await mkdir(join(dir, 'other'))
    await writeFile(join(dir, 'other', 'a.txt'), 'other')
    const res = await callFileRoute('copy', { root: dir, sources: ['src/a.txt', 'other/a.txt'], destRel: 'dest' })
    expect(res).toMatchObject({ ok: false, error: 'duplicate-target' })
    await expect(stat(join(dir, 'dest', 'a.txt'))).rejects.toThrow()
  })

  it('rejects missing sources and a non-directory destination', async () => {
    await opsFixture()
    expect(await callFileRoute('copy', { root: dir, sources: ['nope.txt'], destRel: 'dest' }))
      .toMatchObject({ ok: false, error: 'missing-source' })
    expect(await callFileRoute('copy', { root: dir, sources: ['src/a.txt'], destRel: 'src/a.txt' }))
      .toMatchObject({ ok: false, error: 'not-directory' })
  })

  it('moves a file into a directory, removing the source', async () => {
    await opsFixture()
    const res = await callFileRoute('move', { root: dir, sources: ['src/a.txt'], destRel: 'dest' })
    expect(res).toMatchObject({ ok: true, moved: [{ from: 'src/a.txt', to: 'dest/a.txt' }] })
    await expect(readFile(join(dir, 'dest', 'a.txt'), 'utf-8')).resolves.toBe('a')
    await expect(stat(join(dir, 'src', 'a.txt'))).rejects.toThrow()
  })

  it('moves a directory with contents and refuses a move into itself', async () => {
    await opsFixture()
    const rejected = await callFileRoute('move', { root: dir, sources: ['src'], destRel: 'src/nested' })
    expect(rejected).toMatchObject({ ok: false, error: 'into-self' })
    const res = await callFileRoute('move', { root: dir, sources: ['src'], destRel: 'dest' })
    expect(res.ok).toBe(true)
    await expect(readFile(join(dir, 'dest', 'src', 'nested', 'b.txt'), 'utf-8')).resolves.toBe('b')
    await expect(stat(join(dir, 'src'))).rejects.toThrow()
  })

  it('refuses to move onto an existing target', async () => {
    await opsFixture()
    await writeFile(join(dir, 'dest', 'a.txt'), 'existing')
    const res = await callFileRoute('move', { root: dir, sources: ['src/a.txt'], destRel: 'dest' })
    expect(res).toMatchObject({ ok: false, error: 'target-exists' })
    await expect(readFile(join(dir, 'src', 'a.txt'), 'utf-8')).resolves.toBe('a')
  })
})

describe('file operations: delete', () => {
  it('deletes a file and returns its relative path', async () => {
    await opsFixture()
    const res = await callFileRoute('delete', { root: dir, sources: ['src/a.txt'] })
    expect(res).toMatchObject({ ok: true, deleted: ['src/a.txt'] })
    await expect(stat(join(dir, 'src', 'a.txt'))).rejects.toThrow()
    await expect(readFile(join(dir, 'src', 'nested', 'b.txt'), 'utf-8')).resolves.toBe('b')
  })

  it('deletes a directory recursively', async () => {
    await opsFixture()
    const res = await callFileRoute('delete', { root: dir, sources: ['src'] })
    expect(res.ok).toBe(true)
    await expect(stat(join(dir, 'src'))).rejects.toThrow()
  })

  it('deletes multiple selected items at once', async () => {
    await opsFixture()
    const res = await callFileRoute('delete', { root: dir, sources: ['src/a.txt', 'src/nested/b.txt'] })
    expect(res).toMatchObject({ ok: true, deleted: ['src/a.txt', 'src/nested/b.txt'] })
    await expect(stat(join(dir, 'src', 'a.txt'))).rejects.toThrow()
    await expect(stat(join(dir, 'src', 'nested', 'b.txt'))).rejects.toThrow()
  })

  it('rejects deleting the workspace root and unsafe relative paths', async () => {
    await opsFixture()
    expect(await callFileRoute('delete', { root: dir, sources: [''] })).toMatchObject({ ok: false, error: 'missing-source' })
    expect(await callFileRoute('delete', { root: dir, sources: ['../outside.txt'] })).toMatchObject({ ok: false, error: 'bad-rel' })
    await expect(stat(join(dir, 'src'))).resolves.toBeTruthy()
  })

  it('rejects a missing source without deleting anything else', async () => {
    await opsFixture()
    const res = await callFileRoute('delete', { root: dir, sources: ['src/a.txt', 'nope.txt'] })
    expect(res).toMatchObject({ ok: false, error: 'missing-source' })
    await expect(readFile(join(dir, 'src', 'a.txt'), 'utf-8')).resolves.toBe('a')
  })
})
