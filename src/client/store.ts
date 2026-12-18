/**
 * Client-side observable store for dsh-file-pop.
 *
 * Consolidates the 7 module-level mutable singletons (cfg, sessionCwds, open,
 * bridge, activeWorkspaceRoot, sessionsCwdRoot, activeCwd, activeSessionId,
 * fileCache) into a single store with getSnapshot/subscribe/useSyncExternalStore
 * semantics. Eliminates dual source of truth and HMR state leakage.
 *
 * index.tsx delegates all reads/writes here; no parallel module-level
 * mutable state remains.
 */

import { useSyncExternalStore } from 'react'

// ---------- Types ----------

export interface WsCfg {
  hideNoise: boolean
  showSize: boolean
  refStyle: 'relative' | 'absolute'
  width: number
  takeover: boolean
  autoRefresh: boolean
}

export interface FlatFile {
  name: string
  type: 'directory' | 'file'
  path: string
  rel: string
  size?: number | null
}

export interface FileCacheState {
  root: string | null
  files: FlatFile[]
  promise: Promise<FlatFile[]> | null
}

/** 面板内文件剪贴板:记录来源根与相对路径,粘贴时才命中 host 的 copy/move 路由。 */
export interface FileClipboard {
  root: string
  rels: string[]
  mode: 'copy' | 'cut'
}

export interface WsBridge {
  insert(text: string): void
}

export interface ExplorerStore {
  cfg: WsCfg
  sessionCwds: Map<string, string>
  open: boolean
  bridge: WsBridge | null
  activeWorkspaceRoot: string | null
  sessionsCwdRoot: string | null
  activeCwd: string | null
  activeSessionId: string | null
  fileCache: FileCacheState
  clipboard: FileClipboard | null
}

// ---------- Default state ----------

const CFG_DEFAULTS: WsCfg = { hideNoise: true, showSize: true, refStyle: 'relative', width: 384, takeover: true, autoRefresh: true }

function createDefaultStore(): ExplorerStore {
  return {
    cfg: { ...CFG_DEFAULTS },
    sessionCwds: new Map(),
    open: false,
    bridge: null,
    activeWorkspaceRoot: null,
    sessionsCwdRoot: null,
    activeCwd: null,
    activeSessionId: null,
    fileCache: { root: null, files: [], promise: null },
    clipboard: null,
  }
}

// ---------- Observable ----------

let store: ExplorerStore = createDefaultStore()
const listeners = new Set<() => void>()

export function getStore(): ExplorerStore {
  return store
}

export function setStore(patch: Partial<ExplorerStore>): void {
  store = { ...store, ...patch }
  notify()
}

export function setStoreDeep<K extends keyof ExplorerStore>(key: K, value: ExplorerStore[K]): void {
  store = { ...store, [key]: value }
  notify()
}

function notify(): void {
  listeners.forEach((fn) => fn())
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useStore<T>(selector: (s: ExplorerStore) => T): T {
  return useSyncExternalStore(subscribe, () => selector(store), () => selector(store))
}

export function resetStore(): void {
  store = createDefaultStore()
  notify()
}

// ---------- Convenience accessors (migration shims) ----------

export function getCfg(): WsCfg { return store.cfg }
export function setCfg(patch: Partial<WsCfg>): void {
  store = { ...store, cfg: { ...store.cfg, ...patch } }
  notify()
}
export function resetCfg(): void {
  store = { ...store, cfg: { ...CFG_DEFAULTS } }
  notify()
}

export function getOpen(): boolean { return store.open }
export function setOpen(v: boolean): void {
  store = { ...store, open: v }
  notify()
}

export function getBridge(): WsBridge | null { return store.bridge }
export function setBridge(b: WsBridge | null): void {
  store = { ...store, bridge: b }
  notify()
}

export function getActiveCwd(): string | null { return store.activeCwd }
export function setActiveCwd(c: string | null): void {
  if (c === store.activeCwd) return
  store = { ...store, activeCwd: c }
  notify()
}

export function getActiveSessionId(): string | null { return store.activeSessionId }
export function setActiveSessionId(id: string | null): void {
  if (id === store.activeSessionId) return
  store = { ...store, activeSessionId: id }
  notify()
}

export function getActiveWorkspaceRoot(): string | null { return store.activeWorkspaceRoot }
export function setActiveWorkspaceRoot(r: string | null): void {
  if (r !== store.activeWorkspaceRoot) {
    store = { ...store, activeWorkspaceRoot: r }
    notify()
  }
}

export function getSessionsCwdRoot(): string | null { return store.sessionsCwdRoot }
export function setSessionsCwdRoot(r: string | null): void {
  store = { ...store, sessionsCwdRoot: r }
  notify()
}

export function getSessionCwd(sessionId: string): string | null {
  return store.sessionCwds.get(sessionId) ?? null
}
export function setSessionCwd(sessionId: string, cwd: string | null): boolean {
  if (cwd) {
    if (store.sessionCwds.get(sessionId) === cwd) return false
    const next = new Map(store.sessionCwds)
    next.set(sessionId, cwd)
    store = { ...store, sessionCwds: next }
    notify()
    return true
  }
  if (store.sessionCwds.has(sessionId)) {
    const next = new Map(store.sessionCwds)
    next.delete(sessionId)
    store = { ...store, sessionCwds: next }
    notify()
    return true
  }
  return false
}

export function getFileCache(): { root: string | null; files: FlatFile[]; promise: Promise<FlatFile[]> | null } {
  return store.fileCache
}
export function setFileCache(patch: Partial<FileCacheState>): void {
  store = { ...store, fileCache: { ...store.fileCache, ...patch } }
  notify()
}

export function resetExplorerStore(): void {
  store = createDefaultStore()
  notify()
}

export function getClipboard(): FileClipboard | null { return store.clipboard }
export function setClipboard(clipboard: FileClipboard): void {
  store = { ...store, clipboard }
  notify()
}
export function clearClipboard(): void {
  if (store.clipboard === null) return
  store = { ...store, clipboard: null }
  notify()
}

// ---------- Hooks (React) ----------

// ---------- Listener shims (backward compat during migration) ----------

export function subscribeCfg(fn: (c: WsCfg) => void): () => void {
  return subscribe(() => fn(getCfg()))
}
export function subscribeOpen(fn: (v: boolean) => void): () => void {
  return subscribe(() => fn(getOpen()))
}
export function subscribeSessionCwds(fn: () => void): () => void {
  return subscribe(fn)
}
export function notifySessionCwds(): void { notify() }
export function emitRoot(): void { notify() }
export function notifyCfg(): void { notify() }

// ---------- React hooks ----------

export function useCwdVersion(): number {
  return useStore((s) => s.sessionCwds.size)
}

export function useTakeoverCfg(): { takeover: boolean; autoRefresh: boolean } {
  const cfg = useCfg()
  return { takeover: cfg.takeover, autoRefresh: cfg.autoRefresh }
}

export function useCfg(): WsCfg { return useStore((s) => s.cfg) }
export function useOpen(): boolean { return useStore((s) => s.open) }
export function useBridge(): WsBridge | null { return useStore((s) => s.bridge) }
export function useActiveCwd(): string | null { return useStore((s) => s.activeCwd) }
export function useActiveSessionId(): string | null { return useStore((s) => s.activeSessionId) }
export function useActiveWorkspaceRoot(): string | null { return useStore((s) => s.activeWorkspaceRoot) }
export function useSessionsCwdRoot(): string | null { return useStore((s) => s.sessionsCwdRoot) }
export function useFileCache(): FileCacheState { return useStore((s) => s.fileCache) }
export function useClipboard(): FileClipboard | null { return useStore((s) => s.clipboard) }
export function useEffectiveRoot(): string | null {
  return useStore((s) => s.activeWorkspaceRoot ?? s.sessionsCwdRoot)
}
