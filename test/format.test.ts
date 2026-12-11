import { describe, expect, it } from 'vitest'
import { basename, basenameOfAddress, extOf, fmtSize, formatTreeBlock, isAbsoluteFsPath, normPath, pageForLine, parseSessionFileAddress, relFromAbs } from '../src/client/format'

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

describe('normPath', () => {
  it('normalizes separators, trailing slashes and case', () => {
    expect(normPath('D:\\Ws\\Proj\\')).toBe('d:/ws/proj')
    expect(normPath('D:/Ws/Proj')).toBe('d:/ws/proj')
    expect(normPath('d:/ws/proj/')).toBe('d:/ws/proj')
  })
})