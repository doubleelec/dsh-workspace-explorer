// Pure decision core for file-row press gestures.
// Kept independent of React so timing and movement thresholds are testable
// without rendering the panel.

export const ARM_MS = 400
// Static-hold menu delay. Generous on purpose: the whole armed window
// (400ms..2000ms) is the opportunity to start a drag.
export const MENU_MS = 2000
// Approximately one third of a file row's height (~29px in panel.module.css).
export const MOVE_TOLERANCE = 10

export type GesturePhase = 'idle' | 'armed' | 'dragging' | 'menu' | 'cancelled'

export interface GestureSample {
  elapsed: number
  dx: number
  dy: number
}

// Isotropic: one threshold for every direction, not per-axis.
export function isSignificantMove(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > MOVE_TOLERANCE
}

export function decideGesture(
  phase: GesturePhase,
  sample: GestureSample,
): GesturePhase {
  if (phase === 'menu' || phase === 'dragging' || phase === 'cancelled') return phase
  const moved = isSignificantMove(sample.dx, sample.dy)
  // Before the arm threshold, significant movement cancels the press: no drag, no menu.
  if (sample.elapsed < ARM_MS) return moved ? 'cancelled' : 'idle'
  if (moved) return 'dragging'
  if (sample.elapsed >= MENU_MS) return 'menu'
  return 'armed'
}

export interface DropPayload {
  root?: string | null
  rel?: string
  type?: string
}

// True when rel is the source itself or inside the source directory.
export function isSelfOrSubtree(sourceRel: string, targetRel: string): boolean {
  const source = sourceRel.replace(/^\/+|\/+$/g, '')
  const target = targetRel.replace(/^\/+|\/+$/g, '')
  if (source === '') return false
  return target === source || target.startsWith(source + '/')
}

export type DropAction =
  | { kind: 'ignore' }
  | { kind: 'move'; root: string; source: string; destRel: string }

// Folder rows are the only valid move target. Files, self/subtree drops,
// missing payloads and cross-root payloads are ignored.
export function decideDrop(
  payload: DropPayload | null,
  targetRel: string,
  targetType: string,
  panelRoot: string | null,
): DropAction {
  if (payload === null || payload.rel === undefined || payload.rel === '') return { kind: 'ignore' }
  if (targetType !== 'directory') return { kind: 'ignore' }
  const root = payload.root ?? panelRoot
  if (root === null || root === '') return { kind: 'ignore' }
  if (panelRoot !== null && root !== panelRoot) return { kind: 'ignore' }
  const destRel = targetRel.replace(/^\/+|\/+$/g, '')
  if (payload.rel === destRel || isSelfOrSubtree(payload.rel, destRel)) return { kind: 'ignore' }
  return { kind: 'move', root, source: payload.rel, destRel }
}
