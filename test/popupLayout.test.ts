import { describe, expect, it } from 'vitest'
import { autoPopupBottom, autoPopupHeight, autoPopupTop, autoPopupWidth, clampPopupHeight, clampPopupWidth, clampStoredHeight, clampStoredWidth, loadManualHeight, loadManualWidth, parseTitlebarHeight, saveManualHeight, saveManualWidth } from '../src/client/popupLayout'

describe('autoPopupHeight', () => {
  it('uses the measured space when it fits', () => {
    expect(autoPopupHeight(100, 700, 800)).toBe(600)
  })

  it('floors at 320 when space is tight (short popup root cause)', () => {
    expect(autoPopupHeight(100, 200, 800)).toBe(320)
  })

  it('caps at viewport minus top margin', () => {
    expect(autoPopupHeight(100, 5000, 800)).toBe(684)
  })

  it('never goes below min even when the viewport is tiny', () => {
    // 保底优先:maxH=max(320, 800-700-16)=320,want=50 被 minH 抬到 320(旧教训:矮弹窗只剩几行)
    expect(autoPopupHeight(700, 750, 800)).toBe(320)
  })
})

describe('clampPopupHeight', () => {
  it('rounds and clamps the manual height into range', () => {
    expect(clampPopupHeight(500.6, 100, 800)).toBe(501)
    expect(clampPopupHeight(10, 100, 800)).toBe(320)
    expect(clampPopupHeight(5000, 100, 800)).toBe(684)
  })
})

describe('manual height storage', () => {
  it('is a safe no-op without window (node env)', () => {
    expect(loadManualHeight()).toBe(null)
    expect(() => saveManualHeight(500)).not.toThrow()
    expect(() => saveManualHeight(null)).not.toThrow()
  })
})

describe('clampPopupWidth', () => {
  it('rounds and clamps the manual width into range', () => {
    expect(clampPopupWidth(400.6, 1280)).toBe(401)
    expect(clampPopupWidth(100, 1280)).toBe(280)
    expect(clampPopupWidth(5000, 1280)).toBe(1248)
  })

  it('never goes below min even when the viewport is tiny', () => {
    expect(clampPopupWidth(200, 300)).toBe(280)
  })
})

describe('manual width storage', () => {
  it('is a safe no-op without window (node env)', () => {
    expect(loadManualWidth()).toBe(null)
    expect(() => saveManualWidth(400)).not.toThrow()
    expect(() => saveManualWidth(null)).not.toThrow()
  })
})

describe('clampStoredHeight/clampStoredWidth', () => {
  it('passes null through (falls back to auto/preset size)', () => {
    expect(clampStoredHeight(null, 100, 800)).toBe(null)
    expect(clampStoredWidth(null, 1280)).toBe(null)
  })

  it('clamps a stale oversized value into the current viewport', () => {
    // 旧值来自大显示器,当前视口只能容纳 684 高 / 1248 宽
    expect(clampStoredHeight(2000, 100, 800)).toBe(684)
    expect(clampStoredWidth(2000, 1280)).toBe(1248)
  })

  it('keeps an in-range stored value intact', () => {
    expect(clampStoredHeight(500, 100, 800)).toBe(500)
    expect(clampStoredWidth(400, 1280)).toBe(400)
  })
})

describe('default geometry (cover pill / overlap composer / 55% width)', () => {
  it('autoPopupTop anchors to viewport top on web, below the system titlebar on desktop', () => {
    expect(autoPopupTop()).toBe(8)
    expect(autoPopupTop(null)).toBe(8)
    expect(autoPopupTop(0)).toBe(8)
    // 桌面正式契约:标题栏高度作下限(与 header.top 取大),不压住系统按钮
    expect(autoPopupTop(8, 36)).toBe(36)
    expect(autoPopupTop(8, 48)).toBe(48)
    expect(autoPopupTop(36, null)).toBe(36)
    expect(autoPopupTop(null, 40)).toBe(40)
  })

  it('parseTitlebarHeight parses the desktop titlebar CSS var', () => {
    expect(parseTitlebarHeight('36px')).toBe(36)
    expect(parseTitlebarHeight(' 48px ')).toBe(48)
    expect(parseTitlebarHeight('')).toBe(null)
    expect(parseTitlebarHeight(null)).toBe(null)
    expect(parseTitlebarHeight('abc')).toBe(null)
  })

  it('autoPopupBottom overlaps the composer by at most half a text line', () => {
    expect(autoPopupBottom(700, 900)).toBe(712)
    expect(autoPopupBottom(null, 900)).toBe(852)
  })

  it('autoPopupWidth takes 55% of the conversation column', () => {
    expect(autoPopupWidth(1200, 1600, 384)).toBe(660)
    expect(autoPopupWidth(null, 1600, 384)).toBe(384)
    expect(autoPopupWidth(300, 1600, 384)).toBe(280)
  })
})
