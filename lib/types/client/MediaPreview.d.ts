/** 独立图片文件预览:适应容器双限显示;单击进共用放大层(ZoomOverlay,按屏宽放大
 *  ——与 md 内嵌图/Mermaid 同一套放大行为,点任意处/Esc 关闭),不再按原图自然
 *  尺寸溢出滚动;中键/ctrl+点击在新标签页打开原图(保留原能力,不与单击放大抢)。
 *  fit 态只在预览框内自适应,不离开当前页。 */
export declare function ZoomableImage({ src, alt }: {
    src: string;
    alt: string;
}): React.ReactNode;
/** 媒体文件(图片/PDF/音/视)用浏览器原生元素渲染:字节走宿主受限路由(api/media),
 *  不引任何渲染库;非媒体返回 undefined(走文本预览)。 */
export declare function MediaPreview(props: {
    root: string;
    rel: string;
    name: string;
}): React.ReactNode | null;
