export declare const FILE_TAB_ID = "@doubleelec/dsh-file-pop";
export declare const REVIEW_TAB_ID = "@doubleelec/dsh-file-pop/changes-review";
export declare const FILE_FALLBACK_KIND = "dshwe-file";
export declare const REVIEW_FALLBACK_KIND = "dshwe-changes-review";
export declare const WHOLE_MAX: number;
export declare const PAGE_SIZE = 200;
export interface SidebarRightLike {
    isExpanded?: () => boolean;
    toggleExpanded?: () => void;
    active?: () => {
        kind?: string;
        providerId?: string;
        ownerId?: string;
    } | undefined;
}
export declare function setSidebarRightSvc(svc: SidebarRightLike | null): void;
export declare function getSidebarRightSvc(): SidebarRightLike | null;
/**
 * 判断一个右栏标签是不是本插件的:按 tab 身份(providerId/ownerId 为插件 id),
 * 不再按 kind 等值——接管标签的 kind 可能是插件私有 kind(dshwe-file /
 * dshwe-changes-review)或与内置同名(text),按 kind 判断会把内置标签也误认
 * 成自己的,导致持续隐藏侧栏整列、展开按钮一并消失。
 */
export declare function isOwnTab(tab: {
    providerId?: string;
    ownerId?: string;
    kind?: string;
} | null | undefined): boolean;
/** 转交后关掉右侧栏本标签;正文在布局阶段(绘制前)调用时标签尚未进 layout、closeIn 会落空,故下一帧再试一次;关闭后恢复整列可见性。 */
export declare const closeTabAfterHandoff: (close: (() => void) | undefined) => void;
/** 若右侧栏还展开着则收起整列(用户诉求:进小窗时右侧栏别打开)。 */
export declare const collapseSidebarIfExpanded: () => void;
export declare const hideSidebarColumn: () => void;
export declare const showSidebarColumn: () => void;
/**
 * 地址 → {root, rel} 或拒绝原因。同时认 session / absolute 两种文件地址:
 * - 工作区内:root = 会话 cwd,rel = 相对部分;
 * - 工作区外(含 ../ 出圈):归一化绝对路径后拆「父目录 + 文件名」转交弹窗
 *   (root = 父目录,rel = 文件名),不再直接返回 outside 落回内置侧栏。
 */
export declare function resolveTakeoverTarget(address: string, sessionId: string | undefined, cwdFor: (id: string) => string | null): {
    root: string;
    rel: string;
} | {
    error: string;
};
