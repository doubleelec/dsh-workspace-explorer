/**
 * 弹窗高度纯函数(无 DOM / 无副作用,可单元测试)。
 *
 * 背景:默认几何 = 会话区实测(顶部盖住 header 胶囊、底部盖住输入框上部、
 * 宽度取会话列宽的 55%),输入框多行变高、手机键盘弹起、会话切换后旧监听
 * 没更新都会让它忽高忽矮;旧下限 200 被头部+搜索框吃完就只剩几行。
 * 对策:自动测量保底 320 + 左下拖拽手动覆盖(存 localStorage,双击恢复自动)。
 */
/** 自动/手动高度下限:保底能看清 ~10 行文件。 */
export declare const POPUP_MIN_H = 320;
/** 手动高度 localStorage key。 */
export declare const POPUP_MANUAL_KEY = "dshwe.popupH.v1";
/** 手动宽度下限:再窄目录树没法看。 */
export declare const POPUP_MIN_W = 280;
/** 手动宽度 localStorage key。 */
export declare const POPUP_MANUAL_W_KEY = "dshwe.popupW.v1";
/** 默认顶部距视口顶的边距(与全屏 top=0 同锚点,留 8px;必然盖住 header 胶囊)。 */
export declare const POPUP_TOP_MARGIN = 8;
/** 默认底部盖住输入框顶部的深度(固定像素:不超过半行文字,见 autoPopupBottom)。 */
export declare const POPUP_BOTTOM_OVERLAP_PX = 12;
/** 默认宽度 = 会话列宽比例(略过半)。 */
export declare const POPUP_DEFAULT_WIDTH_RATIO = 0.55;
/**
 * 自动高度数学(measurePopup 的 DOM-free 部分)。
 * @param top - 弹窗顶部(固定视口顶边距,与全屏同锚点)。
 * @param bottomLimit - 底部上限(输入框顶部 + 盖深,无输入框时 vh − 48)。
 * @param vh - 视口高度(移动端取 min(innerHeight, visualViewport.height))。
 * @returns 钳制到 [minH, vh − top − 16] 的高度;空间不足保底 minH(允许轻微盖住输入框)。
 */
export declare function autoPopupHeight(top: number, bottomLimit: number, vh: number, minH?: number): number;
/**
 * 默认顶部:上界 = max(POPUP_TOP_MARGIN, 测得的顶界)。顶界优先取窗口
 * 控制按钮底边(桌面系统按钮行),测不到退会话 header 顶部;两者皆无退 8px。
 * Web 宿主无系统按钮行,header 本就在视口顶附近,效果即固定 8px 盖住胶囊;
 * 桌面无边框窗里 header.top 测不到标题栏高度(内容顶到 y=0),只能实测
 * 系统按钮底边让位——不判断宿主类型,一套公式两边通用。
 */
export declare function autoPopupTop(headerTop?: number | null, windowControlsBottom?: number | null): number;
/**
 * 窗口控制按钮底边(桌面系统按钮行/拖拽区)的实测下限选取(纯函数):
 * 取底边最大的一组(最靠下的那行才是系统按钮行)。无候选返回 null。
 */
export declare function windowControlsFloor(bottoms: number[]): number | null;
/**
 * 默认底部上限:输入框顶部 + 固定盖深(12px,不超过半行文字)。无输入框时退 vh − 48。
 */
export declare function autoPopupBottom(composerTop: number | null, vh: number): number;
/**
 * 默认宽度:会话列宽 * 55%(略过半),钳制到 [minW, vw − 32]。
 * 会话列宽不可测时退设置页宽度(c.width)。
 */
export declare function autoPopupWidth(colWidth: number | null, vw: number, fallback: number, minW?: number): number;
/**
 * 手动高度钳制(拖拽中 / 渲染时用,顺手取整)。
 */
export declare function clampPopupHeight(h: number, top: number, vh: number, minH?: number): number;
/**
 * 读手动高度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落自动高度)。
 */
export declare function loadManualHeight(key?: string): number | null;
/**
 * 写手动高度:null 清除(恢复自动);存储不可用时静默忽略,自动高度兜底。
 */
export declare function saveManualHeight(h: number | null, key?: string): void;
/**
 * 手动宽度钳制(拖拽中 / 渲染时用,顺手取整)。
 * @param w - 拖拽目标宽度;左边缘左拉变宽(增量为负),右推变窄。
 * @param vw - 视口宽度;最大留 16px 边距,手机上自动收窄不挤出屏幕。
 */
export declare function clampPopupWidth(w: number, vw: number, minW?: number): number;
/**
 * 读手动宽度:无存储 / 非法值 / 无 window(node 单测)一律返回 null(回落设置页宽度)。
 */
export declare function loadManualWidth(key?: string): number | null;
/**
 * 写手动宽度:null 清除(恢复设置页宽度);存储不可用时静默忽略。
 */
export declare function saveManualWidth(w: number | null, key?: string): void;
/**
 * 渲染时钳制已存的手动尺寸:localStorage 的旧值可能来自更大的视口,
 * 直接使用会溢出当前窗口。null 保持 null(回落自动高度/设置宽度)。
 */
export declare function clampStoredHeight(h: number | null, top: number, vh: number): number | null;
/** 渲染时钳制已存的手动宽度,逻辑同上。 */
export declare function clampStoredWidth(w: number | null, vw: number): number | null;
