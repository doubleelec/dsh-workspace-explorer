declare module 'react-dom' {
  import type { ReactNode } from 'react'
  export function flushSync<R>(fn: () => R): R
  export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactNode
}
