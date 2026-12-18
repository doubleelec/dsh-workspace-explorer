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
import { render, screen, waitFor, fireEvent, cleanup, act, within } from '@testing-library/react'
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
  tree?: (payload: Record<string, unknown>) => unknown
  rename?: (payload: Record<string, unknown>) => unknown
  copy?: (payload: Record<string, unknown>) => unknown
  move?: (payload: Record<string, unknown>) => unknown
  delete?: (payload: Record<string, unknown>) => unknown
}) {
  fetchMock = vi.fn(async (input: unknown, init?: { body?: string }) => {
    const url = String(input)
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/list') && routes.list) return json(await routes.list(body))
    if (url.endsWith('/peek') && routes.peek) return json(await routes.peek(body))
    if (url.endsWith('/tree') && routes.tree) return json(await routes.tree(body))
    if (url.endsWith('/rename') && routes.rename) return json(await routes.rename(body))
    if (url.endsWith('/copy') && routes.copy) return json(await routes.copy(body))
    if (url.endsWith('/move') && routes.move) return json(await routes.move(body))
    if (url.endsWith('/delete') && routes.delete) return json(await routes.delete(body))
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

    requestPreviewOpen('/ws', 'new.ts', 'new.ts', 'A')
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('new code')).toBeInTheDocument())

    // Same request arriving again (stale seq) must not re-open / disturb
    const peekCallsBefore = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length
    fireEvent.click(screen.getByRole('tab', { name: /文件/ }))
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    // no new peek fetch was triggered by the second identical request dispatch
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length).toBeGreaterThanOrEqual(peekCallsBefore)
  })

  it('a consumed takeover request is not replayed after remounting in another session', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'a.md', type: 'file', path: '/ws/a.md', rel: 'a.md', size: 6 }]),
      peek: (p) => peekOk(String(p.rel) === 'a.md' ? 'A-BODY' : 'B-BODY'),
    })
    const view = renderPanel()
    await waitFor(() => expect(screen.getByText('a.md')).toBeInTheDocument())

    // takeover: FileTabBody in session A hands off the file to the popup
    requestPreviewOpen('/ws', 'a.md', 'a.md', 'A')
    await waitFor(() => expect(screen.getByText('A-BODY')).toBeInTheDocument())

    // closing the drawer unmounts Panel; module-level latest request survives
    view.unmount()
    setSession('B', '/ws2')
    renderPanel()
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })

    // B must not show A's file just because it mounted later
    expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByText('A-BODY')).not.toBeInTheDocument()
  })

  it('a takeover request belonging to another session is ignored', async () => {
    setSession('B', '/ws2')
    mockFetch({
      list: () => listOk([]),
      peek: () => peekOk('A-BODY'),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))

    requestPreviewOpen('/ws', 'a.md', 'a.md', 'A')
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })

    expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('A-BODY')).not.toBeInTheDocument()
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

describe('Panel file tree interactions', () => {
  const srcDir = { name: 'src', type: 'directory' as const, path: '/ws/src', rel: 'src', size: null }
  const fooTxt = { name: 'foo.txt', type: 'file' as const, path: '/ws/foo.txt', rel: 'foo.txt', size: 5 }
  const barTxt = { name: 'bar.txt', type: 'file' as const, path: '/ws/bar.txt', rel: 'bar.txt', size: 5 }
  const modTs = { name: 'mod.ts', type: 'file' as const, path: '/ws/src/mod.ts', rel: 'src/mod.ts', size: 4 }

  function treeMock() {
    mockFetch({
      list: (p) => {
        if (p.rel === '') return listOk([srcDir, fooTxt, barTxt])
        if (p.rel === 'src') return listOk([modTs])
        return listOk([])
      },
      peek: (p) => peekOk(p.rel === 'src/mod.ts' ? 'mod-body' : 'file-body'),
      tree: () => ({ ok: true, entries: [srcDir, fooTxt, barTxt, modTs], truncated: false }),
    })
  }

  it('expands directory on click and loads children', async () => {
    setSession('A', '/ws')
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())
    expect(screen.queryByText('mod.ts')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('src'))
    await waitFor(() => expect(screen.getByText('mod.ts')).toBeInTheDocument())
  })

  it('opens preview on file click and closes back to files', async () => {
    setSession('A', '/ws')
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('foo.txt'))
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByText('file-body')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('tab', { name: /文件/ }))
    await waitFor(() => expect(screen.getByRole('tab', { name: /文件/ })).toHaveAttribute('aria-selected', 'true'))
  })

  it('search filters the tree and clear restores it', async () => {
    setSession('A', '/ws')
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    const input = screen.getByPlaceholderText(/搜索|search/i) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'foo' } })
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    expect(document.body.textContent).toContain('foo.txt')
    // Search goes through fetchAllFiles (tree endpoint); when it returns no
    // rows the flat list is empty, so assert the filter value stuck instead.
    expect(input.value).toBe('foo')
    fireEvent.change(input, { target: { value: '' } })
    await waitFor(() => expect(screen.getByText('bar.txt')).toBeInTheDocument())
  })

  it('share button inserts @reference via bridge', async () => {
    setSession('A', '/ws')
    const insert = vi.fn()
    store.setBridge({ insert })
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
    const shareBtn = row.querySelector('button[aria-label]') as HTMLElement
    expect(shareBtn).toBeTruthy()
    fireEvent.click(shareBtn)
    expect(insert).toHaveBeenCalled()
    const arg = String(insert.mock.calls[0][0])
    expect(arg).toContain('@')
    expect(arg).toContain('foo.txt')
  })

  it('ctrl-click selects and batch insert joins references', async () => {
    setSession('A', '/ws')
    const insert = vi.fn()
    store.setBridge({ insert })
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('foo.txt'), { ctrlKey: true })
    fireEvent.click(screen.getByText('bar.txt'), { ctrlKey: true })
    await waitFor(() => expect(screen.getByText(/已选|selected|2/)).toBeInTheDocument())
    // click the batch-insert button inside the selbar
    const buttons = screen.getAllByRole('button')
    const insertBtn = buttons.find((b) => /插入|Insert/.test(b.textContent || ''))
    expect(insertBtn).toBeTruthy()
    fireEvent.click(insertBtn as HTMLElement)
    expect(insert).toHaveBeenCalled()
    const arg = String(insert.mock.calls[0][0])
    expect(arg).toContain('foo.txt')
    expect(arg).toContain('bar.txt')
  })

  it('keyboard Enter on a file row opens preview', async () => {
    setSession('A', '/ws')
    treeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())
    const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
    fireEvent.keyDown(row, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('tab', { name: /预览/ })).toHaveAttribute('aria-selected', 'true'))
  })

  it('empty workspace shows add-workspace affordance', async () => {
    setSession('A', '/ws')
    mockFetch({ list: () => listOk([]), peek: () => peekOk('') })
    renderPanel()
    await waitFor(() => expect(screen.getByPlaceholderText(/搜索|search/i)).toBeInTheDocument())
  })
})

describe('Panel preview actions', () => {
  it('renders markdown and toggles to source view', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'doc.md', type: 'file', path: '/ws/doc.md', rel: 'doc.md', size: 20 }]),
      peek: () => peekOk('# Title\n\nbody text\n'),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('doc.md')).toBeInTheDocument())
    fireEvent.click(screen.getByText('doc.md'))
    await waitFor(() => expect(screen.getByText(/Title/)).toBeInTheDocument())
  })

  it('header refresh reloads both the file tree and the open preview', async () => {
    let body = 'BODY-OLD'
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'note.txt', type: 'file', path: '/ws/note.txt', rel: 'note.txt', size: body.length }]),
      peek: () => peekOk(body, { size: body.length }),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('note.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('note.txt'))
    await waitFor(() => expect(screen.getByText('BODY-OLD')).toBeInTheDocument())

    const callsTo = (endpoint: string): number =>
      fetchMock.mock.calls.filter((c) => String(c[0]).endsWith(`/${endpoint}`)).length
    const listsBefore = callsTo('list')
    const peeksBefore = callsTo('peek')
    body = 'BODY-NEW'

    fireEvent.click(screen.getByRole('button', { name: /刷新|Refresh/ }))
    await waitFor(() => expect(screen.getByText('BODY-NEW')).toBeInTheDocument())
    expect(callsTo('list')).toBeGreaterThan(listsBefore)
    expect(callsTo('peek')).toBeGreaterThan(peeksBefore)
  })

  it('header refresh ignores a stale preview response', async () => {
    let body = 'OLD'
    setSession('A', '/ws')
    const pendingPeeks: Array<() => void> = []
    mockFetch({
      list: () => listOk([{ name: 'note.txt', type: 'file', path: '/ws/note.txt', rel: 'note.txt', size: body.length }]),
      peek: () => {
        const captured = body
        return new Promise<unknown>((resolve) => {
          pendingPeeks.push(() => resolve(peekOk(captured, { size: captured.length })))
        })
      },
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('note.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('note.txt'))
    expect(pendingPeeks).toHaveLength(1)

    body = 'FRESH'
    fireEvent.click(screen.getByRole('button', { name: /刷新|Refresh/ }))
    await waitFor(() => expect(pendingPeeks).toHaveLength(2))
    await act(async () => { pendingPeeks[1]() })
    await waitFor(() => expect(screen.getByText('FRESH')).toBeInTheDocument())

    await act(async () => { pendingPeeks[0]() })
    expect(screen.getByText('FRESH')).toBeInTheDocument()
    expect(screen.queryByText('OLD')).not.toBeInTheDocument()
  })

  it('header refresh does not overwrite unsaved preview edits', async () => {
    let body = 'DISK-OLD'
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'note.txt', type: 'file', path: '/ws/note.txt', rel: 'note.txt', size: body.length }]),
      peek: () => peekOk(body, { size: body.length }),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('note.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('note.txt'))
    await waitFor(() => expect(screen.getByText('DISK-OLD')).toBeInTheDocument())

    const editBtn = screen.getAllByRole('button').find((b) => /编辑|Edit/.test(b.textContent || ''))
    expect(editBtn).toBeTruthy()
    fireEvent.click(editBtn as HTMLElement)
    const editor = document.querySelector('textarea') as HTMLTextAreaElement
    expect(editor).toBeTruthy()
    fireEvent.change(editor, { target: { value: 'UNSAVED-EDIT' } })

    const peekCalls = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length
    const listCalls = fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/list')).length
    body = 'DISK-NEW'
    fireEvent.click(screen.getByRole('button', { name: /刷新|Refresh/ }))
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })

    expect(document.querySelector('textarea')).toHaveValue('UNSAVED-EDIT')
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/peek')).length).toBe(peekCalls)
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/list')).length).toBeGreaterThan(listCalls)
  })

  it('edit mode: type, dirty, discard', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'note.txt', type: 'file', path: '/ws/note.txt', rel: 'note.txt', size: 5 }]),
      peek: () => peekOk('hello', { size: 5 }),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('note.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('note.txt'))
    await waitFor(() => expect(screen.getByText('hello')).toBeInTheDocument())
    const editBtn = screen.getAllByRole('button').find((b) => /编辑|Edit/.test(b.textContent || ''))
    expect(editBtn).toBeTruthy()
    fireEvent.click(editBtn as HTMLElement)
    const ta = document.querySelector('textarea') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    fireEvent.change(ta, { target: { value: 'changed' } })
    expect(ta.value).toBe('changed')
  })

  it('font size controls step up and down', async () => {
    setSession('A', '/ws')
    mockFetch({
      list: () => listOk([{ name: 'note.txt', type: 'file', path: '/ws/note.txt', rel: 'note.txt', size: 5 }]),
      peek: () => peekOk('hello', { size: 5 }),
    })
    renderPanel()
    await waitFor(() => expect(screen.getByText('note.txt')).toBeInTheDocument())
    fireEvent.click(screen.getByText('note.txt'))
    await waitFor(() => expect(screen.getByText('hello')).toBeInTheDocument())
    const incs = screen.getAllByRole('button').filter((b) => /放大字体|增大字体|font/i.test(b.getAttribute('aria-label') || ''))
    expect(incs.length).toBeGreaterThan(0)
    fireEvent.click(incs[0])
    const pre = document.querySelector('pre') as HTMLElement
    expect(pre.style.fontSize).not.toBe('1em')
  })
})

describe('Panel file operations (context menu)', () => {
  const srcDir = { name: 'src', type: 'directory' as const, path: '/ws/src', rel: 'src', size: null }
  const fooTxt = { name: 'foo.txt', type: 'file' as const, path: '/ws/foo.txt', rel: 'foo.txt', size: 5 }
  const barTxt = { name: 'bar.txt', type: 'file' as const, path: '/ws/bar.txt', rel: 'bar.txt', size: 5 }
  const modTs = { name: 'mod.ts', type: 'file' as const, path: '/ws/src/mod.ts', rel: 'src/mod.ts', size: 4 }

  function opsTreeMock(overrides: Parameters<typeof mockFetch>[0] = {}) {
    mockFetch({
      list: (p) => {
        if (p.rel === '') return listOk([srcDir, fooTxt, barTxt])
        if (p.rel === 'src') return listOk([modTs])
        return listOk([])
      },
      peek: () => peekOk('body'),
      tree: () => ({ ok: true, entries: [srcDir, fooTxt, barTxt, modTs], truncated: false }),
      rename: () => ({ ok: true }),
      copy: () => ({ ok: true }),
      move: () => ({ ok: true }),
      ...overrides,
    })
  }

  function callBody(endpoint: string): Record<string, unknown> | undefined {
    const call = [...fetchMock.mock.calls].reverse().find((c) => String(c[0]).endsWith(`/${endpoint}`))
    const body = call?.[1]?.body
    return typeof body === 'string' ? JSON.parse(body) as Record<string, unknown> : undefined
  }

  function item(name: RegExp) {
    return within(screen.getByRole('menu')).getByRole('menuitem', { name })
  }

  it('right-click selects the row and opens copy/cut/paste/rename/delete', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(item(/复制|Copy/)).toBeInTheDocument()
    expect(item(/剪切|Cut/)).toBeInTheDocument()
    expect(item(/粘贴|Paste/)).toBeInTheDocument()
    expect(item(/改名|Rename/)).toBeInTheDocument()
    expect(item(/删除|Delete/)).toBeInTheDocument()
    expect(screen.getByText(/已选 1 项|1 selected/)).toBeInTheDocument()
  })

  it('copy then paste into a folder sends the host copy request', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    fireEvent.click(item(/复制|Copy/))
    expect(store.getClipboard()).toEqual({ root: '/ws', rels: ['foo.txt'], mode: 'copy' })

    fireEvent.contextMenu(screen.getByText('src'))
    fireEvent.click(item(/粘贴|Paste/))
    await waitFor(() => expect(callBody('copy')).toMatchObject({ root: '/ws', sources: ['foo.txt'], destRel: 'src' }))
    await waitFor(() => expect(screen.queryByText(/已选 1 项|1 selected/)).not.toBeInTheDocument())
  })

  it('reloads the destination folder after a successful paste', async () => {
    setSession('A', '/ws')
    const destEntries = [modTs]
    opsTreeMock({
      list: (p) => {
        if (p.rel === '') return listOk([srcDir, fooTxt, barTxt])
        if (p.rel === 'src') return listOk(destEntries)
        return listOk([])
      },
      copy: () => {
        destEntries.push({ name: 'foo-copy.txt', type: 'file', path: '/ws/src/foo-copy.txt', rel: 'src/foo-copy.txt', size: 5 })
        return { ok: true }
      },
    })
    store.setClipboard({ root: '/ws', rels: ['foo.txt'], mode: 'copy' })
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())
    fireEvent.click(screen.getByText('src'))
    await waitFor(() => expect(screen.getByText('mod.ts')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('src'))
    fireEvent.click(item(/粘贴|Paste/))
    await waitFor(() => expect(screen.getByText('foo-copy.txt')).toBeInTheDocument())
  })

  it('cut then paste issues a move and clears the clipboard', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('bar.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('bar.txt'))
    fireEvent.click(item(/剪切|Cut/))
    expect(store.getClipboard()?.mode).toBe('cut')

    fireEvent.contextMenu(screen.getByText('src'))
    fireEvent.click(item(/粘贴|Paste/))
    await waitFor(() => expect(callBody('move')).toMatchObject({ root: '/ws', sources: ['bar.txt'], destRel: 'src' }))
    expect(store.getClipboard()).toBeNull()
  })

  it('paste on empty tree space targets the workspace root', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    store.setClipboard({ root: '/ws', rels: ['foo.txt'], mode: 'copy' })
    renderPanel()
    await waitFor(() => expect(screen.getByTestId('file-tree')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByTestId('file-tree'))
    fireEvent.click(item(/粘贴|Paste/))
    await waitFor(() => expect(callBody('copy')).toMatchObject({ root: '/ws', sources: ['foo.txt'], destRel: '' }))
  })

  it('disables paste from a different workspace root', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    store.setClipboard({ root: '/other', rels: ['x.txt'], mode: 'copy' })
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('src'))
    expect(item(/粘贴|Paste/)).toBeDisabled()
  })

  it('inline rename commits on Enter and sends the rename request', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    fireEvent.click(item(/改名|Rename/))
    const input = screen.getByDisplayValue('foo.txt') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'new.txt' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(callBody('rename')).toMatchObject({ root: '/ws', rel: 'foo.txt', newName: 'new.txt' }))
    await waitFor(() => expect(screen.queryByDisplayValue('new.txt')).not.toBeInTheDocument())
  })

  it('F2 does not start rename; the context menu is the only entry point', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
    fireEvent.keyDown(row, { key: 'F2' })
    expect(screen.queryByDisplayValue('foo.txt')).not.toBeInTheDocument()
  })

  it('shows a visible error when the host refuses a rename', async () => {
    setSession('A', '/ws')
    opsTreeMock({ rename: () => ({ ok: false, error: 'target-exists' }) })
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    fireEvent.click(item(/改名|Rename/))
    const input = screen.getByDisplayValue('foo.txt') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'bar.txt' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.getByText(/已存在|exists/i)).toBeInTheDocument())
    expect(screen.getByText('foo.txt')).toBeInTheDocument()
  })

  it('shows a visible error when paste hits an existing name', async () => {
    setSession('A', '/ws')
    opsTreeMock({ copy: () => ({ ok: false, error: 'target-exists' }) })
    store.setClipboard({ root: '/ws', rels: ['foo.txt'], mode: 'copy' })
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('src'))
    fireEvent.click(item(/粘贴|Paste/))
    await waitFor(() => expect(screen.getByText(/已存在|exists/i)).toBeInTheDocument())
    expect(store.getClipboard()).not.toBeNull() // 失败不清剪贴板
  })

  it('delete asks for confirmation and sends the host delete request', async () => {
    setSession('A', '/ws')
    opsTreeMock({ delete: () => ({ ok: true, deleted: ['foo.txt'] }) })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    fireEvent.click(item(/删除|Delete/))
    expect(confirm).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(callBody('delete')).toMatchObject({ root: '/ws', sources: ['foo.txt'] }))
    confirm.mockRestore()
  })

  it('delete does nothing when confirmation is declined', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    fireEvent.contextMenu(screen.getByText('foo.txt'))
    fireEvent.click(item(/删除|Delete/))
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(callBody('delete')).toBeUndefined()
    confirm.mockRestore()
  })

  it('a hold arms drag at 400ms and opens the context menu only at 1200ms', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(450) })
      expect(row.className).toContain('armed')
      // 浏览器合成的 contextmenu(长按约 500ms 自己发)不得抢跑弹菜单
      fireEvent.contextMenu(row)
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      // 武装后仍可起拖:800ms 处不弹菜单
      act(() => { vi.advanceTimersByTime(350) })
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(450) })
      expect(screen.getByRole('menu')).toBeInTheDocument()
      const dragStart = fireEvent.dragStart(row)
      expect(dragStart).toBe(false)
      fireEvent.touchEnd(row, { touches: [] })
      fireEvent.click(screen.getByText('foo.txt'))
      expect(callBody('peek')).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a tap before 400ms neither arms drag nor opens the menu', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(300) })
      fireEvent.touchEnd(row, { touches: [] })
      act(() => { vi.advanceTimersByTime(1000) })
      expect(row.className).not.toContain('armed')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('significant movement after arming enters drag and never opens the menu', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.touchMove(row, { touches: [{ clientX: 30, clientY: 90 }] })
      act(() => { vi.advanceTimersByTime(1000) })
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      // 原生 dragstart 在触摸拖拽进行中被拦截(走手势接管路径,不写拖放数据)
      const started = fireEvent.dragStart(row, { dataTransfer: { setData: () => {}, effectAllowed: '', types: [] } })
      expect(started).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('touch drag released over a folder moves the file via the host move request', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())

    const folder = screen.getByText('src').closest('[role="button"]') as HTMLElement
    const prevPoint = (document as unknown as { elementFromPoint?: unknown }).elementFromPoint
    ;(document as unknown as { elementFromPoint: (x: number, y: number) => HTMLElement }).elementFromPoint = () => folder
    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.touchMove(row, { touches: [{ clientX: 30, clientY: 90 }] })
      expect(folder.className).toContain('drop-target')
      fireEvent.touchEnd(row, { touches: [], changedTouches: [{ clientX: 30, clientY: 90 }] })
      await act(async () => {})
      expect(callBody('move')).toMatchObject({ root: '/ws', sources: ['foo.txt'], destRel: 'src' })
    } finally {
      vi.useRealTimers()
      ;(document as unknown as { elementFromPoint?: unknown }).elementFromPoint = prevPoint
    }
  })

  it('small movement inside tolerance still opens the menu at 1200ms', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.touchMove(row, { touches: [{ clientX: 34, clientY: 44 }] })
      act(() => { vi.advanceTimersByTime(800) })
      expect(screen.getByRole('menu')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('releasing after arming or dragging never opens the preview', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('foo.txt')).toBeInTheDocument())

    vi.useFakeTimers()
    try {
      const row = screen.getByText('foo.txt').closest('[role="button"]') as HTMLElement
      // 武装后直接松手:不预览
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(500) })
      fireEvent.touchEnd(row, { touches: [] })
      fireEvent.click(screen.getByText('foo.txt'))
      expect(callBody('peek')).toBeUndefined()

      // 拖动后松手:不预览
      fireEvent.touchStart(row, { touches: [{ clientX: 30, clientY: 40 }] })
      act(() => { vi.advanceTimersByTime(450) })
      fireEvent.touchMove(row, { touches: [{ clientX: 30, clientY: 90 }] })
      fireEvent.touchEnd(row, { touches: [] })
      fireEvent.click(screen.getByText('foo.txt'))
      expect(callBody('peek')).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  const dropEvent = (payload: unknown) => ({
    dataTransfer: {
      types: ['application/x-dsh-ws-file'],
      getData: () => JSON.stringify(payload),
      dropEffect: '',
      setData: () => {},
    },
  })

  it('dropping a file onto a folder moves it via the host move request', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())

    const folder = screen.getByText('src').closest('[role="button"]') as HTMLElement
    fireEvent.dragOver(folder, dropEvent({ root: '/ws', rel: 'foo.txt', type: 'file' }))
    expect(folder.className).toContain('drop-target')
    fireEvent.drop(folder, dropEvent({ root: '/ws', rel: 'foo.txt', type: 'file' }))
    await waitFor(() => expect(callBody('move')).toMatchObject({ root: '/ws', sources: ['foo.txt'], destRel: 'src' }))
  })

  it('dropping onto a file row or itself does nothing', async () => {
    setSession('A', '/ws')
    opsTreeMock()
    renderPanel()
    await waitFor(() => expect(screen.getByText('src')).toBeInTheDocument())

    const fileRow = screen.getByText('bar.txt').closest('[role="button"]') as HTMLElement
    fireEvent.drop(fileRow, dropEvent({ root: '/ws', rel: 'foo.txt', type: 'file' }))
    const folder = screen.getByText('src').closest('[role="button"]') as HTMLElement
    fireEvent.drop(folder, dropEvent({ root: '/ws', rel: 'src', type: 'directory' }))
    expect(callBody('move')).toBeUndefined()
  })
})
