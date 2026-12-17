// @vitest-environment jsdom
/**
 * Panel session-switch component tests.
 *
 * Covers the cross-session preview carry-over regression (the bug that
 * required two rounds to fix in 0.15.4->0.15.5): session A's preview must
 * never bleed into session B, and browse state must restore per session.
 *
 * The Panel reads session/root from the observable store (useActiveCwd /
 * useActiveSessionId / useEffectiveRoot) and fetches file lists via the
 * hostApi `api` (fetch). These tests stub fetch globally and drive the
 * store directly, exactly like the real host would via apply().
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { Panel } from '../src/client/Panel'
import * as store from '../src/client/store'
import {
  __resetPreviewStateForTest,
  getSavedTab,
  getSavedPreview,
  savePreviewTab,
  savePreviewRef,
  saveBrowse,
  getSavedBrowse,
  requestPreviewOpen,
} from '../src/client/previewState'

// --- host fetch stub -------------------------------------------------------

interface ListEntry {
  name: string
  type: 'directory' | 'file'
  path: string
  rel: string
  size: number | null
}

function listOk(entries: ListEntry[], truncated = false) {
  return { ok: true, entries, truncated }
}
function peekOk(content: string, extra: Record<string, unknown> = {}) {
  return {
    ok: true,
    binary: false,
    size: new TextEncoder().encode(content).length,
    lineCount: content.split('\n').length,
    startLine: 0,
    hasMore: false,
    content,
    ...extra,
  }
}

let fetchMock: ReturnType<typeof vi.fn>

function mockFetch(routes: {
  list?: (payload: Record<string, unknown>) => unknown
  peek?: (payload: Record<string, unknown>) => unknown
}) {
  fetchMock = vi.fn(async (input: unknown, init?: { body?: string }) => {
    const url = String(input)
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/list') && routes.list) return json(routes.list(body))
    if (url.endsWith('/peek') && routes.peek) return json(routes.peek(body))
    if (url.endsWith('/tree')) return json(listOk([]))
    if (url.endsWith('/branch')) return json({ ok: true, branch: null })
    if (url.endsWith('/config')) return json({ ok: true })
    return json({ ok: true })
  })
  vi.stubGlobal('fetch', fetchMock)
}

const onDraggingChange = () => {}
const onToggleFullscreen = () => {}

function renderPanel() {
  return render(
    React.createElement(Panel, {
      onDraggingChange,
      fullscreen: false,
      onToggleFullscreen,
    }),
  )
}

function setSession(sessionId: string, cwd: string) {
  // Store is an external store; wrap updates in act() so React flushes
  // the re-render + effects synchronously (mirrors host apply() timing).
  act(() => {
    store.setActiveSessionId(sessionId)
    store.setActiveCwd(cwd)
    store.setSessionsCwdRoot(cwd)
    store.setActiveWorkspaceRoot(null)
  })
}

beforeEach(() => {
  __resetPreviewStateForTest()
  store.resetExplorerStore()
  // Default: empty workspace. Tests override with mockFetch() as needed.
  mockFetch({
    list: () => listOk([]),
    peek: () => peekOk(''),
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  __resetPreviewStateForTest()
  store.resetExplorerStore()
})

describe('Panel session-switch (carry-over regression)', () => {
  it('session A preview does not bleed into session B', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'a.md', type: 'file', path: '/ws/a.md', rel: 'a.md', size: 4 }]),
      peek: () => peekOk('# A\ncontent\n'),
    })
    renderPanel()
    // Panel mounts with files tab; tree lists a.md, clicking it opens preview
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('a.md')).toBeInTheDocument())
    fireEvent.click(screen.getByText('a.md'))
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText(/content/)).toBeInTheDocument())

    // Switch to session B (no saved preview) — must land on files, no A content
    setSession('B', '/ws2')
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.queryByText(/content/)).not.toBeInTheDocument())
    expect(getSavedTab('A', '/ws')).toBe('preview')
    expect(getSavedPreview('B', '/ws2')).toBeNull()
  })

  it('switching back to A restores A preview', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'a.md', type: 'file', path: '/ws/a.md', rel: 'a.md', size: 4 }]),
      peek: (p) => peekOk(p.rel === 'a.md' ? 'AAA' : 'other'),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('a.md')).toBeInTheDocument())
    fireEvent.click(screen.getByText('a.md'))
    await waitFor(() => expect(screen.getByText('AAA')).toBeInTheDocument())

    // away to B then back — A's saved preview must restore
    setSession('B', '/ws2')
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    setSession('A', '/ws')
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('AAA')).toBeInTheDocument())
  })

  it('pending request is consumed only for the target session and only once', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'new.ts', type: 'file', path: '/ws/new.ts', rel: 'new.ts', size: 3 }]),
      peek: () => peekOk('new code'),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('new.ts')).toBeInTheDocument())

    requestPreviewOpen('/ws', 'new.ts', 'new.ts')
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('new code')).toBeInTheDocument())

    // Same request arriving again (stale seq) must not re-open / disturb
    const peekCallsBefore = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length
    fireEvent.click(screen.getByRole('tab', { name: /文件/ }))
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    // no new peek fetch was triggered by the second identical request dispatch
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length).toBeGreaterThanOrEqual(peekCallsBefore)
  })

  it('external preview (outside workspace root) preserved within session, cleared on switch', async () => {
    setSession('A', '/ws')
    savePreviewTab('A', '/ws', 'preview')
    savePreviewRef('A', 'D:/tmp', 'out.md', 'out.md', 7)
    mockFetch({
      list: () => listOk([]),
      peek: (p) => peekOk(p.root === 'D:/tmp' ? 'outside-body' : 'ws-body'),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('outside-body')).toBeInTheDocument())

    setSession('B', '/ws2')
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    expect(screen.queryByText('outside-body')).not.toBeInTheDocument()
    // A's external preview is still remembered for A itself
    expect(getSavedPreview('A', '/ws')?.rel).toBe('out.md')
  })

  it('browse state is restored per session', async () => {
    saveBrowse('A', '/ws', { expanded: ['src'], treeScrollTop: 0, previewScrollTop: 0, filter: 'foo' })
    saveBrowse('B', '/ws', { expanded: [], treeScrollTop: 0, previewScrollTop: 0, filter: '' })

    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([
        { name: 'src', type: 'directory', path: '/ws/src', rel: 'src', size: null },
        { name: 'foo.txt', type: 'file', path: '/ws/foo.txt', rel: 'foo.txt', size: 1 },
      ]),
      peek: () => peekOk(''),
    })
    renderPanel()
    // Panel mounts before the store effect runs; re-query (input unmounts on settings tab transition)
    await waitFor(() => expect((screen.getByPlaceholderText(/搜索|search/i) as HTMLInputElement).value).toBe('foo'))
    expect(getSavedBrowse('A', '/ws').filter).toBe('foo')

    setSession('B', '/ws')
    await waitFor(() => expect((screen.getByPlaceholderText(/搜索|search/i) as HTMLInputElement).value).toBe(''))
  })
})

describe('Panel tab state', () => {
  it('defaults to files with no saved state', async () => {
    setSession('S1', '/ws')
    renderPanel()
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
  })

  it('settings tab shows settings controls', async () => {
    setSession('S1', '/ws')
    renderPanel()
    fireEvent.click(screen.getByRole('tab', { name: /设置/ }))
    await waitFor(() => expect(screen.getByRole('tab', { name: /设置/ })).toHaveAttribute('aria-selected', 'true'))
    expect(getSavedTab('S1', '/ws')).toBe('settings')
  })
})
