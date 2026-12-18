// Pure decision core for file-row press gestures.
// Kept independent of React so timing and movement thresholds are testable
// without rendering the panel.

export const ARM_MS = 400
export const MENU_MS = 1200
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
