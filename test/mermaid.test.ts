import { describe, expect, it } from 'vitest'
import { buildMermaidInitConfig, isMermaidLang, MERMAID_CDN_URLS, __resetMermaidCacheForTest } from '../src/client/mermaid'
import { cloneZoomSvg } from '../src/client/mermaid'

describe('isMermaidLang', () => {
  it('matches mermaid case-insensitively', () => {
    expect(isMermaidLang('mermaid')).toBe(true)
    expect(isMermaidLang('Mermaid')).toBe(true)
    expect(isMermaidLang('  MERMAID  ')).toBe(true)
  })

  it('rejects other langs', () => {
    expect(isMermaidLang('ts')).toBe(false)
    expect(isMermaidLang('')).toBe(false)
    expect(isMermaidLang('mermaid2')).toBe(false)
  })
})

describe('mermaid CDN config', () => {
  it('has a fallback mirror', () => {
    expect(MERMAID_CDN_URLS.length).toBeGreaterThanOrEqual(2)
    expect(MERMAID_CDN_URLS[0]).toContain('mermaid')
    __resetMermaidCacheForTest()
  })
})

describe('buildMermaidInitConfig', () => {
  it('enables htmlLabels with panel font so measure matches display', () => {
    const cfg = buildMermaidInitConfig('dark') as { flowchart: { htmlLabels: boolean; useMaxWidth: boolean }; fontFamily: string }
    expect(cfg.flowchart.htmlLabels).toBe(true)
    expect(cfg.flowchart.useMaxWidth).toBe(false)
    expect(cfg.fontFamily).toContain('PingFang SC')
  })

  it('uses comfortable default spacing; tight charts opt out per-chart via init directive', () => {
    const cfg = buildMermaidInitConfig('dark') as { flowchart: { nodeSpacing: number; rankSpacing: number; padding: number } }
    expect(cfg.flowchart.nodeSpacing).toBe(35)
    expect(cfg.flowchart.rankSpacing).toBe(40)
    expect(cfg.flowchart.padding).toBe(12)
  })

  it('disables useMaxWidth at root and per-diagram so CSS owns fit vs actual-size', () => {
    const cfg = buildMermaidInitConfig('dark') as {
      useMaxWidth: boolean
      flowchart: { useMaxWidth: boolean }
      sequence: { useMaxWidth: boolean; actorFontFamily: string }
    }
    // svg 带自然尺寸输出,CSS 默认 max-width:100% 看全貌,
    // 点「实际尺寸」才按自然像素滚动看——配置层不放大字号
    expect(cfg.useMaxWidth).toBe(false)
    expect(cfg.flowchart.useMaxWidth).toBe(false)
    expect(cfg.sequence.useMaxWidth).toBe(false)
    expect(cfg.sequence.actorFontFamily).toContain('PingFang SC')
  })
})

describe('cloneZoomSvg', () => {
  // 回归(0.13.11→0.13.12):放大克隆绝不能剥内联 style——mermaid 节点定位/
  // label 排版全靠它,剥了 style 数立刻归零、图当场乱套。
  const sample = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="200" height="120">'
    + '<g class="node" transform="translate(100,50)" style="cursor:pointer">'
    + '<rect x="-40" y="-20" width="80" height="40" style="fill:#1f6feb"></rect>'
    + '<foreignObject width="80" height="40"><div xmlns="http://www.w3.org/1999/xhtml" style="display:table-cell">A</div></foreignObject>'
    + '</g></svg>'

  it('returns the SVG unchanged (styles and root attrs preserved)', () => {
    const out = cloneZoomSvg(sample)
    expect(out).toBe(sample)
    expect((out.match(/\sstyle="/g) ?? []).length).toBe(3)
    expect(out).toContain('viewBox="0 0 200 120"')
    expect(out).toContain('width="200"')
  })

  it('passes empty input through', () => {
    expect(cloneZoomSvg('')).toBe('')
  })
})
