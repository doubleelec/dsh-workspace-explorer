import { describe, expect, it } from 'vitest'
import { ARM_MS, MENU_MS, decideDrop, decideGesture, isSignificantMove, isSelfOrSubtree } from '../src/client/gesture'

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

  it('opens the menu at the static-hold delay without significant movement', () => {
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

describe('drop routing', () => {
  it('moves a file into a folder', () => {
    expect(decideDrop({ root: '/ws', rel: 'a.txt', type: 'file' }, 'src', 'directory', '/ws'))
      .toEqual({ kind: 'move', root: '/ws', source: 'a.txt', destRel: 'src' })
  })

  it('moves a folder into another folder', () => {
    expect(decideDrop({ root: '/ws', rel: 'pkg', type: 'directory' }, 'src', 'directory', '/ws'))
      .toEqual({ kind: 'move', root: '/ws', source: 'pkg', destRel: 'src' })
  })

  it('ignores file targets', () => {
    expect(decideDrop({ root: '/ws', rel: 'a.txt', type: 'file' }, 'b.txt', 'file', '/ws'))
      .toEqual({ kind: 'ignore' })
  })

  it('ignores self and subtree drops', () => {
    expect(isSelfOrSubtree('pkg', 'pkg')).toBe(true)
    expect(isSelfOrSubtree('pkg', 'pkg/sub')).toBe(true)
    expect(isSelfOrSubtree('pkg', 'pkg2')).toBe(false)
    expect(decideDrop({ root: '/ws', rel: 'pkg', type: 'directory' }, 'pkg', 'directory', '/ws'))
      .toEqual({ kind: 'ignore' })
    expect(decideDrop({ root: '/ws', rel: 'pkg', type: 'directory' }, 'pkg/sub', 'directory', '/ws'))
      .toEqual({ kind: 'ignore' })
  })

  it('ignores missing and cross-root payloads', () => {
    expect(decideDrop(null, 'src', 'directory', '/ws')).toEqual({ kind: 'ignore' })
    expect(decideDrop({ root: '/other', rel: 'a.txt', type: 'file' }, 'src', 'directory', '/ws'))
      .toEqual({ kind: 'ignore' })
  })
})
