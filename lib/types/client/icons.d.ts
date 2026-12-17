/** 文件条目类型:仅图标分流所需字段(index 中 WsEntry 的子集)。 */
export interface IconEntryLike {
    name: string;
    type: 'directory' | 'file';
}
export declare const FOLDER_D = "M1.5 2.5A1.5 1.5 0 0 1 3 1h3.2l1.6 2H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5v-9z";
export declare const GLYPHS: Record<string, string>;
export declare const FILE_META: Record<string, [string, string]>;
export declare const DEFAULT_META: [string, string];
export declare function FolderSvg({ open }: {
    open: boolean;
}): import("react").JSX.Element;
export declare function FileSvg({ color, glyph }: {
    color: string;
    glyph: string;
}): import("react").JSX.Element;
export declare function ChevronSvg({ open }: {
    open: boolean;
}): import("react").JSX.Element;
export declare function TabFolderSvg(): import("react").JSX.Element;
export declare function GearSvg(): import("react").JSX.Element;
export declare function iconFor(entry: IconEntryLike, open: boolean): React.ReactNode;
