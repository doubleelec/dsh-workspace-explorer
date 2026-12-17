/**
 * Panel 会话/根目录/预览恢复状态机(纯函数,无 React 依赖)。
 *
 * Ticket 02 聚焦此前反复出 bug 的一层:会话切换、根目录切换、接管请求消费、
 * 旧会话预览持久化与新会话恢复判定。文件树加载(dirs)、搜索结果、字体缩放
 * 等展示状态仍留在 Panel 组件内(Ticket 03 继续收敛)。
 *
 * 设计要点:
 * - tab/preview/followRoot/handledSeq 是状态本源,不再用 useRef 镜像;
 * - SESSION_CHANGED / ROOT_CHANGED 动作返回 effects 描述,组件按序执行
 *   (持久化旧会话、同步宿主根、加载目录、恢复/打开预览),reducer 本身
 *   不做 IO、不写 previewState,纯可测;
 * - 恢复分支只读目标会话已保存的 tab(经 effects 由组件查 previewState),
 *   绝不读"上一个渲染"的 tab。
 */
import { type PreviewOpenRequest, type PreviewTab, type SavedPreviewRef } from './previewState';
export interface PanelEntry {
    name: string;
    type: 'directory' | 'file';
    path: string;
    rel: string;
    size: number | null;
}
export interface PanelPreviewRef {
    root: string;
    rel: string;
    name: string;
    size: number | null;
}
export interface PanelState {
    sessionId: string | null;
    root: string | null;
    /** 工作区根(cwd ?? effRoot),用于回「文件」页时切根与预览外提醒。 */
    workspaceRoot: string | null;
    tab: PreviewTab;
    /** 当前内存预览引用(仅 root/rel/name/size;正文仍由 Panel 的 preview state 持有)。 */
    previewRef: PanelPreviewRef | null;
    /** 是否跟随会话 cwd 同步根目录(显式打开外部根后为 false)。 */
    followSessionRoot: boolean;
    /** 已消费的接管请求序号。 */
    handledOpenSeq: number;
}
export type PanelEffect = {
    kind: 'persist-session';
    sessionId: string | null;
    root: string | null;
    preview: PanelPreviewRef | null;
    tab: PreviewTab;
} | {
    kind: 'sync-host-root';
    root: string | null;
} | {
    kind: 'load-root';
    root: string;
    expanded: string[];
} | {
    kind: 'open-pending';
    entry: PanelEntry;
    resetViews: boolean;
} | {
    kind: 'restore-saved';
    entry: PanelEntry;
    saved: SavedPreviewRef;
} | {
    kind: 'clear-saved-preview';
    sessionId: string | null;
    root: string | null;
} | {
    kind: 'save-tab';
    sessionId: string | null;
    root: string | null;
    tab: PreviewTab;
};
export type PanelAction = {
    type: 'SESSION_CHANGED';
    sessionId: string | null;
    root: string | null;
    workspaceRoot: string | null;
} | {
    type: 'ROOT_CHANGED';
    sessionId: string | null;
    root: string | null;
    workspaceRoot: string | null;
} | {
    type: 'FOLLOW_CWD';
    root: string | null;
} | {
    type: 'SET_TAB';
    tab: PreviewTab;
    sessionId: string | null;
    root: string | null;
} | {
    type: 'SET_FOLLOW';
    follow: boolean;
} | {
    type: 'APPLY_RESTORE';
    tab: PreviewTab;
    previewRef: PanelPreviewRef | null;
    followSessionRoot: boolean;
    handledOpenSeq: number;
} | {
    type: 'PREVIEW_REF_SET';
    ref: PanelPreviewRef | null;
} | {
    type: 'OPEN_PREVIEW';
    entry: PanelEntry;
    previewRoot: string | null;
    sessionId: string | null;
    root: string | null;
} | {
    type: 'CLOSE_PREVIEW';
    sessionId: string | null;
    root: string | null;
    workspaceRoot: string | null;
} | {
    type: 'PREVIEW_LOAD_FAILED';
    sessionId: string | null;
    root: string | null;
    rel: string;
} | {
    type: 'TAKEOVER_REQUEST';
    request: PreviewOpenRequest;
    sessionId: string | null;
    root: string | null;
} | {
    type: 'MARK_HANDLED';
    seq: number;
};
export interface PanelTransition {
    state: PanelState;
    effects: PanelEffect[];
}
export declare function initialPanelState(sessionId: string | null, root: string | null, workspaceRoot: string | null, savedTab: PreviewTab | null): PanelState;
/**
 * 根 effect 的纯决策核心:给定目标会话/根的已保存快照,决定恢复行为。
 * 供 SESSION_CHANGED / ROOT_CHANGED 复用,也可独立单测。
 *
 * - 用户已钉 files(目标会话 savedTab === 'files')时不抢回 preview;
 * - 接管 pending 命中(同根、seq 未消费、savedTab 非 files)优先于旧预览恢复;
 * - 有可恢复预览则切 preview 页并恢复;
 * - 否则:内存预览属于当前会话/当前根以外的外部预览时保留内容只切文件页;
 *   内存无预览(或属于旧会话残留)时清空并落到目标会话保存的 tab(preview 读不出内容时回 files)。
 */
export declare function decideRootRestore(input: {
    sessionId: string | null;
    root: string;
    savedTab: PreviewTab | null;
    savedPreview: SavedPreviewRef | null;
    pending: PreviewOpenRequest | null;
    handledOpenSeq: number;
    currentPreview: PanelPreviewRef | null;
    switchedSession: boolean;
    /** 同会话保留外部预览时保持的跟随状态(缺省 true)。 */
    followSessionRoot?: boolean;
}): {
    tab: PreviewTab;
    previewRef: PanelPreviewRef | null;
    followSessionRoot: boolean;
    handledOpenSeq: number;
    effects: PanelEffect[];
};
export declare function panelReducer(state: PanelState, action: PanelAction): PanelTransition;
/** 把当前(即将离开的)会话状态序列化为持久化入参:纯函数,供组件在 cleanup 中调用。 */
export declare function snapshotForPersist(state: PanelState): {
    sessionId: string | null;
    root: string | null;
    preview: PanelPreviewRef | null;
    tab: PreviewTab;
};
