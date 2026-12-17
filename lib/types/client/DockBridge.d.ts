export interface InputActionsLike {
    captureInsertion?: () => unknown;
    insertText?: (text: string, span: unknown) => boolean;
    setDraft?: (d: string) => void;
}
/** 光标插入,被拒回 false(调用方再退化追加) */
export declare function insertAtCaret(actions: InputActionsLike, text: string): boolean;
export declare function DockBridge(props: {
    useInput?: (s: unknown) => unknown;
    inputActions?: InputActionsLike;
}): null;
