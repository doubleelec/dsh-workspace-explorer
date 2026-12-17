import { useState } from 'react'
import { C } from './styles'
import { tr } from './i18n'
import { ZoomOverlay } from './ZoomOverlay'

/**
 * 裸 SVG 清洗后注入:剥 script/foreignObject、on* 事件属性、javascript: 链接,
 * 其余原样。清洗只删危险部分,不重写结构(保持原图外观);删空则回落源码文本。
 */
export function sanitizeInlineSvg(raw: string): string {
  let s = raw
  s = s.replace(/<script[\s\S]*?<\/script\s*>/gi, '')
  s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
  s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  s = s.replace(/\s(?:href|xlink:href)\s*=\s*("|')(?:\s*javascript:[^"']*)\1/gi, '')
  s = s.replace(/\s(?:href|xlink:href)\s*=\s*javascript:[^\s>]*/gi, '')
  return s.trim() === '' ? '' : s
}

/** 裸 SVG 块:清洗后在边框内注入(与 Mermaid/图片同框风格),点图放大看全文。 */
export function InlineSvgBlock(props: { text: string }) {
  const [zoomed, setZoomed] = useState(false)
  const clean = sanitizeInlineSvg(props.text)
  if (clean === '') return <pre className={C('dshwe-md-pre')}><code>{props.text}</code></pre>
  return (
    <div className={C('dshwe-md-imgblock')}>
      <div className={C('dshwe-mm-svg')} onClick={() => setZoomed(true)} title={tr('md.image.zoom')} style={{ cursor: 'zoom-in' }}>
        <span dangerouslySetInnerHTML={{ __html: clean }} />
      </div>
      {zoomed ? (
        <ZoomOverlay onClose={() => setZoomed(false)}>
          <span className={C('dshwe-zoom-svg')} dangerouslySetInnerHTML={{ __html: clean }} />
        </ZoomOverlay>
      ) : null}
    </div>
  )
}
