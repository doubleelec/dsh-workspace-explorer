import { describe, expect, it } from 'vitest'
import { __resetPreviewStateForTest, clearPreviewOpenRequest, clearSavedPreview, getLatestPreviewOpenRequest, getSavedBrowse, getSavedHtmlView, getSavedMdView, getSavedPreview, getSavedTab, previewOpenRequestForSession, requestPreviewOpen, saveBrowse, saveHtmlView, saveMdView, savePreviewRef, savePreviewTab, shouldRestorePreview, subscribePreviewOpen } from '../src/client/previewState'

describe('previewState defaults', () => {
  it('starts on files tab with no saved preview', () => {
    __resetPreviewStateForTest()
    expect(getSavedTab('s1', '/ws')).toBe('files')
    expect(getSavedPreview('s1', '/ws')).toBe(null)
    expect(getSavedMdView()).toBe('rendered')
    expect(getSavedHtmlView()).toBe('rendered')
  })
})

describe('save/restore', () => {
  it('remembers tab + preview ref per session + md/html view', () => {
    __resetPreviewStateForTest()
    savePreviewTab('s1', '/ws', 'preview')
    savePreviewRef('s1', '/ws', 'docs/a.md', 'a.md', 100)
    saveMdView('source')
    saveHtmlView('source')
    expect(getSavedTab('s1', '/ws')).toBe('preview')
    expect(getSavedPreview('s1', '/ws')).toEqual({ root: '/ws', rel: 'docs/a.md', name: 'a.md', size: 100 })
    expect(getSavedMdView()).toBe('source')
    expect(getSavedHtmlView()).toBe('source')
    // 别的会话不串记忆:无记忆的会话默认文件夹页、无预览
    expect(getSavedTab('s2', '/ws')).toBe('files')
    expect(getSavedPreview('s2', '/ws')).toBe(null)
    __resetPreviewStateForTest()
  })

  it('keeps sessions isolated even on the same workspace root', () => {
    __resetPreviewStateForTest()
    savePreviewRef('s1', '/ws', 'a.md', 'a.md', 1)
    savePreviewRef('s2', '/ws', 'b.md', 'b.md', 2)
    savePreviewTab('s1', '/ws', 'settings')
    expect(getSavedPreview('s1', '/ws')?.rel).toBe('a.md')
    expect(getSavedPreview('s2', '/ws')?.rel).toBe('b.md')
    expect(getSavedTab('s1', '/ws')).toBe('settings')
    expect(getSavedTab('s2', '/ws')).toBe('files')
    // 清掉只影响自己会话
    clearSavedPreview('s1', '/ws')
    expect(getSavedPreview('s1', '/ws')).toBe(null)
    expect(getSavedPreview('s2', '/ws')?.rel).toBe('b.md')
    __resetPreviewStateForTest()
  })

  it('does not fall back to a root-keyed bucket when session id is unknown', () => {
    __resetPreviewStateForTest()
    // 未知会话 id 不落桶:写入为空操作,读取给默认值,避免跨会话 carry-over
    savePreviewRef(null, '/ws', 'a.md', 'a.md', 1)
    savePreviewTab(undefined, '/ws', 'preview')
    expect(getSavedPreview(null, '/ws')).toBe(null)
    expect(getSavedTab('', '/ws')).toBe(null)
    expect(getSavedPreview('s9', '/ws')).toBe(null)
    __resetPreviewStateForTest()
  })

  it('only restores when the workspace root matches', () => {
    __resetPreviewStateForTest()
    savePreviewRef('s1', '/ws', 'docs/a.md', 'a.md', 100)
    const saved = getSavedPreview('s1', '/ws')
    expect(shouldRestorePreview(saved, '/ws')).toBe(true)
    // 归一化比较(第 7 条):尾斜杠/反斜杠差异不影响恢复判定
    expect(shouldRestorePreview(saved, '/ws/')).toBe(true)
    expect(shouldRestorePreview({ ...saved!, root: '\\ws\\' }, '/ws')).toBe(true)
    // 工作区外预览:自身根与当前树根不同也恢复(按自身根读写,重挂载不丢)
    expect(shouldRestorePreview(saved, '/other')).toBe(true)
    // 合法根 '/' 本身:归一后为空串形态也必须恢复(不自洽 false)
    expect(shouldRestorePreview({ root: '/', rel: 'a.txt', name: 'a.txt', size: 1 }, '/ws')).toBe(true)
    expect(shouldRestorePreview(null, '/ws')).toBe(false)
    expect(shouldRestorePreview(saved, null)).toBe(true)
    __resetPreviewStateForTest()
  })

  it('saved preview carries its own root for outside-workspace files', () => {
    __resetPreviewStateForTest()
    savePreviewRef('s1', 'D:/tmp', 'outside.md', 'outside.md', 42)
    const saved = getSavedPreview('s1', 'D:/ws')
    // 文件树根已切回工作区时,已保存预览仍记得自身根 D:/tmp 供恢复读写
    expect(saved?.root).toBe('D:/tmp')
    expect(saved?.rel).toBe('outside.md')
    __resetPreviewStateForTest()
  })
})

describe('browse state (0.13.14)', () => {
  it('defaults empty and round-trips per session with isolation', () => {
    __resetPreviewStateForTest()
    expect(getSavedBrowse('s1', '/ws')).toEqual({ expanded: [], treeScrollTop: 0, previewScrollTop: 0, filter: '' })
    saveBrowse('s1', '/ws', { expanded: ['src', 'src/a'], treeScrollTop: 321, previewScrollTop: 87, filter: 'foo' })
    saveBrowse('s2', '/ws', { expanded: ['docs'], treeScrollTop: 5, previewScrollTop: 0, filter: '' })
    expect(getSavedBrowse('s1', '/ws')).toEqual({ expanded: ['src', 'src/a'], treeScrollTop: 321, previewScrollTop: 87, filter: 'foo' })
    expect(getSavedBrowse('s2', '/ws')).toEqual({ expanded: ['docs'], treeScrollTop: 5, previewScrollTop: 0, filter: '' })
    __resetPreviewStateForTest()
  })

  it('copies on save and get so outside mutation cannot leak into the bucket', () => {
    __resetPreviewStateForTest()
    const input = ['src']
    saveBrowse('s1', '/ws', { expanded: input, treeScrollTop: 0, previewScrollTop: 0, filter: '' })
    input.push('evil')
    expect(getSavedBrowse('s1', '/ws').expanded).toEqual(['src'])
    const out = getSavedBrowse('s1', '/ws')
    out.expanded.push('evil2')
    expect(getSavedBrowse('s1', '/ws').expanded).toEqual(['src'])
    __resetPreviewStateForTest()
  })
})

describe('takeover kind fallback (0.13.16)', () => {
  it('understands the host coexists rule: fallback holds block any band', async () => {
    const { coexistsForTest } = await import('../src/client/previewState')
    // web host: builtin holds text, extension may shadow it
    expect(coexistsForTest('builtin', false, 'extension')).toBe(true)
    // desktop host: fallback holds text, nothing may join
    expect(coexistsForTest('fallback', false, 'extension')).toBe(false)
    expect(coexistsForTest('fallback', false, 'builtin')).toBe(false)
    // same-band second registration also blocked
    expect(coexistsForTest('extension', false, 'extension')).toBe(false)
  })
})

describe('preview open requests (takeover handoff)', () => {
  it('retains the latest request for a late-mounted Panel and notifies subscribers', () => {
    __resetPreviewStateForTest()
    requestPreviewOpen('/ws', 'a/b.ts', 'b.ts')
    expect(getLatestPreviewOpenRequest()).toMatchObject({ root: '/ws', rel: 'a/b.ts', name: 'b.ts' })
    const seen: string[] = []
    const off = subscribePreviewOpen((r) => { seen.push(r.rel) })
    requestPreviewOpen('/ws', 'c.ts', 'c.ts')
    expect(seen).toEqual(['c.ts'])
    expect(getLatestPreviewOpenRequest()?.rel).toBe('c.ts')
    off()
    requestPreviewOpen('/ws', 'd.ts', 'd.ts')
    expect(seen).toEqual(['c.ts'])
    __resetPreviewStateForTest()
    expect(getLatestPreviewOpenRequest()).toBe(null)
  })

  it('carries the owning session and only matches that session', () => {
    __resetPreviewStateForTest()
    requestPreviewOpen('/ws', 'a.ts', 'a.ts', 'A')
    const req = getLatestPreviewOpenRequest()
    expect(req?.sessionId).toBe('A')
    expect(previewOpenRequestForSession(req, 'A')).toBe(true)
    expect(previewOpenRequestForSession(req, 'B')).toBe(false)
    // 未知会话（未提供 sessionId）沿用旧行为
    requestPreviewOpen('/ws', 'u.ts', 'u.ts')
    expect(previewOpenRequestForSession(getLatestPreviewOpenRequest(), 'B')).toBe(true)
  })

  it('clears a consumed request once and only by its own seq', () => {
    __resetPreviewStateForTest()
    requestPreviewOpen('/ws', 'a.ts', 'a.ts', 'A')
    const stale = getLatestPreviewOpenRequest()!
    requestPreviewOpen('/ws', 'b.ts', 'b.ts', 'A')
    clearPreviewOpenRequest(stale.seq)
    expect(getLatestPreviewOpenRequest()?.rel).toBe('b.ts')
    clearPreviewOpenRequest(getLatestPreviewOpenRequest()!.seq)
    expect(getLatestPreviewOpenRequest()).toBe(null)
  })
})
