import { useEffect, useRef } from 'react'
import * as store from './store'

// ---------- 输入桥接口:插入 @引用 文本 ----------
// 插入语义:优先插到编辑器光标处(captureInsertion + insertText,官方 InputActions 契约),
// 只有光标插入被拒(draft 已变/提交中)才退化为末尾追加。绝不整文替换,保护原文。
export interface InputActionsLike {
  captureInsertion?: () => unknown
  insertText?: (text: string, span: unknown) => boolean
  setDraft?: (d: string) => void
}

/** 光标插入,被拒回 false(调用方再退化追加) */
export function insertAtCaret(actions: InputActionsLike, text: string): boolean {
  try {
    if (typeof actions.captureInsertion !== 'function' || typeof actions.insertText !== 'function') return false
    const span = actions.captureInsertion()
    if (span === undefined || span === null) return false
    return actions.insertText(text, span) === true
  } catch {
    return false
  }
}

// ---------- 输入桥(捕获 inputActions) ----------
export function DockBridge(props: { useInput?: (s: unknown) => unknown; inputActions?: InputActionsLike }) {
  const input = props.useInput ? (props.useInput((s: unknown) => s) as { draft?: string }) : undefined
  const actions = props.inputActions
  const draftRef = useRef(input?.draft ?? '')
  draftRef.current = input?.draft ?? ''
  useEffect(() => {
    if (!actions) return
    store.setBridge({
      insert(text: string) {
        // 光标插入优先;被拒才退化末尾追加(仍经 setDraft,但基于真实 draft,不丢原文)
        if (insertAtCaret(actions, text)) return
        if (typeof actions.setDraft !== 'function') return
        const draft = draftRef.current
        const sep = draft === '' || draft.endsWith('\n') ? '' : '\n'
        actions.setDraft(draft + sep + text)
      },
    })
  }, [actions])
  return null
}
