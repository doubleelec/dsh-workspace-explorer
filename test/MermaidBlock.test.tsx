// @vitest-environment jsdom
/** MermaidBlock: idle source, success controls, zoom overlay, failure/retry. */
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { MermaidBlock } from '../src/client/MermaidBlock'
import * as mermaidMod from '../src/client/mermaid'

let rafQueue: Array<FrameRequestCallback>
const origRAF = globalThis.requestAnimationFrame
const origCAF = globalThis.cancelAnimationFrame
beforeEach(() => {
  rafQueue = []
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => { rafQueue.push(cb); return rafQueue.length }) as typeof requestAnimationFrame
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame
  const orig = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 100, top: 0, left: 0, bottom: 100, right: 100, x: 0, y: 0, toJSON: () => '' }) as DOMRect
  ;(globalThis as unknown as { __origRect: typeof orig }).__origRect = orig
})
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  globalThis.requestAnimationFrame = origRAF
  globalThis.cancelAnimationFrame = origCAF
  HTMLElement.prototype.getBoundingClientRect = (globalThis as unknown as { __origRect: typeof HTMLElement.prototype.getBoundingClientRect }).__origRect
})

function flushRaf() {
  const q = rafQueue.splice(0)
  act(() => { q.forEach((cb) => cb(0)) })
}

describe('MermaidBlock', () => {
  it('shows source in idle state', () => {
    render(React.createElement(MermaidBlock, { code: 'graph TD; A-->B', idKey: 'k1' }))
    expect(screen.getByText(/A-->B/)).toBeTruthy()
  })

  it('renders on success and exposes zoom button', async () => {
    const run = vi.fn(async () => {})
    vi.spyOn(mermaidMod, 'loadMermaid').mockResolvedValue({ run } as never)
    render(React.createElement(MermaidBlock, { code: 'graph TD; A-->B', idKey: 'k2' }))
    // Pump RAF frames until api.run fires (loadMermaid → fonts → 2 RAF → gate)
    for (let i = 0; i < 20 && run.mock.calls.length === 0; i++) {
      flushRaf()
      await Promise.resolve()
    }
    expect(run).toHaveBeenCalled()
    await waitFor(() => {
      const zoomBtn = screen.getAllByRole('button').find((b) => /放大|Zoom/.test(b.textContent || ''))
      expect(zoomBtn).toBeTruthy()
    })
  })

  it('zoom opens overlay', async () => {
    const run = vi.fn(async () => {})
    vi.spyOn(mermaidMod, 'loadMermaid').mockResolvedValue({ run } as never)
    render(React.createElement(MermaidBlock, { code: 'graph TD; A-->B', idKey: 'k3' }))
    for (let i = 0; i < 20 && run.mock.calls.length === 0; i++) {
      flushRaf()
      await Promise.resolve()
    }
    expect(run).toHaveBeenCalled()
    await waitFor(() => {
      const zoomBtn = screen.getAllByRole('button').find((b) => /放大|Zoom/.test(b.textContent || ''))
      fireEvent.click(zoomBtn as HTMLElement)
    })
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('failure shows error and retry button', async () => {
    vi.spyOn(mermaidMod, 'loadMermaid').mockRejectedValue(new Error('cdn down'))
    render(React.createElement(MermaidBlock, { code: 'graph TD; A-->B', idKey: 'k4' }))
    await waitFor(() => expect(document.body.textContent).toContain('cdn down'))
    const retry = screen.getAllByRole('button').find((b) => /重试|Retry/.test(b.textContent || ''))
    expect(retry).toBeTruthy()
  })
})
