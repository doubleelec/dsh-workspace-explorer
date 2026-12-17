import { useState } from 'react'
import { mediaFileUrl, mediaTypeOf } from './format'
import { C } from './styles'
import { ZoomOverlay } from './ZoomOverlay'

/** 独立图片文件预览:适应容器双限显示;单击进共用放大层(ZoomOverlay,按屏宽放大
 *  ——与 md 内嵌图/Mermaid 同一套放大行为,点任意处/Esc 关闭),不再按原图自然
 *  尺寸溢出滚动;中键/ctrl+点击在新标签页打开原图(保留原能力,不与单击放大抢)。
 *  fit 态只在预览框内自适应,不离开当前页。 */
export function ZoomableImage({ src, alt }: { src: string; alt: string }): React.ReactNode {
  const [zoomed, setZoomed] = useState(false)
  const [broken, setBroken] = useState(false)
  if (broken) {
    return <div className={C('dshwe-media-imgwrap')}>
      <div className={C('dshwe-note')}>{alt}</div>
    </div>
  }
  return (
    <>
      <div className={C('dshwe-media-imgwrap')}>
        <img
          className={C('dshwe-media-img')}
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setBroken(true)}
          onClick={(e) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey) { e.preventDefault(); window.open(src, '_blank', 'noopener'); return }
            setZoomed(true)
          }}
          onDoubleClick={() => setZoomed(true)}
          title="点击按屏宽放大 · Ctrl/中键点击在新标签页打开原图"
        />
      </div>
      {zoomed ? (
        <ZoomOverlay onClose={() => setZoomed(false)}>
          <span className={C('dshwe-zoom-imgwrap')}>
            <img className={C('dshwe-zoom-img')} src={src} alt={alt} />
          </span>
        </ZoomOverlay>
      ) : null}
    </>
  )
}

/** 媒体文件(图片/PDF/音/视)用浏览器原生元素渲染:字节走宿主受限路由(api/media),
 *  不引任何渲染库;非媒体返回 undefined(走文本预览)。 */
export function MediaPreview(props: { root: string; rel: string; name: string }): React.ReactNode | null {
  const mt = mediaTypeOf(props.name)
  if (mt === undefined) return null
  const src = mediaFileUrl(props.root, props.rel)
  const [probe, setProbe] = useState<string | null>(null)
  const onError = (e: React.SyntheticEvent<HTMLMediaElement | HTMLImageElement | HTMLIFrameElement>): void => {
    const el = e.currentTarget as HTMLMediaElement
    const code = el.error?.code
    const msg = el.error?.message ?? ''
    const label = code === 1 ? 'ABORTED' : code === 2 ? 'NETWORK' : code === 3 ? 'DECODE' : code === 4 ? 'SRC_NOT_SUPPORTED' : 'UNKNOWN'
    setProbe((prev) => `${prev ?? ''}\nmedia.error code=${code ?? '?'} (${label})${msg ? ' · ' + msg : ''}`)
  }
  const probeLine = probe === null ? null : <div className={C('dshwe-note')} style={{ fontFamily: 'monospace', fontSize: 11, whiteSpace: 'pre-wrap' }}>{probe}</div>
  if (mt.startsWith('image/')) {
    return <ZoomableImage src={src} alt={props.name} />}
  if (mt === 'application/pdf') {
    return <><iframe className={C('dshwe-media-pdf')} src={src} title={props.name} onError={onError} />{probeLine}</>
  }
  if (mt.startsWith('audio/')) {
    return <><audio className={C('dshwe-media-av')} controls preload="metadata" src={src} onError={onError} />{probeLine}</>
  }
  return <><video className={C('dshwe-media-av')} controls preload="metadata" src={src} onError={onError} />{probeLine}</>
}
