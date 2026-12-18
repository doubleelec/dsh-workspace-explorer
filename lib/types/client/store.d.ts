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
export interface WsCfg {
    hideNoise: boolean;
    showSize: boolean;
    refStyle: 'relative' | 'absolute';
    width: number;
    takeover: boolean;
    autoRefresh: boolean;
}
export interface FlatFile {
    name: string;
    type: 'directory' | 'file';
    path: string;
    rel: string;
    size?: number | null;
}
export interface FileCacheState {
    root: string | null;
    files: FlatFile[];
    promise: Promise<FlatFile[]> | null;
}
/** 面板内文件剪贴板:记录来源根与相对路径,粘贴时才命中 host 的 copy/move 路由。 */
export interface FileClipboard {
    root: string;
    rels: string[];
    mode: 'copy' | 'cut';
}
export interface WsBridge {
    insert(text: string): void;
}
export interface ExplorerStore {
    cfg: WsCfg;
    sessionCwds: Map<string, string>;
    open: boolean;
    bridge: WsBridge | null;
    activeWorkspaceRoot: string | null;
    sessionsCwdRoot: string | null;
    activeCwd: string | null;
    activeSessionId: string | null;
    fileCache: FileCacheState;
    clipboard: FileClipboard | null;
}
export declare function getStore(): ExplorerStore;
export declare function setStore(patch: Partial<ExplorerStore>): void;
export declare function setStoreDeep<K extends keyof ExplorerStore>(key: K, value: ExplorerStore[K]): void;
export declare function subscribe(listener: () => void): () => void;
export declare function useStore<T>(selector: (s: ExplorerStore) => T): T;
export declare function resetStore(): void;
export declare function getCfg(): WsCfg;
export declare function setCfg(patch: Partial<WsCfg>): void;
export declare function resetCfg(): void;
export declare function getOpen(): boolean;
export declare function setOpen(v: boolean): void;
export declare function getBridge(): WsBridge | null;
export declare function setBridge(b: WsBridge | null): void;
export declare function getActiveCwd(): string | null;
export declare function setActiveCwd(c: string | null): void;
export declare function getActiveSessionId(): string | null;
export declare function setActiveSessionId(id: string | null): void;
export declare function getActiveWorkspaceRoot(): string | null;
export declare function setActiveWorkspaceRoot(r: string | null): void;
export declare function getSessionsCwdRoot(): string | null;
export declare function setSessionsCwdRoot(r: string | null): void;
export declare function getSessionCwd(sessionId: string): string | null;
export declare function setSessionCwd(sessionId: string, cwd: string | null): boolean;
export declare function getFileCache(): {
    root: string | null;
    files: FlatFile[];
    promise: Promise<FlatFile[]> | null;
};
export declare function setFileCache(patch: Partial<FileCacheState>): void;
export declare function resetExplorerStore(): void;
export declare function getClipboard(): FileClipboard | null;
export declare function setClipboard(clipboard: FileClipboard): void;
export declare function clearClipboard(): void;
export declare function subscribeCfg(fn: (c: WsCfg) => void): () => void;
export declare function subscribeOpen(fn: (v: boolean) => void): () => void;
export declare function subscribeSessionCwds(fn: () => void): () => void;
export declare function notifySessionCwds(): void;
export declare function emitRoot(): void;
export declare function notifyCfg(): void;
export declare function useCwdVersion(): number;
export declare function useTakeoverCfg(): {
    takeover: boolean;
    autoRefresh: boolean;
};
export declare function useCfg(): WsCfg;
export declare function useOpen(): boolean;
export declare function useBridge(): WsBridge | null;
export declare function useActiveCwd(): string | null;
export declare function useActiveSessionId(): string | null;
export declare function useActiveWorkspaceRoot(): string | null;
export declare function useSessionsCwdRoot(): string | null;
export declare function useFileCache(): FileCacheState;
export declare function useClipboard(): FileClipboard | null;
export declare function useEffectiveRoot(): string | null;
