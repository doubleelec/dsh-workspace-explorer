/**
 * 国际化词典与翻译函数(跟随 DSH 界面语言)。
 * apply() 通过 locale 服务绑定后调用 rebindLocale() 替换默认 zh 回退。
 */
export declare const NS = "dsh-file-pop";
export declare const DICTS: Record<string, Record<string, string>>;
export type TrFn = (k: string, vars?: Record<string, string | number>) => string;
export declare function tr(k: string, vars?: Record<string, string | number>): string;
export declare function rebindLocale(next: TrFn): () => void;
export declare function makeLocaleTr(bound: (k: string) => string): TrFn;
