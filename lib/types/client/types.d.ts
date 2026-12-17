/** Host 文件列表/预览的共享类型(原 index.tsx 顶部类型,下沉消除循环导入)。 */
export interface WsEntry {
    name: string;
    type: 'directory' | 'file';
    path: string;
    rel: string;
    size: number | null;
}
export interface ListResult {
    ok: boolean;
    error?: string;
    path?: string;
    rel?: string;
    entries?: WsEntry[];
    truncated?: boolean;
}
export interface PeekResult {
    ok: boolean;
    error?: string;
    binary?: boolean;
    size?: number;
    lineCount?: number | null;
    startLine?: number;
    content?: string;
    hasMore?: boolean;
}
export interface TreeResult {
    ok: boolean;
    error?: string;
    name?: string;
    entries?: WsEntry[];
    entryCount?: number;
    truncated?: boolean;
}
export interface ConfigResult {
    ok: boolean;
    ignore?: string[];
    max?: number;
    peekMaxLines?: number;
}
