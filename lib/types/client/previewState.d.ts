/**
 * 预览恢复状态(模块级内存,Panel 卸载后仍保留)。
 *
 * 按会话分桶(0.13.13):每个会话独立记 Tab + 预览文件(root/rel/name/size)
 * + 浏览位置(展开的目录 rel 列表、文件树滚动、预览滚动、搜索词,0.13.14),
 * 会话 id 未知时以根目录字符串为 key 的单例桶兜底(resume 场景).
 * 同一会话切走再切回恢复其预览与浏览位置;切到没有记忆的会话默认落在
 * 文件夹页,不再把上一个会话的页签状态带过去显空预览。
 * 只记 Tab + 预览文件 + 浏览位置 + MD/HTML 渲染/源码视图(全局展示偏好);
 * mermaid 渲染态不记——MermaidBlock 每次挂载都从 idle 开始。
 */
export type PreviewTab = 'files' | 'preview' | 'settings';
export type MdView = 'rendered' | 'source';
export type HtmlView = 'rendered' | 'source';
export interface SavedPreviewRef {
    root: string;
    rel: string;
    name: string;
    size: number | null;
}
/** 文件浏览位置(0.13.14):展开目录、两处滚动、搜索词;缺省全零/空(无记忆)。 */
export interface SavedBrowseState {
    expanded: string[];
    treeScrollTop: number;
    previewScrollTop: number;
    filter: string;
}
/** 取该会话记忆的页签(无记忆返回 'files'——切会话没命中就是文件夹页)。 */
export declare function getSavedTab(sessionId: string | null | undefined, root: string | null): PreviewTab;
export declare function savePreviewTab(sessionId: string | null | undefined, root: string | null, t: PreviewTab): void;
export declare function getSavedPreview(sessionId: string | null | undefined, root: string | null): SavedPreviewRef | null;
export declare function savePreviewRef(sessionId: string | null | undefined, root: string, rel: string, name: string, size: number | null): void;
export declare function clearSavedPreview(sessionId: string | null | undefined, root: string | null): void;
/** 浏览位置:取/存整份(存时深拷贝展开列表,防外部 mutate 串扰桶)。 */
export declare function getSavedBrowse(sessionId: string | null | undefined, root: string | null): SavedBrowseState;
export declare function saveBrowse(sessionId: string | null | undefined, root: string | null, s: SavedBrowseState): void;
export declare function getSavedMdView(): MdView;
export declare function saveMdView(v: MdView): void;
export declare function getSavedHtmlView(): HtmlView;
export declare function saveHtmlView(v: HtmlView): void;
/** 同会话 + 同 root 才恢复预览(会话桶已隔离后主要防根目录变化让旧 rel 失效)。 */
export declare function shouldRestorePreview(saved: SavedPreviewRef | null, root: string | null): saved is SavedPreviewRef;
/**
 * 预览自身的根目录:优先取已保存预览的 root,其次当前 entry 所在根。
 * 工作区外文件预览时当前文件树根已切回工作区,预览读写必须用其自身根,
 * 否则回「文件」tab 后再点「预览」会拿工作区根去读外部 rel 而读不到。
 */
export declare function previewRootFor(saved: SavedPreviewRef | null, entryRoot: string | null): string | null;
/**
 * 宿主 tab 注册表的共存规则镜像(纯函数,供接管注册选择与单测)。
 * 与 @deepseek-ai/dsh-client-ui-sidebar-right 的 coexists 逐字同款:
 * extension 与 builtin 可成对占同一 kind(extension 在位、builtin 恢复),
 * fallback 与任何档都不共存,同档第二份也不行。
 * 桌面宿主把 text 注册为 fallback 时,插件以 extension 抢注原 kind 必抛——
 * 注册侧据此改走自有 kind 兜底(见 client/index.tsx 的 registerWithFallback)。
 */
export declare function coexistsForTest(heldBand: 'extension' | 'builtin' | 'fallback', heldShadowed: boolean, band: 'extension' | 'builtin' | 'fallback'): boolean;
export interface PreviewOpenRequest {
    root: string;
    rel: string;
    name: string;
    seq: number;
}
export declare function requestPreviewOpen(root: string, rel: string, name: string): void;
export declare function getLatestPreviewOpenRequest(): PreviewOpenRequest | null;
export declare function subscribePreviewOpen(fn: (r: PreviewOpenRequest) => void): () => void;
/** 测试用:清空记忆(生产代码勿调)。 */
export declare function __resetPreviewStateForTest(): void;
