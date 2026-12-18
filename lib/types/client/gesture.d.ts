export declare const ARM_MS = 400;
export declare const MENU_MS = 2000;
export declare const MOVE_TOLERANCE = 10;
export type GesturePhase = 'idle' | 'armed' | 'dragging' | 'menu' | 'cancelled';
export interface GestureSample {
    elapsed: number;
    dx: number;
    dy: number;
}
export declare function isSignificantMove(dx: number, dy: number): boolean;
export declare function decideGesture(phase: GesturePhase, sample: GestureSample): GesturePhase;
export interface DropPayload {
    root?: string | null;
    rel?: string;
    type?: string;
}
export declare function isSelfOrSubtree(sourceRel: string, targetRel: string): boolean;
export type DropAction = {
    kind: 'ignore';
} | {
    kind: 'move';
    root: string;
    source: string;
    destRel: string;
};
export declare function decideDrop(payload: DropPayload | null, targetRel: string, targetType: string, panelRoot: string | null): DropAction;
