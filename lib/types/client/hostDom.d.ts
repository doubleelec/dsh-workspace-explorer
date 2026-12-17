export declare const viewportHeight: () => number;
export declare const measurePopup: () => {
    top: number;
    height: number;
};
/** 读桌面标题栏高度:根元素 data-windows-titlebar + CSS 变量(与 dockkit 同款)。 */
export declare const measureTitlebarHeight: () => number | null;
/** 默认宽度测量:会话列宽(主窗口去掉左侧边栏)的 55%;不可测退设置页宽度。 */
export declare const measureDefaultWidth: (fallback: number) => number;
export declare const measureFullscreen: () => {
    top: number;
    left: number;
    width: number;
    height: number;
};
export declare const rectOf: (el: Element | null) => DOMRect | null;
export declare const isVisibleRect: (r: DOMRect | null) => r is DOMRect;
export declare function pickVisible(sel: string): Element | null;
export declare const queryComposer: () => Element | null;
export declare const queryConvCol: (header: Element | null) => Element | null;
export declare const queryHeader: () => Element | null;
