// @vitest-environment jsdom
/** SettingsView: switch/select callbacks, store defaults, reset propagation. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { SettingsView, SwitchRow, SelectRow } from '../src/client/SettingsView'
import * as store from '../src/client/store'

beforeEach(() => store.resetExplorerStore())
afterEach(() => { cleanup(); vi.restoreAllMocks(); store.resetExplorerStore() })

describe('SettingsView', () => {
  it('SwitchRow calls onChange with toggled value', () => {
    const onChange = vi.fn()
    render(React.createElement(SwitchRow, { label: 'noise', checked: false, onChange }))
    const sw = screen.getByRole('switch')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('SelectRow calls onChange with chosen value', () => {
    const onChange = vi.fn()
    render(React.createElement(SelectRow, {
      label: 'style', value: 'relative',
      options: [{ value: 'relative', label: 'Relative' }, { value: 'absolute', label: 'Absolute' }],
      onChange,
    }))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'absolute' } })
    expect(onChange).toHaveBeenCalledWith('absolute')
  })

  it('uses injected onChange/onReset props instead of store directly', () => {
    const onChange = vi.fn()
    const onReset = vi.fn()
    render(React.createElement(SettingsView, { onChange, onReset }))
    const switches = screen.getAllByRole('switch')
    fireEvent.click(switches[0])
    expect(onChange).toHaveBeenCalled()
    const resetBtn = screen.getAllByRole('button').find((b) => /恢复|restore/i.test(b.textContent || ''))
    expect(resetBtn).toBeTruthy()
    fireEvent.click(resetBtn as HTMLElement)
    expect(onReset).toHaveBeenCalled()
  })

  it('falls back to store when no props provided', () => {
    render(React.createElement(SettingsView))
    fireEvent.click(screen.getAllByRole('switch')[1]) // showSize
    expect(store.getCfg().showSize).toBe(false)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'absolute' } })
    expect(store.getCfg().refStyle).toBe('absolute')
    const resetBtn = screen.getAllByRole('button').find((b) => /恢复|restore/i.test(b.textContent || ''))
    fireEvent.click(resetBtn as HTMLElement)
    expect(store.getCfg().showSize).toBe(true)
    expect(store.getCfg().refStyle).toBe('relative')
  })

  it('shows version from package.json', () => {
    render(React.createElement(SettingsView))
    expect(document.body.textContent).toContain('0.16.0')
  })
})
