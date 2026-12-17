/**
 * 裸 SVG 清洗后注入:剥 script/foreignObject、on* 事件属性、javascript: 链接,
 * 其余原样。清洗只删危险部分,不重写结构(保持原图外观);删空则回落源码文本。
 */
export declare function sanitizeInlineSvg(raw: string): string;
/** 裸 SVG 块:清洗后在边框内注入(与 Mermaid/图片同框风格),点图放大看全文。 */
export declare function InlineSvgBlock(props: {
    text: string;
}): import("react").JSX.Element;
