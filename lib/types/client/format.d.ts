/**
 * 纯格式化工具(浏览器端,无 DOM / 无副作用),供面板与单元测试复用。
 */
/** 人类可读文件大小(空值返回空串)。 */
export declare const fmtSize: (n: number | null | undefined) => string;
/** 浏览器安全的 basename(兼容正斜杠结尾;DSH 内不依赖 node:path)。 */
export declare const basename: (p: string) => string;
/** 路径归一化(比较用):反斜杠转正斜杠、去尾斜杠、小写——Windows 下会话 cwd 与工作区 path 常在三处不一致。 */
export declare const normPath: (p: string) => string;
/** 根目录相等比较(归一化后):反斜杠转正斜杠、去尾斜杠;不做大小写折叠以免误判 Linux 目录。 */
declare const normRoot: (p: string) => string;
export declare function sameRootPath(a: string, b: string): boolean;
/** 导出归一函数:previewState 的恢复比较与此处共用一份逻辑(禁止两处各写一遍)。 */
export { normRoot };
/**
 * 显示用路径:统一分隔符为当前系统原生形式(Windows 用反斜杠,其余用正斜杠)。
 * 内部拼接/比较一律用正斜杠归一形态,仅展示与 @ 引用文本走这里,避免
 * 同一路径 D:\...\a/b.md 混用两种分隔符。
 */
export declare function displayPath(p: string): string;
/** 取小写扩展名;点开头(隐藏文件)或无扩展名返回空串。 */
export declare const extOf: (name: string) => string;
/** 展示层噪声目录名单(与 host 名单一致,前端展示过滤用,host 不动)。 */
export declare const NOISE_DIRS: string[];
/** 展示层噪声判断(纯前端,host 不动):名单命中的目录必藏;hideNoise 开时外加所有 `.` 开头目录。点开头文件永远保留。 */
export declare function isNoiseDir(name: string, hideNoise: boolean): boolean;
export interface VisibleEntry {
    name: string;
    type: 'directory' | 'file';
}
/** 展示层过滤:文件树渲染前调用;host 返回全量,@ 搜索走原数据不受影响。 */
export declare function visibleEntries<T extends VisibleEntry>(entries: T[], hideNoise: boolean): T[];
/** 把 /dsh-we/api/tree 的平铺条目渲染成带缩进与树形连线的文本块(目录拖拽 / 多选批量插入共用)。 */
export declare function formatTreeBlock(name: string, entries: Array<{
    rel: string;
    type: string;
    name: string;
}>, truncated: boolean): string;
/** 解析 session 域文件地址;absolute 域/非法地址返回 undefined(与宿主 parseFileAddress 同款语义)。 */
export declare function parseSessionFileAddress(address: string): {
    sessionId: string;
    path: string;
} | undefined;
/**
 * 解析 absolute 域文件地址(dsh-resource://file/absolute/<绝对路径>):无 session,
 * 路径直接还原为绝对文件系统路径。工作区外的文件经此转交弹窗预览,不再落回内置侧栏。
 */
export declare function parseAbsoluteFileAddress(address: string): {
    path: string;
} | undefined;
/** 地址末段文件名(tab 标题用,逐段解码)。 */
export declare function basenameOfAddress(address: string): string;
/** 绝对文件系统路径?盘符形(C:/)、根形(/…)、UNC(//server)均算,反斜杠先归一。 */
export declare function isAbsoluteFsPath(p: string): boolean;
/**
 * 把可能是相对/混杂形态的路径归一化为绝对路径:
 * - 反斜杠转正斜杠,先剥前导斜杠盘符形态 /C:/…(地址段还原常见,否则会拼出
 *   C:/C:/… 双盘符,Host 侧 stat 报 ENOENT);
 * - 绝对路径(盘符/根/UNC)原样归一(去尾斜杠、合并 .. 与 .);
 * - 相对路径先与 cwd 一起归一(处理 ../),再拆;
 * - 无 cwd 时相对路径原样返回(交给调用方拒)。
 */
export declare function normalizeAbsPath(p: string, cwd?: string): string;
/**
 * 把归一化后的绝对路径拆成 { dir, base }:dir 为父目录(Host 根目录约束用),
 * base 为文件名。盘符根目录文件的 dir 退化为盘符根(C:/)。
 */
export declare function splitAbsDirBase(abs: string): {
    dir: string;
    base: string;
};
/**
 * 由条目绝对路径与相对 rel 反推其根目录(预览自身根):abs 必须以 rel 结尾,
 * 切掉尾部 rel 段即根;对不齐(手造 entry)返回 null 由调用方退到当前树根。
 * 直接用 entry 自身数据推导,避免用「已保存预览」的根——会话桶忽略 root 时
 * 会串到上一个文件的根,导致工作区外文件按工作区根去读(ENOENT)。
 */
export declare function rootFromEntryPath(absPath: string, rel: string, fallback: string | null): string | null;
/**
 * abs 在 root 之下时返回相对部分(相等返回 ''),不在其下返回 undefined。
 * 比较大小写不敏感(Windows 盘符/路径大小写惯例),切片用原始归一串保大小写。
 */
export declare function relFromAbs(root: string, abs: string): string | undefined;
/** 文件名 → 媒体 MIME(小写扩展名匹配),非媒体返回 undefined。 */
export declare function mediaTypeOf(name: string): string | undefined;
/** 媒体文件路由(绝对路径,与文本接口 api() 的 /dsh-we/api/* 同形);页面 <base href="./"> 下相对路径会落到站点根而非插件路由。 */
export declare function mediaFileUrl(root: string, rel: string): string;
/**
 * Markdown 内嵌图片 src → 可直接放进 <img> 的地址(纯函数,供渲染层与单测共用)。
 * - http(s)://、//、data:(大小写不敏感)外链原样返回;
 * - 相对路径以 md 工作区相对路径(mdRel)所在目录为基:归一化 `.`/`..` 段,
 *   越出工作区根返回 null,decode 后须命中 mediaTypeOf;
 * - 空串、根路径/反斜杠开头、任何 scheme(file:、C: 等)一律 null——
 *   调用方据此回退纯文本 alt,不会拼出可外跳地址。
 * 返回值是已归一的 rel 或原样外链;工作区外链由 mediaFileUrl(root, rel) 拼装。
 */
export declare function resolveEmbeddedMediaRel(src: string, mdRel: string): string | null;
/** resolveEmbeddedMediaRel 的结果是否外链(http(s)://、//、data:),原样可放进 <img src>;否则为工作区相对路径,须经 mediaFileUrl 拼装。 */
export declare function isExternalEmbeddedSrc(resolved: string): boolean;
/** 1-based 行号 → 0-based 页号(与 peek 分页 pageSize 对齐)。 */
export declare function pageForLine(line: number, pageSize: number): number;
export interface ChangesReviewCoordinates {
    sessionId: string;
    seq: number;
    turn: number;
}
/** 解析 changes-review 地址(与宿主 parseChangesReviewAddress 同款语义)。 */
export declare function parseChangesReviewAddress(address: string): ChangesReviewCoordinates | undefined;
/** 摘要路由(document-relative,与宿主 changesSummaryUrl 同形)。 */
export declare function changesSummaryUrl(sessionId: string, seq: number): string;
/** 单文件对比路由(与宿主 changesDiffUrl 同形)。 */
export declare function changesDiffUrl(sessionId: string, seq: number, index: number): string;
/**
 * 本地版 fileAddressFor(review 正文「打开文件本身」用):
 * 工作区内相对/绝对路径 → 相对段,工作区外绝对路径保持绝对拼法,仍在 session 域内。
 */
export declare function sessionFileAddressLocal(sessionId: string, cwd: string | undefined, path: string): string;
/** 已改文件路径 → 工作区相对路径(转交弹窗预览页用);工作区外/越界返回 undefined。 */
export declare function changedFileRelLocal(cwd: string | undefined, path: string): string | undefined;
export interface ChangedFileLike {
    path: string;
    display: string;
    added: number;
    deleted: number;
    binary?: true;
    oversized?: true;
}
export interface ChangesSummaryLike {
    turn: number;
    files: ChangedFileLike[];
    total: number;
    added: number;
    deleted: number;
}
export interface DiffHunkLike {
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    lines: string[];
}
export type ChangesDiffLike = {
    kind: 'text';
    path: string;
    display: string;
    before: boolean;
    after: boolean;
    hunks: DiffHunkLike[];
    coarse: boolean;
} | {
    kind: 'binary' | 'oversized';
    path: string;
    display: string;
};
export declare function isChangesSummaryLike(value: unknown): value is ChangesSummaryLike;
export declare function isChangesDiffLike(value: unknown): value is ChangesDiffLike;
/** 一个 hunk 的统一视图行(与宿主 hunkRows 同款编号规则)。 */
export interface DiffRowLike {
    kind: 'add' | 'del' | 'context';
    oldNo?: number;
    newNo?: number;
    text: string;
}
export declare function diffRows(hunk: DiffHunkLike): DiffRowLike[];
/** 一个 hunk 的双列行:删除段与紧随的 additions 逐行配对。 */
export interface SplitDiffRowLike {
    left?: {
        no: number;
        text: string;
        kind: 'del' | 'context';
    };
    right?: {
        no: number;
        text: string;
        kind: 'add' | 'context';
    };
}
export declare function splitDiffRows(hunk: DiffHunkLike): SplitDiffRowLike[];
