export interface TabPropsLike {
    useTabInfo?: () => {
        tab: {
            contentId?: string;
            navigation?: {
                params?: {
                    line?: number;
                } | undefined;
                revision?: number;
            };
            signal?: AbortSignal;
            actions?: {
                bindCommands?: (c: {
                    refresh?: () => void;
                }) => unknown;
                close?: () => void;
            };
        };
    };
    useResource?: <P extends string>(address: string) => {
        status?: string;
        value?: {
            version?: string;
            absolutePath?: string;
        } | undefined;
    };
    sessionId?: string;
}
/** 右栏 tab 正文:选型命中后转交弹窗预览页;转交不可达时兜底预览 / 编辑 / 行号定位 / 变更重载。 */
export declare function FileTabBody(props: TabPropsLike): import("react").JSX.Element | null;
