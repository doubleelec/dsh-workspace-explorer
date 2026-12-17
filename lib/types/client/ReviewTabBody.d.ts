import type { ChangesReviewCoordinates } from './format';
/** changes-review 正文:文件切换 + 统一/双列对比 + 打开文件本身(走本插件 file tab)。 */
export declare function ReviewTabBody(props: {
    coords: ChangesReviewCoordinates;
    navParams?: {
        index?: number;
    };
    revision: number;
    sessionId?: string;
    tabActions?: {
        bindCommands?: (c: {
            refresh?: () => void;
        }) => unknown;
        openResource?: (address: string, options?: {
            params?: {
                line?: number;
            };
        }) => void;
        close?: () => void;
    };
}): import("react").JSX.Element | null;
