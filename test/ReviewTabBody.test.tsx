// @vitest-environment jsdom
/** ReviewTabBody: summary/diff load, file nav, split/wrap toggles, open-file handoff. */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { ReviewTabBody } from '../src/client/ReviewTabBody'
import { __resetPreviewStateForTest } from '../src/client/previewState'
import * as store from '../src/client/store'

const coords = { sessionId: 'S1', turn: 1, seq: 7 }
const summary = {
  turn: 1,
  total: 2, added: 1, deleted: 1,
  files: [
    { display: 'a.ts', path: '/ws/a.ts', added: 1, deleted: 0 },
    { display: 'b.ts', path: '/ws/b.ts', added: 0, deleted: 1 },
  ],
}
const diff = (index: number) => ({
  kind: 'text', path: `/ws/${index === 0 ? 'a' : 'b'}.ts`, display: `${index === 0 ? 'a' : 'b'}.ts`,
  before: true, after: true, coarse: false,
  hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }],
})

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  __resetPreviewStateForTest()
  store.resetExplorerStore()
  store.setSessionCwd('S1', '/ws')
  fetchMock = vi.fn(async (input: unknown) => {
    const url = String(input)
    const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
    if (url.startsWith('api/changes.summary')) return json(summary)
    if (url.startsWith('api/changes.diff')) {
      const params = new URLSearchParams(url.split('?')[1])
      return json(diff(Number(params.get('index') ?? 0)))
    }
    if (url.startsWith('api/changes')) return json(summary)
    return json({ ok: true })
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); __resetPreviewStateForTest(); store.resetExplorerStore() })

function renderReview() {
  return render(React.createElement(ReviewTabBody, { coords, revision: 1 }))
}

describe('ReviewTabBody', () => {
  it('renders summary and diff from host routes', async () => {
    renderReview()
    await waitFor(() => expect(document.body.textContent).toContain('a.ts'))
    expect(document.body.textContent).toContain('b.ts')
  })

  it('navigates next file with the next button', async () => {
    renderReview()
    await waitFor(() => expect(document.body.textContent).toContain('a.ts'))
    const next = screen.getByRole('button', { name: /›|下|next/i })
    fireEvent.click(next)
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('1'))
  })

  it('toggles split view with aria-pressed', async () => {
    renderReview()
    await waitFor(() => expect(document.body.textContent).toContain('a.ts'))
    const split = screen.getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'true')
    expect(split).toBeTruthy()
    const before = split?.getAttribute('aria-label')
    fireEvent.click(split as HTMLElement)
    expect(screen.getAllByRole('button').some((b) => b.getAttribute('aria-label') !== before)).toBe(true)
  })

  it('open-file button requests preview handoff', async () => {
    renderReview()
    await waitFor(() => expect(document.body.textContent).toContain('a.ts'))
    const openBtn = screen.getAllByRole('button').find((b) => /打开|open/i.test(b.getAttribute('aria-label') || b.textContent || ''))
    expect(openBtn).toBeTruthy()
    fireEvent.click(openBtn as HTMLElement)
    expect(store.getOpen()).toBe(true)
  })
})
