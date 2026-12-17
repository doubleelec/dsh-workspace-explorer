import { ZoomOverlay } from './ZoomOverlay'
import { InlineSvgBlock } from './InlineSvgBlock'
import { MermaidBlock } from './MermaidBlock'
import { resolveEmbeddedMediaRel, isExternalEmbeddedSrc, mediaFileUrl, extOf } from './format'
import type { MdInline, MdNode } from './markdown'
import { FILE_META, DEFAULT_META, GLYPHS, FileSvg } from './icons'
import { isMermaidLang } from './mermaid'
import { tr } from './i18n'
import { Fragment, useState } from 'react'
import { C } from './styles'

export interface MdRenderCtx { root: string; mdRel: string }
export function MdImageBlock(props: { alt: string; rawSrc: string; ctx: MdRenderCtx }) {
  const [loaded, setLoaded] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const resolved = resolveEmbeddedMediaRel(props.rawSrc, props.ctx.mdRel)
  if (resolved === null) return <span className={C('dshwe-md-link')}>{props.alt !== '' ? props.alt : props.rawSrc}</span>
  const external = isExternalEmbeddedSrc(resolved)
  const displayRel = resolved
  const imgSrc = external ? resolved : mediaFileUrl(props.ctx.root, resolved)
  const meta = FILE_META[extOf(displayRel)] ?? DEFAULT_META
  return (
    <span className={C('dshwe-md-imgblock')}>
      <span className={C('dshwe-md-imgbar')}>
        <FileSvg color={meta[0]} glyph={GLYPHS.image} />
        <span
          className={C('dshwe-md-imgsrc')}
          title={`${displayRel}${props.alt !== '' ? `\n${props.alt}` : ''}`}
        >{displayRel}</span>
        {!loaded ? (
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => { setFailed(false); setLoaded(true); setAttempt((a) => a + 1) }}>
            {failed ? tr('md.image.retry') : tr('md.image.render')}
          </button>
        ) : failed ? (
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => { setFailed(false); setAttempt((a) => a + 1) }}>{tr('md.image.retry')}</button>
        ) : (
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => setZoomed(true)}>{tr('md.image.zoom')}</button>
        )}
      </span>
      {loaded ? (
        failed ? (
          <span className={C(C('dshwe-note') + ' ' + C('dshwe-md-imgerr'))}>{tr('md.image.fail')}{props.alt !== '' ? ` — ${props.alt}` : ''}</span>
        ) : (
          <img key={attempt} className={C('dshwe-md-img')} src={imgSrc} alt={props.alt} loading="lazy"
            title={tr('md.image.zoom')}
            onClick={() => setZoomed(true)}
            onError={() => setFailed(true)} />
        )
      ) : null}
      {zoomed ? (
        <ZoomOverlay onClose={() => setZoomed(false)}>
          <span className={C('dshwe-zoom-imgwrap')}>
            <img className={C('dshwe-zoom-img')} src={imgSrc} alt={props.alt} />
          </span>
        </ZoomOverlay>
      ) : null}
    </span>
  )
}

export function renderMdInline(nodes: MdInline[], keyPrefix: string, ctx: MdRenderCtx | null): React.ReactNode[] {
  return nodes.map((n, i) => {
    const key = `${keyPrefix}-${i}`
    if (n.t === 'text') return <Fragment key={key}>{n.text}</Fragment>
    if (n.t === 'code') return <code key={key} className={C('dshwe-md-code')}>{n.text}</code>
    if (n.t === 'link') return <span key={key} className={C('dshwe-md-link')}>{n.text}</span>
    if (n.t === 'img') {
      if (ctx === null) return <span key={key} className={C('dshwe-md-link')}>{n.alt !== '' ? n.alt : n.src}</span>
      return <MdImageBlock key={key} alt={n.alt} rawSrc={n.src} ctx={ctx} />
    }
    if (n.t === 'b') return <strong key={key}>{renderMdInline(n.children, key, ctx)}</strong>
    if (n.t === 'i') return <em key={key}>{renderMdInline(n.children, key, ctx)}</em>
    return <s key={key}>{renderMdInline(n.children, key, ctx)}</s>
  })
}










export function renderMdBlocks(nodes: MdNode[], keyPrefix: string, ctx: MdRenderCtx | null = null): React.ReactNode[] {
  return nodes.map((n, i) => {
    const key = `${keyPrefix}-${i}`
    if (n.t === 'h') {
      const Tag = `h${n.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      return <Tag key={key} className={C('dshwe-md-h') + ` ${C('dshwe-md-h' + n.level)}`}>{renderMdInline(n.inline, key, ctx)}</Tag>
    }
    if (n.t === 'p') return <p key={key} className={C('dshwe-md-p')}>{renderMdInline(n.inline, key, ctx)}</p>
    if (n.t === 'svg') return <InlineSvgBlock key={key} text={n.text} />
    if (n.t === 'code') {
      if (isMermaidLang(n.lang)) return <MermaidBlock key={key} code={n.text} idKey={key} />
      return <pre key={key} className={C('dshwe-md-pre')}>{n.lang !== '' ? <span className={C('dshwe-md-lang')}>{n.lang}</span> : null}<code>{n.text}</code></pre>
    }
    if (n.t === 'quote') return <blockquote key={key} className={C('dshwe-md-quote')}>{renderMdBlocks(n.children, key, ctx)}</blockquote>
    if (n.t === 'hr') return <hr key={key} className={C('dshwe-md-hr')} />
    if (n.t === 'ul') {
      return <ul key={key} className={C('dshwe-md-ul')}>{n.items.map((it, j) => <li key={`${key}-${j}`}>{renderMdInline(it, `${key}-${j}`, ctx)}</li>)}</ul>
    }
    if (n.t === 'ol') {
      return <ol key={key} className={C('dshwe-md-ol')} start={n.start}>{n.items.map((it, j) => <li key={`${key}-${j}`}>{renderMdInline(it, `${key}-${j}`, ctx)}</li>)}</ol>
    }
    if (n.t === 'task') {
      return <ul key={key} className={C('dshwe-md-task')}>{n.items.map((it, j) => (
        <li key={`${key}-${j}`}><span className={C('dshwe-md-check') + (n.checked[j] ? ` ${C('dshwe-md-check-on')}` : '')} aria-hidden="true">{n.checked[j] ? '✓' : ''}</span>{renderMdInline(it, `${key}-${j}`, ctx)}</li>
      ))}</ul>
    }
    // table
    return (
      <div key={key} className={C('dshwe-md-tablewrap')}>
        <table className={C('dshwe-md-table')}>
          <thead><tr>{n.head.map((c, j) => <th key={`${key}-h${j}`}>{renderMdInline(c, `${key}-h${j}`, ctx)}</th>)}</tr></thead>
          <tbody>{n.rows.map((r, j) => <tr key={`${key}-r${j}`}>{r.map((c, k) => <td key={`${key}-r${j}c${k}`}>{renderMdInline(c, `${key}-r${j}c${k}`, ctx)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    )
  })
}










