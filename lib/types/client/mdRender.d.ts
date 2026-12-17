import type { MdInline, MdNode } from './markdown';
export interface MdRenderCtx {
    root: string;
    mdRel: string;
}
export declare function MdImageBlock(props: {
    alt: string;
    rawSrc: string;
    ctx: MdRenderCtx;
}): import("react").JSX.Element;
export declare function renderMdInline(nodes: MdInline[], keyPrefix: string, ctx: MdRenderCtx | null): React.ReactNode[];
export declare function renderMdBlocks(nodes: MdNode[], keyPrefix: string, ctx?: MdRenderCtx | null): React.ReactNode[];
