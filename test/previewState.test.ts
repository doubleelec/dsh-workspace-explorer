import { describe, expect, it } from 'vitest'
import { __resetPreviewStateForTest, getLatestPreviewOpenRequest, getSavedHtmlView, getSavedMdView, getSavedPreview, getSavedTab, requestPreviewOpen, saveHtmlView, saveMdView, savePreviewRef, savePreviewTab, shouldRestorePreview, subscribePreviewOpen } from '../src/client/previewState'

describe('previewState defaults', () => {
  it('starts on files tab with no saved preview', () => {
    __resetPreviewStateForTest()
    expect(getSavedTab()).toBe('files')
    expect(getSavedPreview()).toBe(null)
    expect(getSavedMdView()).toBe('rendered')
    expect(getSavedHtmlView()).toBe('rendered')
  })
})

describe('save/restore', () => {
  it('remembers tab + preview ref + md/html view', () => {
    __resetPreviewStateForTest()
    savePreviewTab('preview')
    savePreviewRef('/ws', 'docs/a.md', 'a.md', 100)
    saveMdView('source')
    saveHtmlView('source')
    expect(getSavedTab()).toBe('preview')
    expect(getSavedPreview()).toEqual({ root: '/ws', rel: 'docs/a.md', name: 'a.md', size: 100 })
    expect(getSavedMdView()).toBe('source')
    expect(getSavedHtmlView()).toBe('source')
    __resetPreviewStateForTest()
  })

  it('only restores when the workspace root matches', () => {
    __resetPreviewStateForTest()
    savePreviewRef('/ws', 'docs/a.md', 'a.md', 100)
    const saved = getSavedPreview()
    expect(shouldRestorePreview(saved, '/ws')).toBe(true)
    expect(shouldRestorePreview(saved, '/other')).toBe(false)
    expect(shouldRestorePreview(null, '/ws')).toBe(false)
    expect(shouldRestorePreview(saved, null)).toBe(false)
    __resetPreviewStateForTest()
  })
})

describe('preview open requests (takeover handoff)', () => {
  it('retains the latest request for a late-mounted Panel and notifies subscribers', () => {
    __resetPreviewStateForTest()
    requestPreviewOpen('/ws', 'a/b.ts', 'b.ts', 42)
    expect(getLatestPreviewOpenRequest()).toMatchObject({ root: '/ws', rel: 'a/b.ts', name: 'b.ts', size: 42 })
    const seen: string[] = []
    const off = subscribePreviewOpen((r) => { seen.push(r.rel) })
    requestPreviewOpen('/ws', 'c.ts', 'c.ts', null)
    expect(seen).toEqual(['c.ts'])
    expect(getLatestPreviewOpenRequest()?.rel).toBe('c.ts')
    off()
    requestPreviewOpen('/ws', 'd.ts', 'd.ts', null)
    expect(seen).toEqual(['c.ts'])
    __resetPreviewStateForTest()
    expect(getLatestPreviewOpenRequest()).toBe(null)
  })
})
