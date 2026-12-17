import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { C } from './styles'
import { tr } from './i18n'

/** 放大查看层(内嵌图片/Mermaid 共用):内容经 Portal 挂到 <body>,固定全屏居中展示,
 *  点任意处或 Esc 关闭;SVG 按原生尺寸等比放大(矢量渲染,放大不糊)。
 *  关键:本层盖在弹窗之上——pointerdown 必须在捕获阶段拦下 stopPropagation,
 *  否则 DrawerRoot 的「点外部关弹窗」(document 捕获 pointerdown)会把关放大这一下
 *  当成点外部、连弹窗一起关掉;Esc 同理要在捕获阶段拦,免得被弹窗的 Esc 关窗逻辑抢先。
 *  注意别拦 click:React 17+ 的事件委托挂在根容器上,窗口捕获阶段 stopPropagation
 *  会让本层自己的 onClick 永远收不到(0.13.8 的回归:光标是 zoom-out 但点不动)。
 *  click 不需要拦——DrawerRoot 只听 pointerdown,不听 click,放行 click 不会关弹窗。 */
export function ZoomOverlay(props: { onClose: () => void; children: React.ReactNode }) {
  const onCloseRef = useRef(props.onClose)
  onCloseRef.current = props.onClose
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.stopImmediatePropagation()
      onCloseRef.current()
    }
    const onDown = (e: PointerEvent): void => { e.stopPropagation() }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [])
  return createPortal(
    <div className={C('dshwe-zoom')} role="dialog" aria-modal="true" onClick={props.onClose}>
      <div className={C('dshwe-zoom-hint')}>{tr('zoom.hint')}</div>
      {props.children}
    </div>,
    document.body,
  )
}
