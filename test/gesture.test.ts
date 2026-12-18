import { describe, expect, it } from 'vitest'
import { ARM_MS, MENU_MS, decideGesture, isSignificantMove } from '../src/client/gesture'

describe('file-row gesture decision core', () => {
  it('stays idle before the arm threshold', () => {
    expect(decideGesture('idle', { elapsed: ARM_MS - 1, dx: 0, dy: 0 })).toBe('idle')
  })

  it('cancels a press that moves significantly before 400ms', () => {
    expect(decideGesture('idle', { elapsed: 300, dx: 30, dy: 0 })).toBe('cancelled')
  })

  it('arms at 400ms when the finger stays within tolerance', () => {
    expect(decideGesture('idle', { elapsed: ARM_MS, dx: 6, dy: 6 })).toBe('armed')
  })

  it('opens the menu at 1200ms without significant movement', () => {
    expect(decideGesture('armed', { elapsed: MENU_MS, dx: 0, dy: 0 })).toBe('menu')
  })

  it('treats movement isotropically across axes', () => {
    expect(isSignificantMove(11, 0)).toBe(true)
    expect(isSignificantMove(0, 11)).toBe(true)
    expect(isSignificantMove(-11, 11)).toBe(true)
    expect(isSignificantMove(6, 6)).toBe(false)
    expect(isSignificantMove(10, 10)).toBe(true)
  })

  it('switches to dragging on significant movement after arming', () => {
    expect(decideGesture('armed', { elapsed: 500, dx: 40, dy: 0 })).toBe('dragging')
    expect(decideGesture('dragging', { elapsed: MENU_MS, dx: 0, dy: 0 })).toBe('dragging')
  })

  it('never leaves menu once opened', () => {
    expect(decideGesture('menu', { elapsed: 5000, dx: 100, dy: 100 })).toBe('menu')
  })
})
