export declare const C: (k: string) => string;
export declare const FOLDER_D = "M1.5 2.5A1.5 1.5 0 0 1 3 1h3.2l1.6 2H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5v-9z";
export declare const GLYPHS: Record<string, string>;
export declare const FILE_META: Record<string, [string, string]>;
export declare const DEFAULT_META: [string, string];
/** 放大查看层(内嵌图片/Mermaid 共用):内容经 Portal 挂到 <body>,固定全屏居中展示,
 *  点任意处或 Esc 关闭;SVG 按原生尺寸等比放大(矢量渲染,放大不糊)。
 *  关键:本层盖在弹窗之上——pointerdown 必须在捕获阶段拦下 stopPropagation,
 *  否则 DrawerRoot 的「点外部关弹窗」(document 捕获 pointerdown)会把关放大这一下
 *  当成点外部、连弹窗一起关掉;Esc 同理要在捕获阶段拦,免得被弹窗的 Esc 关窗逻辑抢先。
 *  注意别拦 click:React 17+ 的事件委托挂在根容器上,窗口捕获阶段 stopPropagation
 *  会让本层自己的 onClick 永远收不到(0.13.8 的回归:光标是 zoom-out 但点不动)。
 *  click 不需要拦——DrawerRoot 只听 pointerdown,不听 click,放行 click 不会关弹窗。 */
export declare function ZoomOverlay(props: {
    onClose: () => void;
    children: React.ReactNode;
}): import("react").ReactNode;
export declare function FileSvg({ color, glyph }: {
    color: string;
    glyph: string;
}): import("react").JSX.Element;
export declare function MermaidBlock(props: {
    code: string;
    idKey: string;
}): import("react").JSX.Element;
/**
 * 裸 SVG 清洗后注入:剥 script/foreignObject、on* 事件属性、javascript: 链接,
 * 其余原样。清洗只删危险部分,不重写结构(保持原图外观);删空则回落源码文本。
 */
export declare function sanitizeInlineSvg(raw: string): string;
/** 裸 SVG 块:清洗后在边框内注入(与 Mermaid/图片同框风格),点图放大看全文。 */
export declare function InlineSvgBlock(props: {
    text: string;
}): import("react").JSX.Element;
interface CtxLike {
    get(name: string): unknown;
    effect(fn: () => () => void): void;
    inject(deps: string[], callback: (scope: unknown) => unknown): void;
}
export declare const inject: string[];
export declare function apply(ctx: CtxLike): void;
export {};
