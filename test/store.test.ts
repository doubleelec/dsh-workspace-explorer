import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getStore, setStore, subscribe, resetExplorerStore,
  getCfg, setCfg, resetCfg,
  getOpen, setOpen,
  getBridge, setBridge,
  getActiveCwd, setActiveCwd,
  getActiveSessionId, setActiveSessionId,
  getActiveWorkspaceRoot, setActiveWorkspaceRoot,
  getSessionsCwdRoot, setSessionsCwdRoot,
  getSessionCwd, setSessionCwd,
  getFileCache, setFileCache,
  getClipboard, setClipboard, clearClipboard,
} from '../src/client/store'

beforeEach(() => {
  resetExplorerStore()
})

describe('subscribe/notify', () => {
  it('notifies listeners on state change', () => {
    const fn = vi.fn()
    const unsub = subscribe(fn)
    setOpen(true)
    expect(fn).toHaveBeenCalledTimes(1)
    unsub()
    setOpen(false)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('notifies via setStore', () => {
    const fn = vi.fn()
    const unsub = subscribe(fn)
    setStore({ open: true })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(getStore().open).toBe(true)
    unsub()
  })
})

describe('cfg', () => {
  it('defaults', () => {
    expect(getCfg()).toEqual({ hideNoise: true, showSize: true, refStyle: 'relative', width: 384, takeover: true, autoRefresh: true })
  })

  it('setCfg patches', () => {
    setCfg({ hideNoise: false, width: 500 })
    expect(getCfg().hideNoise).toBe(false)
    expect(getCfg().width).toBe(500)
    expect(getCfg().showSize).toBe(true)
  })

  it('resetCfg restores defaults', () => {
    setCfg({ hideNoise: false })
    resetCfg()
    expect(getCfg().hideNoise).toBe(true)
  })
})

describe('open/bridge', () => {
  it('open defaults false and toggles', () => {
    expect(getOpen()).toBe(false)
    setOpen(true)
    expect(getOpen()).toBe(true)
  })

  it('bridge set/get', () => {
    expect(getBridge()).toBeNull()
    const b = { insert: () => {} }
    setBridge(b)
    expect(getBridge()).toBe(b)
    setBridge(null)
    expect(getBridge()).toBeNull()
  })
})

describe('activeCwd / activeSessionId', () => {
  it('defaults null', () => {
    expect(getActiveCwd()).toBeNull()
    expect(getActiveSessionId()).toBeNull()
  })

  it('set and dedupe (no notify on same value for cwd)', () => {
    const fn = vi.fn()
    const unsub = subscribe(fn)
    setActiveCwd('D:/x')
    expect(fn).toHaveBeenCalledTimes(1)
    setActiveCwd('D:/x')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(getActiveCwd()).toBe('D:/x')
    unsub()
  })

  it('setActiveSessionId dedupe', () => {
    const fn = vi.fn()
    const unsub = subscribe(fn)
    setActiveSessionId('s1')
    setActiveSessionId('s1')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(getActiveSessionId()).toBe('s1')
    unsub()
  })
})

describe('roots', () => {
  it('activeWorkspaceRoot / sessionsCwdRoot', () => {
    expect(getActiveWorkspaceRoot()).toBeNull()
    setActiveWorkspaceRoot('D:/ws')
    expect(getActiveWorkspaceRoot()).toBe('D:/ws')
    setSessionsCwdRoot('D:/other')
    expect(getSessionsCwdRoot()).toBe('D:/other')
  })
})

describe('sessionCwds', () => {
  it('set/get/delete with change reporting', () => {
    expect(getSessionCwd('a')).toBeNull()
    expect(setSessionCwd('a', 'D:/a')).toBe(true)
    expect(getSessionCwd('a')).toBe('D:/a')
    expect(setSessionCwd('a', 'D:/a')).toBe(false) // unchanged
    expect(setSessionCwd('a', 'D:/b')).toBe(true)
    expect(getSessionCwd('a')).toBe('D:/b')
    expect(setSessionCwd('a', null)).toBe(true)
    expect(getSessionCwd('a')).toBeNull()
    expect(setSessionCwd('a', null)).toBe(false)
  })

  it('map is copied (immutability for useSyncExternalStore)', () => {
    setSessionCwd('a', 'D:/a')
    const before = getStore().sessionCwds
    setSessionCwd('b', 'D:/b')
    expect(getStore().sessionCwds).not.toBe(before)
    // original map unchanged
    expect(before.has('b')).toBe(false)
  })
})

describe('fileCache', () => {
  it('defaults empty', () => {
    expect(getFileCache()).toEqual({ root: null, files: [], promise: null })
  })

  it('setFileCache patches', () => {
    setFileCache({ root: 'D:/x', files: [{ rel: 'a.ts', name: 'a.ts', type: 'file', path: 'D:/x/a.ts' }] })
    expect(getFileCache().root).toBe('D:/x')
    expect(getFileCache().files).toHaveLength(1)
    expect(getFileCache().promise).toBeNull()
  })
})

describe('file clipboard', () => {
  it('starts empty', () => {
    expect(getClipboard()).toBeNull()
  })

  it('stores the workspace root, relative paths and mode', () => {
    setClipboard({ root: 'D:/ws', rels: ['a.txt', 'src/b.ts'], mode: 'cut' })
    expect(getClipboard()).toEqual({ root: 'D:/ws', rels: ['a.txt', 'src/b.ts'], mode: 'cut' })
    clearClipboard()
    expect(getClipboard()).toBeNull()
  })

  it('notifies subscribers once per change', () => {
    const fn = vi.fn()
    const unsub = subscribe(fn)
    setClipboard({ root: 'D:/ws', rels: ['a.txt'], mode: 'copy' })
    expect(fn).toHaveBeenCalledTimes(1)
    clearClipboard()
    expect(fn).toHaveBeenCalledTimes(2)
    unsub()
  })

  it('resetExplorerStore clears the clipboard', () => {
    setClipboard({ root: 'D:/ws', rels: ['a.txt'], mode: 'copy' })
    resetExplorerStore()
    expect(getClipboard()).toBeNull()
  })
})

describe('resetExplorerStore', () => {
  it('restores all defaults and notifies', () => {
    setOpen(true)
    setActiveCwd('D:/x')
    setSessionCwd('a', 'D:/a')
    const fn = vi.fn()
    const unsub = subscribe(fn)
    resetExplorerStore()
    expect(fn).toHaveBeenCalled()
    expect(getOpen()).toBe(false)
    expect(getActiveCwd()).toBeNull()
    expect(getSessionCwd('a')).toBeNull()
    expect(getCfg().hideNoise).toBe(true)
    unsub()
  })
})
