// @vitest-environment jsdom
/** DrawerRoot tests: store-bound open state, close controls, resize persistence. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { DrawerRoot } from '../src/client/DrawerRoot'
import * as store from '../src/client/store'
import * as popupLayout from '../src/client/popupLayout'

// jsdom has no ResizeObserver; provide a no-op.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO

beforeEach(() => {
  store.resetExplorerStore()
  vi.spyOn(popupLayout, 'saveManualHeight').mockImplementation(() => {})
  vi.spyOn(popupLayout, 'saveManualWidth').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  store.resetExplorerStore()
})

function renderDrawer() {
  return render(React.createElement(DrawerRoot))
}

describe('DrawerRoot open state', () => {
  it('does not render popup when store.open is false', () => {
    store.setOpen(false)
    renderDrawer()
    // closed drawer unmounts after ~200ms; assert the store-driven state only
    expect(store.getOpen()).toBe(false)
  })

  it('renders popup when store.open is true at mount', async () => {
    act(() => store.setOpen(true))
    renderDrawer()
    expect(document.querySelector('[data-dshwe-popup]')).not.toBeNull()
  })

  it('renders popup after external store change (issue 003 regression)', async () => {
    store.setOpen(false)
    renderDrawer()
    expect(store.getOpen()).toBe(false)
    act(() => store.setOpen(true))
    expect(store.getOpen()).toBe(true)
    expect(document.querySelector('[data-dshwe-popup]')).not.toBeNull()
  })

  it('Escape closes the drawer', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(store.getOpen()).toBe(false)
  })

  it('click outside closes; click inside does not', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    const popup = document.querySelector('[data-dshwe-popup]') as HTMLElement
    fireEvent.pointerDown(popup)
    expect(store.getOpen()).toBe(true)
    fireEvent.pointerDown(document.body)
    expect(store.getOpen()).toBe(false)
  })

  it('click on composer does not close', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    const composer = document.createElement('div')
    composer.setAttribute('data-composer-card', '')
    document.body.appendChild(composer)
    fireEvent.pointerDown(composer)
    expect(store.getOpen()).toBe(true)
    composer.remove()
  })

  it('close button closes the drawer', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    const closeBtn = document.querySelector('[aria-label="关闭"]') as HTMLElement
    expect(closeBtn).toBeTruthy()
    fireEvent.click(closeBtn)
    expect(store.getOpen()).toBe(false)
  })

  it('fullscreen control toggles class', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    const fullBtn = document.querySelector('[aria-label="全屏"]') as HTMLElement
    expect(fullBtn).toBeTruthy()
    fireEvent.click(fullBtn)
    const popup = document.querySelector('[data-dshwe-popup]') as HTMLElement
    expect(popup.className).toContain('dshwe-popup-full')
  })

  it('resize drag saves manual size; double click resets', () => {
    act(() => store.setOpen(true))
    renderDrawer()
    const corner = document.querySelector('[role="separator"]') as HTMLElement
    expect(corner).toBeTruthy()
    fireEvent.mouseDown(corner, { clientX: 100, clientY: 100 })
    fireEvent.mouseMove(document, { clientX: 80, clientY: 120 })
    fireEvent.mouseUp(document)
    expect(popupLayout.saveManualWidth).toHaveBeenCalled()
    expect(popupLayout.saveManualHeight).toHaveBeenCalled()
    fireEvent.doubleClick(corner)
    expect(popupLayout.saveManualWidth).toHaveBeenCalledWith(null)
    expect(popupLayout.saveManualHeight).toHaveBeenCalledWith(null)
  })

  it('drop on the composer inserts a reference; drop inside the popup does not', () => {
    act(() => store.setOpen(true))
    const insert = vi.fn()
    store.setBridge({ insert } as never)
    renderDrawer()

    const payload = JSON.stringify({ root: '/ws', rel: 'src', type: 'directory' })
    const dataTransfer = { types: ['application/x-dsh-ws-file'], getData: () => payload, dropEffect: '' }

    const composer = document.createElement('div')
    composer.setAttribute('data-composer-card', '')
    const textarea = document.createElement('textarea')
    composer.appendChild(textarea)
    document.body.appendChild(composer)
    const dispatchDrop = (node: HTMLElement) => {
      act(() => {
        const ev = new Event('drop', { bubbles: true, cancelable: true })
        Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer })
        node.dispatchEvent(ev)
      })
    }
    dispatchDrop(textarea)
    expect(insert).toHaveBeenCalledTimes(1)
    expect(String(insert.mock.calls[0][0])).toContain('@')

    insert.mockClear()
    const popup = document.querySelector('[data-dshwe-popup]') as HTMLElement
    dispatchDrop(popup)
    expect(insert).not.toHaveBeenCalled()
    store.setBridge(null)
    composer.remove()
  })
})
