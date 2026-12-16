import { describe, expect, it } from 'vitest'
import { basename, basenameOfAddress, changedFileRelLocal, changesDiffUrl, changesSummaryUrl, diffRows, displayPath, extOf, fmtSize, formatTreeBlock, isAbsoluteFsPath, isChangesDiffLike, isChangesSummaryLike, isExternalEmbeddedSrc, normPath, normalizeAbsPath, pageForLine, parseAbsoluteFileAddress, parseChangesReviewAddress, parseSessionFileAddress, relFromAbs, resolveEmbeddedMediaRel, rootFromEntryPath, sameRootPath, sessionFileAddressLocal, splitAbsDirBase, splitDiffRows } from '../src/client/format'

describe('fmtSize', () => {
  it('renders bytes under 1KB', () => {
    expect(fmtSize(0)).toBe('0 B')
    expect(fmtSize(999)).toBe('999 B')
  })

  it('renders KB', () => {
    expect(fmtSize(1024)).toBe('1.0 KB')
    expect(fmtSize(2048)).toBe('2.0 KB')
  })

  it('renders MB', () => {
    expect(fmtSize(1048576)).toBe('1.0 MB')
    expect(fmtSize(1572864)).toBe('1.5 MB')
  })

  it('renders empty string for nullish', () => {
    expect(fmtSize(null)).toBe('')
    expect(fmtSize(undefined)).toBe('')
  })
})

describe('basename', () => {
  it('strips the directory portion', () => {
    expect(basename('/a/b/c.ts')).toBe('c.ts')
    expect(basename('a.txt')).toBe('a.txt')
    expect(basename('/root')).toBe('root')
  })

  it('handles trailing slashes', () => {
    expect(basename('/a/b/')).toBe('b')
    expect(basename('//')).toBe('')
  })
})

describe('extOf', () => {
  it('extracts lowercase extension', () => {
    expect(extOf('foo.ts')).toBe('ts')
    expect(extOf('foo.TSX')).toBe('tsx')
    expect(extOf('archive.tar.gz')).toBe('gz')
  })

  it('returns empty for dotfiles and extension-less names', () => {
    expect(extOf('.gitignore')).toBe('')
    expect(extOf('Makefile')).toBe('')
    expect(extOf('noext')).toBe('')
  })
})

describe('formatTreeBlock', () => {  it('renders a bare root', () => {
    expect(formatTreeBlock('ws', [], false)).toBe('ws/')
  })

  it('renders nested entries with tree glyphs', () => {
    const entries = [
      { rel: 'a.txt', name: 'a.txt', type: 'file' },
      { rel: 'dir', name: 'dir', type: 'directory' },
      { rel: 'dir/b.ts', name: 'b.ts', type: 'file' },
    ]
    expect(formatTreeBlock('ws', entries, false)).toBe([
      'ws/',
      '├── a.txt',
      '└── dir/',
      '    └── b.ts',
    ].join('\n'))
  })

  it('renders multiple siblings with correct pipe indentation', () => {
    const entries = [
      { rel: 'dir1', name: 'dir1', type: 'directory' },
      { rel: 'dir1/x', name: 'x', type: 'file' },
      { rel: 'dir2', name: 'dir2', type: 'directory' },
      { rel: 'dir2/y', name: 'y', type: 'file' },
    ]
    expect(formatTreeBlock('ws', entries, false)).toBe([
      'ws/',
      '├── dir1/',
      '│   └── x',
      '└── dir2/',
      '    └── y',
    ].join('\n'))
  })

  it('appends a truncation marker', () => {
    expect(formatTreeBlock('ws', [], true)).toBe('ws/\n…')
  })
})

describe('parseSessionFileAddress', () => {
  it('parses a session-scoped file address', () => {
    expect(parseSessionFileAddress('dsh-resource://file/session/s1/src/a.ts')).toEqual({ sessionId: 's1', path: 'src/a.ts' })
  })

  it('decodes percent-encoded segments and keeps drive colons', () => {
    expect(parseSessionFileAddress('dsh-resource://file/session/s1/D:/My%20Docs/x%20y.md')).toEqual({ sessionId: 's1', path: 'D:/My Docs/x y.md' })
  })

  it('ignores query and fragment suffixes', () => {
    expect(parseSessionFileAddress('dsh-resource://file/session/s1/a.ts?line=42#frag')).toEqual({ sessionId: 's1', path: 'a.ts' })
  })

  it('rejects absolute-scope and non-file addresses', () => {
    expect(parseSessionFileAddress('dsh-resource://file/absolute/home/me/a.ts')).toBeUndefined()
    expect(parseSessionFileAddress('sidebar://guide')).toBeUndefined()
    expect(parseSessionFileAddress('dsh-resource://file/session/s1')).toBeUndefined()
    expect(parseSessionFileAddress('dsh-resource://file/session//a.ts')).toBeUndefined()
  })

  it('rejects malformed percent escapes', () => {
    expect(parseSessionFileAddress('dsh-resource://file/session/s1/%E0%A4%A')).toBeUndefined()
  })
})

describe('basenameOfAddress', () => {
  it('returns the decoded last segment', () => {
    expect(basenameOfAddress('dsh-resource://file/session/s1/src/a%20b.ts')).toBe('a b.ts')
    expect(basenameOfAddress('dsh-resource://file/session/s1/C:/x/y.ts?line=3')).toBe('y.ts')
  })

  it('falls back to the raw address when there is no segment', () => {
    expect(basenameOfAddress('dsh-resource://file/session/s1/')).toBe('dsh-resource://file/session/s1/')
  })
})

describe('isAbsoluteFsPath', () => {
  it('recognizes drive, root and UNC forms', () => {
    expect(isAbsoluteFsPath('C:/x/y.ts')).toBe(true)
    expect(isAbsoluteFsPath('C:\\x\\y.ts')).toBe(true)
    expect(isAbsoluteFsPath('/home/me/y.ts')).toBe(true)
    expect(isAbsoluteFsPath('//server/share/y.ts')).toBe(true)
  })

  it('rejects relative paths', () => {
    expect(isAbsoluteFsPath('src/a.ts')).toBe(false)
    expect(isAbsoluteFsPath('./a.ts')).toBe(false)
    expect(isAbsoluteFsPath('a:b.ts')).toBe(false)
  })
})

describe('relFromAbs', () => {
  it('returns the relative part inside the root', () => {
    expect(relFromAbs('D:/Ws/Proj', 'D:/Ws/Proj/src/a.ts')).toBe('src/a.ts')
  })

  it('returns empty string for the root itself', () => {
    expect(relFromAbs('D:/Ws/Proj/', 'D:/Ws/Proj')).toBe('')
  })

  it('is case-insensitive on the prefix but preserves the remainder case', () => {
    expect(relFromAbs('d:/ws/proj', 'D:/WS/Proj/Src/A.TS')).toBe('Src/A.TS')
  })

  it('rejects paths outside the root', () => {
    expect(relFromAbs('D:/Ws/Proj', 'D:/Ws/Other/a.ts')).toBeUndefined()
    expect(relFromAbs('D:/Ws/Proj', 'D:/Ws/ProjX/a.ts')).toBeUndefined()
    expect(relFromAbs('', 'D:/Ws/Proj/a.ts')).toBeUndefined()
  })
})

describe('parseAbsoluteFileAddress / normalizeAbsPath / splitAbsDirBase / sameRootPath', () => {
  it('parses absolute-scope file addresses (no session)', () => {
    expect(parseAbsoluteFileAddress('dsh-resource://file/absolute/D:/Docs/a%20b.md')).toEqual({ path: 'D:/Docs/a b.md' })
    expect(parseAbsoluteFileAddress('dsh-resource://file/absolute/home/me/a.ts')).toEqual({ path: 'home/me/a.ts' })
  })

  it('rejects session-scope and empty absolute addresses', () => {
    expect(parseAbsoluteFileAddress('dsh-resource://file/session/s1/a.ts')).toBeUndefined()
    expect(parseAbsoluteFileAddress('dsh-resource://file/absolute/')).toBeUndefined()
    expect(parseAbsoluteFileAddress('dsh-resource://file/absolute')).toBeUndefined()
  })

  it('strips leading-slash drive form (no C:/C:/ double drive)', () => {
    expect(normalizeAbsPath('/C:/Users/me/a.txt')).toBe('C:/Users/me/a.txt')
    expect(normalizeAbsPath('C:/Users/me/a.txt')).toBe('C:/Users/me/a.txt')
  })

  it('resolves relative paths against cwd including ../', () => {
    expect(normalizeAbsPath('../outside/file.txt', 'D:/Ws/Proj')).toBe('D:/Ws/outside/file.txt')
    expect(normalizeAbsPath('./src/a.ts', 'D:/Ws/Proj')).toBe('D:/Ws/Proj/src/a.ts')
  })

  it('splits absolute path into parent dir + basename', () => {
    expect(splitAbsDirBase('D:/Ws/outside/file.txt')).toEqual({ dir: 'D:/Ws/outside', base: 'file.txt' })
    expect(splitAbsDirBase('C:/a.txt')).toEqual({ dir: 'C:/', base: 'a.txt' })
    expect(splitAbsDirBase('/home/me/a.txt')).toEqual({ dir: '/home/me', base: 'a.txt' })
  })

  it('compares roots after normalization (backslashes, trailing slash)', () => {
    expect(sameRootPath('D:\\Ws\\Proj\\', 'D:/Ws/Proj')).toBe(true)
    expect(sameRootPath('D:/Ws/Proj', 'D:/Ws/Other')).toBe(false)
  })

  it('displayPath unifies separators to the platform native form', () => {
    const isWin = typeof navigator !== 'undefined' && /win/i.test((navigator as any).platform || (navigator as any).userAgent || '')
    const out = displayPath('D:/Ws/Proj/src/a.ts')
    expect(out).toBe(isWin ? 'D:\\Ws\\Proj\\src\\a.ts' : 'D:/Ws/Proj/src/a.ts')
    expect(displayPath('D:\\Ws\\Proj/src\\a.ts')).toBe(out)
  })

  it('rootFromEntryPath derives the entry root from its own path (no cross-file bleed)', () => {
    // 工作区外文件:根应是 D:/tmp 而不是当前树根 D:/ws
    expect(rootFromEntryPath('D:/tmp/outside.md', 'outside.md', 'D:/ws')).toBe('D:/tmp')
    // 工作区内嵌套文件
    expect(rootFromEntryPath('D:/ws/src/a.ts', 'src/a.ts', 'D:/ws')).toBe('D:/ws')
    // 反斜杠混排同样对齐
    expect(rootFromEntryPath('D:\\tmp\\outside.md', 'outside.md', 'D:/ws')).toBe('D:/tmp')
    // 对不齐时退fallback
    expect(rootFromEntryPath('D:/ws/a.ts', 'nope/a.ts', 'D:/ws')).toBe('D:/ws')
    expect(rootFromEntryPath('D:/ws/a.ts', '', null)).toBe(null)
  })
})

describe('pageForLine', () => {
  it('maps 1-based lines to 0-based pages', () => {
    expect(pageForLine(1, 200)).toBe(0)
    expect(pageForLine(200, 200)).toBe(0)
    expect(pageForLine(201, 200)).toBe(1)
    expect(pageForLine(400, 200)).toBe(1)
    expect(pageForLine(401, 200)).toBe(2)
  })

  it('clamps invalid input to the first page', () => {
    expect(pageForLine(0, 200)).toBe(0)
    expect(pageForLine(-5, 200)).toBe(0)
    expect(pageForLine(Number.NaN, 200)).toBe(0)
    expect(pageForLine(Number.POSITIVE_INFINITY, 200)).toBe(0)
  })

  it('defaults the page size when it is not positive', () => {
    expect(pageForLine(201, 0)).toBe(1)
    expect(pageForLine(201, -1)).toBe(1)
  })
})

describe('parseChangesReviewAddress', () => {
  it('parses a review address', () => {
    expect(parseChangesReviewAddress('dsh-resource://changes-review/session/s1/42/3')).toEqual({ sessionId: 's1', seq: 42, turn: 3 })
  })

  it('rejects malformed review addresses', () => {
    expect(parseChangesReviewAddress('dsh-resource://changes-review/session/s1/42')).toBeUndefined()
    expect(parseChangesReviewAddress('dsh-resource://changes-review/session/s1/x/3')).toBeUndefined()
    expect(parseChangesReviewAddress('dsh-resource://changes-review/session/s1/42/0')).toBeUndefined()
    expect(parseChangesReviewAddress('dsh-resource://file/session/s1/a.ts')).toBeUndefined()
  })
})

describe('changesSummaryUrl / changesDiffUrl', () => {
  it('builds document-relative routes', () => {
    expect(changesSummaryUrl('s 1', 42)).toBe('api/changes.summary?sessionId=s+1&seq=42')
    expect(changesDiffUrl('s1', 42, 2)).toBe('api/changes.diff?sessionId=s1&seq=42&index=2')
  })
})

describe('sessionFileAddressLocal', () => {
  it('keeps workspace-relative paths relative', () => {
    expect(sessionFileAddressLocal('s1', 'D:/Ws', 'src/a.ts')).toBe('dsh-resource://file/session/s1/src/a.ts')
  })

  it('relativizes absolute paths inside the workspace', () => {
    expect(sessionFileAddressLocal('s1', 'D:/Ws', 'D:/Ws/src/a.ts')).toBe('dsh-resource://file/session/s1/src/a.ts')
  })

  it('keeps outside absolute paths absolute (drive colon preserved)', () => {
    expect(sessionFileAddressLocal('s1', 'D:/Ws', 'C:/Other/a.ts')).toBe('dsh-resource://file/session/s1/C:/Other/a.ts')
  })
})

describe('changedFileRelLocal', () => {
  it('keeps workspace-relative paths', () => {
    expect(changedFileRelLocal('D:/Ws', 'src/a.ts')).toBe('src/a.ts')
    expect(changedFileRelLocal('D:/Ws', './src/a.ts')).toBe('src/a.ts')
  })

  it('relativizes absolute paths inside the workspace', () => {
    expect(changedFileRelLocal('D:/Ws', 'D:/Ws/src/a.ts')).toBe('src/a.ts')
  })

  it('rejects outside absolute paths, escaping relatives, and missing cwd', () => {
    expect(changedFileRelLocal('D:/Ws', 'C:/Other/a.ts')).toBe(undefined)
    expect(changedFileRelLocal('D:/Ws', '../a.ts')).toBe(undefined)
    expect(changedFileRelLocal(undefined, 'D:/Ws/src/a.ts')).toBe(undefined)
    expect(changedFileRelLocal('D:/Ws', 'D:/Ws')).toBe(undefined)
  })
})

describe('isChangesSummaryLike / isChangesDiffLike', () => {
  it('accepts well-formed payloads', () => {
    expect(isChangesSummaryLike({ turn: 3, files: [{ path: 'a.ts', display: 'a.ts', added: 1, deleted: 0 }], total: 1, added: 1, deleted: 0 })).toBe(true)
    expect(isChangesDiffLike({ kind: 'text', path: 'a.ts', display: 'a.ts', before: true, after: true, hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [' x'] }], coarse: false })).toBe(true)
    expect(isChangesDiffLike({ kind: 'binary', path: 'a.png', display: 'a.png' })).toBe(true)
  })

  it('rejects malformed payloads', () => {
    expect(isChangesSummaryLike({ turn: 0, files: [], total: 0, added: 0, deleted: 0 })).toBe(false)
    expect(isChangesSummaryLike(null)).toBe(false)
    expect(isChangesDiffLike({ kind: 'text', path: 'a.ts', display: 'a.ts', before: true, after: true, hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['x'] }], coarse: false })).toBe(false)
  })
})

describe('diffRows / splitDiffRows', () => {
  const hunk = { oldStart: 10, oldLines: 3, newStart: 20, newLines: 3, lines: [' ctx', '-old', '+new'] }

  it('numbers unified rows like the host', () => {
    expect(diffRows(hunk)).toEqual([
      { kind: 'context', oldNo: 10, newNo: 20, text: 'ctx' },
      { kind: 'del', oldNo: 11, text: 'old' },
      { kind: 'add', newNo: 21, text: 'new' },
    ])
  })

  it('pairs deletions with following additions in split view', () => {
    expect(splitDiffRows(hunk)).toEqual([
      { left: { no: 10, text: 'ctx', kind: 'context' }, right: { no: 20, text: 'ctx', kind: 'context' } },
      { left: { no: 11, text: 'old', kind: 'del' }, right: { no: 21, text: 'new', kind: 'add' } },
    ])
  })
})

describe('normPath', () => {
  it('normalizes separators, trailing slashes and case', () => {
    expect(normPath('D:\\Ws\\Proj\\')).toBe('d:/ws/proj')
    expect(normPath('D:/Ws/Proj')).toBe('d:/ws/proj')
    expect(normPath('d:/ws/proj/')).toBe('d:/ws/proj')
  })
})

describe('resolveEmbeddedMediaRel', () => {
  it('resolves relative paths against the md directory', () => {
    expect(resolveEmbeddedMediaRel('img/a.png', 'docs/guide.md')).toBe('docs/img/a.png')
    expect(resolveEmbeddedMediaRel('./a.png', 'docs/guide.md')).toBe('docs/a.png')
    expect(resolveEmbeddedMediaRel('../a.png', 'docs/guide.md')).toBe('a.png')
    expect(resolveEmbeddedMediaRel('a.png', 'guide.md')).toBe('a.png')
    expect(resolveEmbeddedMediaRel('sub//a.png', 'docs/guide.md')).toBe('docs/sub/a.png')
  })

  it('decodes percent-encoded segments before the media check', () => {
    expect(resolveEmbeddedMediaRel('img/my%20pic.png', 'docs/guide.md')).toBe('docs/img/my pic.png')
  })

  it('returns external URLs unchanged', () => {
    expect(resolveEmbeddedMediaRel('https://x.y/a.png', 'docs/guide.md')).toBe('https://x.y/a.png')
    expect(resolveEmbeddedMediaRel('//cdn.y/a.png', 'docs/guide.md')).toBe('//cdn.y/a.png')
    expect(resolveEmbeddedMediaRel('data:image/png;base64,AAA', 'docs/guide.md')).toBe('data:image/png;base64,AAA')
    expect(resolveEmbeddedMediaRel('DATA:IMAGE/PNG;BASE64,AAA', 'docs/guide.md')).toBe('DATA:IMAGE/PNG;BASE64,AAA')
    expect(resolveEmbeddedMediaRel('<https://x.y/a.png>', 'docs/guide.md')).toBe('https://x.y/a.png')
  })

  it('rejects escapes, absolutes, schemes and non-media types', () => {
    expect(resolveEmbeddedMediaRel('../a.png', 'guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('../../a.png', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('/abs/a.png', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('file:///C:/a.png', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('C:/a.png', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('doc.pdf.txt', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('a.zip', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('', 'docs/guide.md')).toBeNull()
    expect(resolveEmbeddedMediaRel('noext', 'docs/guide.md')).toBeNull()
  })

  it('classifies external results for the renderer', () => {
    expect(isExternalEmbeddedSrc('https://x.y/a.png')).toBe(true)
    expect(isExternalEmbeddedSrc('//cdn.y/a.png')).toBe(true)
    expect(isExternalEmbeddedSrc('data:image/png;base64,AAA')).toBe(true)
    expect(isExternalEmbeddedSrc('docs/img/a.png')).toBe(false)
  })
})
