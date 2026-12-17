import * as store from './store';
export declare const MARKER = "application/x-dsh-ws-file";
export interface WorkspacesSvcLike {
    pickDirectory(): Promise<string | null>;
    create(p: {
        path: string;
    }): Promise<{
        path: string;
    }>;
}
export declare function setWorkspacesSvc(svc: WorkspacesSvcLike | null): void;
export declare function getWorkspacesSvc(): WorkspacesSvcLike | null;
export type WsCfg = store.WsCfg;
export declare const getCfg: typeof store.getCfg;
export declare const setCfg: (patch: Partial<WsCfg>) => void;
export declare const resetCfg: () => void;
export declare const subscribeCfg: typeof store.subscribeCfg;
export declare const notifyCfg: typeof store.notifyCfg;
export declare const syncHostCfg: () => void;
export declare function fetchTreeText(root: string, rel: string, depth?: number): Promise<string | null>;
/** 每会话 cwd 表(右栏接管按地址里的 sessionId 查根目录;每次 sessions 快照刷新全量重写) */
export declare const getSessionCwd: typeof store.getSessionCwd;
export declare const setSessionCwd: typeof store.setSessionCwd;
export declare const notifySessionCwds: typeof store.notifySessionCwds;
export declare const subscribeSessionCwds: typeof store.subscribeSessionCwds;
export declare const getOpen: typeof store.getOpen;
export declare const setOpen: typeof store.setOpen;
export declare const subscribeOpen: typeof store.subscribeOpen;
export declare const closeDrawer: () => void;
export declare const setBridge: typeof store.setBridge;
export declare const getBridge: typeof store.getBridge;
export type FlatFile = store.FlatFile;
export declare function invalidateFileCache(): void;
/** 当前工作区根目录(Panel 打开/切换时同步;也可由 apply() 通过 sessions 服务自动推导) */
export declare const setActiveRoot: (r: string | null) => void;
/** 从 sessions 服务自动推导工作区根目录(面板未打开时的 fallback) */
export declare const setSessionsCwdRoot: typeof store.setSessionsCwdRoot;
/** 当前会话的 cwd(用于 @ 引用格式化:判断是否可用相对路径) */
export declare const setActiveCwd: typeof store.setActiveCwd;
/** 当前会话 id(mainView 行;预览记忆按它分桶,切会话各恢复各的) */
export declare const setActiveSessionId: typeof store.setActiveSessionId;
export declare const getActiveSessionId: typeof store.getActiveSessionId;
export declare const useActiveSessionId: typeof store.useActiveSessionId;
export declare const emitRoot: typeof store.emitRoot;
export declare const getEffectiveRoot: () => string | null;
export declare const useEffectiveRoot: typeof store.useEffectiveRoot;
export declare const useActiveCwd: typeof store.useActiveCwd;
/** 文件列表缓存:root → files (delegates to store) */
export declare function fetchAllFiles(root: string): Promise<FlatFile[]>;
/** 订阅每会话 cwd 表变化(正文重算目标根目录用)。 */
export declare const useCwdVersion: typeof store.useCwdVersion;
export declare const useTakeoverCfg: typeof store.useTakeoverCfg;
