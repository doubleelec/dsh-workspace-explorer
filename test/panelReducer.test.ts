import { describe, it, expect, beforeEach } from 'vitest'
import { __resetPreviewStateForTest, savePreviewRef, savePreviewTab, getSavedTab, getSavedPreview, requestPreviewOpen, getLatestPreviewOpenRequest } from '../src/client/previewState'
import { initialPanelState, panelReducer, decideRootRestore, snapshotForPersist } from '../src/client/panelReducer'

beforeEach(() => { __resetPreviewStateForTest() })

const entry = (root: string, rel: string, name = rel.split('/').pop() ?? rel) => ({
  name, type: 'file' as const, path: `${root}/${rel}`, rel, size: 10,
})

describe('initial state', () => {
  it('defaults to files unless saved tab exists', () => {
    expect(initialPanelState('s1', '/ws', '/ws', null).tab).toBe('files')
    expect(initialPanelState('s1', '/ws', '/ws', 'preview').tab).toBe('preview')
    expect(initialPanelState('s1', '/ws', '/ws', 'settings').tab).toBe('settings')
  })
})

describe('session switch (carry-over regression)', () => {
  it('session A preview does not bleed into session B', () => {
    // A 在预览页看 a.md
    savePreviewTab('A', '/ws', 'preview')
    savePreviewRef('A', '/ws', 'a.md', 'a.md', 1)
    let st = initialPanelState('A', '/ws', '/ws', 'preview')
    st = panelReducer(st, { type: 'OPEN_PREVIEW', entry: entry('/ws', 'a.md', 'a.md'), previewRoot: '/ws', sessionId: 'A', root: '/ws' }).state
    expect(st.tab).toBe('preview')
    expect(st.previewRef?.rel).toBe('a.md')

    // 切到 B:B 无任何记忆
    const switched = panelReducer(st, { type: 'SESSION_CHANGED', sessionId: 'B', root: '/ws', workspaceRoot: '/ws' })
    expect(switched.state.sessionId).toBe('B')
    expect(switched.state.followSessionRoot).toBe(true)

    // 根恢复决策:B 无 savedPreview → 清空落 files,绝不保留 A 的预览
    const decision = decideRootRestore({
      sessionId: 'B', root: '/ws',
      savedTab: getSavedTab('B', '/ws'),
      savedPreview: getSavedPreview('B', '/ws'),
      pending: null, handledOpenSeq: switched.state.handledOpenSeq,
      currentPreview: switched.state.previewRef, switchedSession: true,
    })
    expect(decision.tab).toBe('files')
    expect(decision.previewRef).toBeNull()
    expect(decision.effects).toEqual([])
  })

  it('switching back to A restores A preview', () => {
    savePreviewTab('A', '/ws', 'preview')
    savePreviewRef('A', '/ws', 'a.md', 'a.md', 42)
    const decision = decideRootRestore({
      sessionId: 'A', root: '/ws',
      savedTab: getSavedTab('A', '/ws'),
      savedPreview: getSavedPreview('A', '/ws'),
      pending: null, handledOpenSeq: 0,
      currentPreview: null, switchedSession: true,
    })
    expect(decision.tab).toBe('preview')
    expect(decision.previewRef).toEqual({ root: '/ws', rel: 'a.md', name: 'a.md', size: 42 })
    expect(decision.effects[0]).toMatchObject({ kind: 'restore-saved' })
  })

  it('same session keeps external preview content when returning to files', () => {
    const decision = decideRootRestore({
      sessionId: 'A', root: '/ws',
      savedTab: 'files', savedPreview: { root: 'D:/tmp', rel: 'out.md', name: 'out.md', size: 1 },
      pending: null, handledOpenSeq: 0,
      currentPreview: { root: 'D:/tmp', rel: 'out.md', name: 'out.md', size: 1 },
      switchedSession: false,
    })
    // savedTab=files 时不抢回 preview(用户钉过 files),但内存外部预览内容保留
    expect(decision.tab).toBe('files')
    expect(decision.previewRef?.rel).toBe('out.md')
  })
})

describe('pending takeover request', () => {
  it('pending wins over saved restore when seq fresh and root matches', () => {
    savePreviewRef('A', '/ws', 'old.md', 'old.md', 1)
    savePreviewTab('A', '/ws', 'preview')
    requestPreviewOpen('/ws', 'new.ts', 'new.ts')
    const pending = getLatestPreviewOpenRequest()
    const decision = decideRootRestore({
      sessionId: 'A', root: '/ws', savedTab: getSavedTab('A', '/ws'),
      savedPreview: getSavedPreview('A', '/ws'), pending, handledOpenSeq: 0,
      currentPreview: null, switchedSession: false,
    })
    expect(decision.tab).toBe('preview')
    expect(decision.previewRef?.rel).toBe('new.ts')
    expect(decision.handledOpenSeq).toBe(pending!.seq)
    expect(decision.effects[0]).toMatchObject({ kind: 'open-pending' })
  })

  it('pending does not steal tab when user pinned files', () => {
    savePreviewTab('A', '/ws', 'files')
    requestPreviewOpen('/ws', 'new.ts', 'new.ts')
    const decision = decideRootRestore({
      sessionId: 'A', root: '/ws', savedTab: 'files', savedPreview: null,
      pending: getLatestPreviewOpenRequest(), handledOpenSeq: 0,
      currentPreview: null, switchedSession: false,
    })
    expect(decision.effects).toEqual([])
    expect(decision.tab).toBe('files')
  })

  it('already-handled seq is not re-opened', () => {
    requestPreviewOpen('/ws', 'new.ts', 'new.ts')
    const pending = getLatestPreviewOpenRequest()
    const decision = decideRootRestore({
      sessionId: 'A', root: '/ws', savedTab: 'preview', savedPreview: null,
      pending, handledOpenSeq: pending!.seq,
      currentPreview: null, switchedSession: false,
    })
    expect(decision.effects).toEqual([])
  })

  it('pending request from another session cannot override target session restore', () => {
    savePreviewRef('B', '/ws', 'old.md', 'old.md', 1)
    savePreviewTab('B', '/ws', 'preview')
    requestPreviewOpen('/ws', 'from-a.ts', 'from-a.ts', 'A')
    const decision = decideRootRestore({
      sessionId: 'B', root: '/ws', savedTab: getSavedTab('B', '/ws'),
      savedPreview: getSavedPreview('B', '/ws'), pending: getLatestPreviewOpenRequest(),
      handledOpenSeq: 0, currentPreview: null, switchedSession: true,
    })
    expect(decision.tab).toBe('preview')
    expect(decision.previewRef?.rel).toBe('old.md')
    expect(decision.effects.some((e) => e.kind === 'open-pending')).toBe(false)
  })
})

describe('preview open/close/load-fail', () => {
  it('OPEN_PREVIEW sets tab+ref and stops following cwd', () => {
    const st = initialPanelState('A', '/ws', '/ws', 'files')
    const t = panelReducer(st, { type: 'OPEN_PREVIEW', entry: entry('/ws', 'a.md', 'a.md'), previewRoot: '/ws', sessionId: 'A', root: '/ws' })
    expect(t.state.tab).toBe('preview')
    expect(t.state.previewRef).toEqual({ root: '/ws', rel: 'a.md', name: 'a.md', size: 10 })
    expect(t.state.followSessionRoot).toBe(false)
    expect(t.effects).toEqual([{ kind: 'save-tab', sessionId: 'A', root: '/ws', tab: 'preview' }])
  })

  it('CLOSE_PREVIEW clears ref, returns to workspace root, follows cwd', () => {
    let st = panelReducer(initialPanelState('A', '/tmp', '/ws', 'preview'), {
      type: 'OPEN_PREVIEW', entry: entry('/tmp', 'x.md', 'x.md'), previewRoot: '/tmp', sessionId: 'A', root: '/tmp',
    }).state
    const t = panelReducer(st, { type: 'CLOSE_PREVIEW', sessionId: 'A', root: '/tmp', workspaceRoot: '/ws' })
    expect(t.state.tab).toBe('files')
    expect(t.state.previewRef).toBeNull()
    expect(t.state.root).toBe('/ws')
    expect(t.state.followSessionRoot).toBe(true)
    expect(t.effects.map((e) => e.kind)).toEqual(['clear-saved-preview', 'save-tab'])
  })

  it('PREVIEW_LOAD_FAILED only clears when rel matches current preview', () => {
    const st = panelReducer(initialPanelState('A', '/ws', '/ws', 'preview'), {
      type: 'OPEN_PREVIEW', entry: entry('/ws', 'a.md', 'a.md'), previewRoot: '/ws', sessionId: 'A', root: '/ws',
    }).state
    const other = panelReducer(st, { type: 'PREVIEW_LOAD_FAILED', sessionId: 'A', root: '/ws', rel: 'other.md' })
    expect(other.state.tab).toBe('preview')
    expect(other.effects).toEqual([])
    const hit = panelReducer(st, { type: 'PREVIEW_LOAD_FAILED', sessionId: 'A', root: '/ws', rel: 'a.md' })
    expect(hit.state.tab).toBe('files')
    expect(hit.state.previewRef).toBeNull()
    expect(hit.effects.map((e) => e.kind)).toEqual(['clear-saved-preview', 'save-tab'])
  })
})

describe('takeover request action', () => {
  it('same-root request opens immediately and marks handled', () => {
    const st = initialPanelState('A', '/ws', '/ws', 'files')
    const t = panelReducer(st, { type: 'TAKEOVER_REQUEST', request: { sessionId: 'A', root: '/ws', rel: 'b.ts', name: 'b.ts', seq: 5 }, sessionId: 'A', root: '/ws' })
    expect(t.state.tab).toBe('preview')
    expect(t.state.handledOpenSeq).toBe(5)
    expect(t.state.followSessionRoot).toBe(false)
    expect(t.effects[0]).toMatchObject({ kind: 'open-pending' })
  })

  it('cross-root request switches root+tab without marking handled', () => {
    const st = initialPanelState('A', '/ws', '/ws', 'files')
    const t = panelReducer(st, { type: 'TAKEOVER_REQUEST', request: { sessionId: 'A', root: '/tmp', rel: 'b.ts', name: 'b.ts', seq: 7 }, sessionId: 'A', root: '/ws' })
    expect(t.state.root).toBe('/tmp')
    expect(t.state.tab).toBe('preview')
    expect(t.state.followSessionRoot).toBe(false)
    expect(t.state.handledOpenSeq).toBe(0) // 未标已处理,等根切换后 pending 分支打开
    expect(t.effects.map((e) => e.kind)).toEqual(['save-tab'])
  })

  it('stale seq is ignored', () => {
    const st = { ...initialPanelState('A', '/ws', '/ws', 'files'), handledOpenSeq: 10 }
    const t = panelReducer(st, { type: 'TAKEOVER_REQUEST', request: { sessionId: 'A', root: '/ws', rel: 'b.ts', name: 'b.ts', seq: 3 }, sessionId: 'A', root: '/ws' })
    expect(t.state).toBe(st)
    expect(t.effects).toEqual([])
  })

  it('request belonging to another session is ignored', () => {
    const st = initialPanelState('B', '/ws', '/ws', 'files')
    const t = panelReducer(st, { type: 'TAKEOVER_REQUEST', request: { sessionId: 'A', root: '/ws', rel: 'a.md', name: 'a.md', seq: 5 }, sessionId: 'B', root: '/ws' })
    expect(t.state).toBe(st)
    expect(t.effects).toEqual([])
  })
})

describe('follow cwd + persist snapshot', () => {
  it('FOLLOW_CWD moves root only when following', () => {
    const following = initialPanelState('A', '/ws', '/ws', 'files')
    expect(panelReducer(following, { type: 'FOLLOW_CWD', root: '/ws2' }).state.root).toBe('/ws2')
    const notFollowing = { ...following, followSessionRoot: false }
    expect(panelReducer(notFollowing, { type: 'FOLLOW_CWD', root: '/ws2' }).state.root).toBe('/ws')
  })

  it('snapshotForPersist reflects leaving session state', () => {
    const st = panelReducer(initialPanelState('A', '/ws', '/ws', 'files'), {
      type: 'OPEN_PREVIEW', entry: entry('/ws', 'a.md', 'a.md'), previewRoot: '/ws', sessionId: 'A', root: '/ws',
    }).state
    expect(snapshotForPersist(st)).toEqual({
      sessionId: 'A', root: '/ws',
      preview: { root: '/ws', rel: 'a.md', name: 'a.md', size: 10 },
      tab: 'preview',
    })
  })

  it('SET_TAB records the intent for the target session (not previous render)', () => {
    const st = initialPanelState('A', '/ws', '/ws', 'preview')
    const t = panelReducer(st, { type: 'SET_TAB', tab: 'files', sessionId: 'A', root: '/ws' })
    expect(t.state.tab).toBe('files')
    expect(t.effects).toEqual([{ kind: 'save-tab', sessionId: 'A', root: '/ws', tab: 'files' }])
  })
})
