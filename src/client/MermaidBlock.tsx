import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cloneZoomSvg, loadMermaid } from './mermaid'
import { C } from './styles'
import { tr } from './i18n'
import { ZoomOverlay } from './ZoomOverlay'

export function MermaidBlock(props: { code: string; idKey: string }) {
  const [state, setState] = useState<'idle' | 'rendering' | 'ok' | 'error'>('idle')
  const [errMsg, setErrMsg] = useState('')
  const [showSource, setShowSource] = useState(false)
  // 默认 fit 看全貌;字小就点「实际尺寸」滚动看细节(记忆在组件内,切图重置)
  const [fullSize, setFullSize] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [zoomSvg, setZoomSvg] = useState('')
  const hostRef = useRef<HTMLDivElement | null>(null)
  const codeRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const renderNow = useCallback((): void => {
    setErrMsg('')
    // 时序修复:此前先 setState('loading') 再等一帧、写内容后零等待就 run,
    // htmlLabels 的 foreignObject 尚未排版,dagre 读到零尺寸,边路由报
    // "Could not find a suitable point for the given distance"——总是第一次失败。
    // 新顺序:同步提交可见性 → 写内容 → 等字体+两帧排版 → 零尺寸门禁 → run。
    try {
      flushSync(() => { setShowSource(false); setState('rendering') })
    } catch {
      // flushSync 在并发渲染上下文不可用时回落到普通 setState
      setShowSource(false)
      setState('rendering')
    }
    loadMermaid()
      .then(async (api) => {
        if (!codeRef.current) throw new Error('mermaid host missing')
        codeRef.current.removeAttribute('data-processed')
        codeRef.current.textContent = props.code
        // CJK 首字 race:等字体就绪再量,否则 label 偏小/为零
        try {
          await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready
        } catch { /* 老浏览器无 document.fonts,忽略 */ }
        // 等两帧,让 foreignObject labels 完成一轮真实排版
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        if (!codeRef.current) throw new Error('mermaid host missing')
        // 零尺寸门禁:容器无尺寸时 run 必失败,最多再等 3 帧
        for (let i = 0; i < 3; i++) {
          const r = codeRef.current.getBoundingClientRect()
          if (r.width > 0 && r.height > 0) break
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          if (!codeRef.current) throw new Error('mermaid host missing')
        }
        if (!codeRef.current) throw new Error('mermaid host missing')
        {
          const r = codeRef.current.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) throw new Error('preview host has no size yet, retry')
        }
        await api.run({ nodes: [codeRef.current] })
        setState('ok')
      })
      .catch((err) => { setErrMsg(String((err as Error)?.message ?? err)); setState('error') })
  }, [props.code])
  // 放大:把已渲染的 svg 整段 outerHTML 克隆进全屏层(零尺寸回落源码),不二次
  // 走 mermaid.run。cloneZoomSvg 原样返回——节点定位/label 排版大量靠内联
  // style,剥 style(0.13.11)会当场乱套;根 width/height 原样保留,由放大层
  // CSS 的 max-width 规则统一限宽,不碰图内部任何结构。
  const openZoom = (): void => {
    const svg = hostRef.current?.querySelector('svg')
    setZoomSvg(svg ? cloneZoomSvg(svg.outerHTML) : '')
    setZoomed(true)
  }
  // 切换文件时重置(同一组件复用 idKey 变化即新图表)
  useEffect(() => { setState('idle'); setErrMsg(''); setShowSource(false); setFullSize(false); setZoomed(false); setZoomSvg('') }, [props.code])
  // 进视口自动渲染:块滚到可见区才拉 Mermaid CDN 并 run(整篇打开不被多块图表拖慢;
  // 块在屏外不加载,失败时保留下方「重试」按钮)。无 IntersectionObserver 时直接渲染。
  const autoTriedRef = useRef(false)
  useEffect(() => {
    if (state !== 'idle' || autoTriedRef.current) return
    // hostRef 所在的 svg 容器在 idle 时 display:none,IO 永不触发;
    // 观察始终可见的外层块容器 rootRef,触发后再 renderNow。
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { autoTriedRef.current = true; renderNow(); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { autoTriedRef.current = true; io.disconnect(); renderNow() }
    }, { rootMargin: '240px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [state, props.code])
  return (
    <div ref={rootRef} className={C('dshwe-mm') + (fullSize ? ` ${C('dshwe-mm-full')}` : '')}>
      <div className={C('dshwe-mm-bar')}>
        <span className={C('dshwe-md-lang')}>mermaid</span>
        {state === 'idle' ? (
          <button type="button" className={C('dshwe-prevbtn')} onClick={renderNow}>{tr('mermaid.render')}</button>
        ) : state === 'rendering' ? (
          <span className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('mermaid.loading')}</span>
        ) : state === 'ok' ? (
          <span className={C('dshwe-mm-btns')}>
            <button type="button" className={C('dshwe-prevbtn')} onClick={openZoom}>{tr('mermaid.zoom')}</button>
            <button type="button" className={C('dshwe-prevbtn') + (fullSize ? ` ${C('dshwe-prevbtn-on')}` : '')} onClick={() => setFullSize((v) => !v)}>
              {fullSize ? tr('mermaid.fit') : tr('mermaid.full')}
            </button>
            <button type="button" className={C('dshwe-prevbtn')} onClick={() => setShowSource((v) => !v)}>
              {showSource ? tr('mermaid.diagram') : tr('mermaid.source')}
            </button>
          </span>
        ) : (
          <button type="button" className={C('dshwe-prevbtn')} onClick={renderNow}>{tr('mermaid.retry')}</button>
        )}
      </div>
      {state === 'error' ? <div className={C('dshwe-note dshwe-note-err')}>{tr('mermaid.fail')}{errMsg}</div> : null}
      <div ref={hostRef} className={C('dshwe-mm-svg')} style={{ display: (state === 'rendering' || state === 'ok') && !showSource ? undefined : 'none' }}
        onClick={() => { if (state === 'ok' && !showSource) openZoom() }}
        title={state === 'ok' && !showSource ? tr('mermaid.zoom') : undefined}>
        <div ref={codeRef} className="mermaid">{props.code}</div>
      </div>
      {(state === 'idle' || state === 'error' || (state === 'ok' && showSource)) ? (
        <pre className={C('dshwe-md-pre')}><code>{props.code}</code></pre>
      ) : null}
      {zoomed ? (
        <ZoomOverlay onClose={() => setZoomed(false)}>
          {zoomSvg !== '' ? <span className={C('dshwe-zoom-svg')} dangerouslySetInnerHTML={{ __html: zoomSvg }} /> : <pre className={C('dshwe-md-pre')}><code>{props.code}</code></pre>}
        </ZoomOverlay>
      ) : null}
    </div>
  )
}
