import { basename, formatTreeBlock } from './format'
import { api } from './hostApi'
import * as store from './store'
import type { ConfigResult, TreeResult } from './types'

export const MARKER = 'application/x-dsh-ws-file'

export interface WorkspacesSvcLike {
  pickDirectory(): Promise<string | null>
  create(p: { path: string }): Promise<{ path: string }>
}

let workspacesSvc: WorkspacesSvcLike | null = null

export function setWorkspacesSvc(svc: WorkspacesSvcLike | null): void {
  workspacesSvc = svc
}

export function getWorkspacesSvc(): WorkspacesSvcLike | null {
  return workspacesSvc
}

// ---------- 运行期配置(内存级;面板设置 Tab 与 DSH 设置页共享) ----------
const NOISE = ['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'dist', 'build', '.next', '.nuxt', 'coverage', '.idea', 'target']
export type WsCfg = store.WsCfg
export const getCfg = store.getCfg
export const setCfg = (patch: Partial<WsCfg>): void => { store.setCfg(patch); syncHostCfg() }
export const resetCfg = (): void => { store.resetCfg(); syncHostCfg() }
export const subscribeCfg = store.subscribeCfg
export const notifyCfg = store.notifyCfg
export const syncHostCfg = (): void => {
  void api<ConfigResult>('config', { ignore: getCfg().hideNoise ? NOISE.slice() : [] }).catch(() => {})
}
syncHostCfg()

// ---------- 目录树文本(目录拖拽 / 多选批量插入共用) ----------
export async function fetchTreeText(root: string, rel: string, depth = 3): Promise<string | null> {
  try {
    const res = await api<TreeResult>('tree', { root, rel, depth })
    if (!res.ok || !res.entries) { console.warn('ws-tree.tree failed', res.error); return null }
    return formatTreeBlock(res.name ?? basename(root), res.entries, res.truncated === true)
  } catch (err) {
    console.warn('ws-tree.tree failed', String((err as Error)?.message ?? err))
    return null
  }
}

/** 每会话 cwd 表(右栏接管按地址里的 sessionId 查根目录;每次 sessions 快照刷新全量重写) */
// Delegates to store (single source of truth, see src/client/store.ts)
export const getSessionCwd = store.getSessionCwd
export const setSessionCwd = store.setSessionCwd
export const notifySessionCwds = store.notifySessionCwds
export const subscribeSessionCwds = store.subscribeSessionCwds

// ---------- 共享状态(面板开关 / 输入桥) ----------
export const getOpen = store.getOpen
export const setOpen = store.setOpen
export const subscribeOpen = store.subscribeOpen
export const closeDrawer = (): void => { setOpen(false) }

export const setBridge = store.setBridge
export const getBridge = store.getBridge

// ---------- @ 触发源:工作区文件搜索 ----------
export type FlatFile = store.FlatFile

export function invalidateFileCache(): void { store.setFileCache({ root: null, files: [] }) }

/** 当前工作区根目录(Panel 打开/切换时同步;也可由 apply() 通过 sessions 服务自动推导) */
// Delegates to store
export const setActiveRoot = (r: string | null): void => {
  const prev = store.getActiveWorkspaceRoot()
  if (r !== prev) {
    store.setActiveWorkspaceRoot(r)
    if (r !== null) invalidateFileCache() // 根目录变化时清除文件缓存
  }
}

/** 从 sessions 服务自动推导工作区根目录(面板未打开时的 fallback) */
export const setSessionsCwdRoot = store.setSessionsCwdRoot

/** 当前会话的 cwd(用于 @ 引用格式化:判断是否可用相对路径) */
export const setActiveCwd = store.setActiveCwd

/** 当前会话 id(mainView 行;预览记忆按它分桶,切会话各恢复各的) */
export const setActiveSessionId = store.setActiveSessionId
export const getActiveSessionId = store.getActiveSessionId
export const useActiveSessionId = store.useActiveSessionId
export const emitRoot = store.emitRoot
export const getEffectiveRoot = (): string | null => store.getActiveWorkspaceRoot() ?? store.getSessionsCwdRoot()
export const useEffectiveRoot = store.useEffectiveRoot
export const useActiveCwd = store.useActiveCwd

/** 文件列表缓存:root → files (delegates to store) */
export async function fetchAllFiles(root: string): Promise<FlatFile[]> {
  const cache = store.getFileCache()
  if (cache.root === root && cache.files.length > 0) return cache.files
  if (cache.promise) return cache.promise
  const promise = (async () => {
    try {
      const res = await api<TreeResult>('tree', { root, rel: '', depth: 10, maxEntries: 5000 })
      if (!res.ok || !res.entries) return []
      const files: FlatFile[] = res.entries.map((e) => ({
        rel: e.rel, name: e.name, type: e.type,
        path: root.replace(/\/+$/, '') + '/' + e.rel,
      }))
      store.setFileCache({ root, files })
      return files
    } catch {
      return []
    } finally {
      store.setFileCache({ promise: null })
    }
  })()
  store.setFileCache({ promise })
  return promise
}

/** 订阅每会话 cwd 表变化(正文重算目标根目录用)。 */
export const useCwdVersion = store.useCwdVersion
export const useTakeoverCfg = store.useTakeoverCfg
