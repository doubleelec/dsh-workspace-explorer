import { useEffect, useState } from 'react'
import styles from './panel.module.css'
import { api } from './hostApi'
import { FOLDER_D } from './icons'
import { tr } from './i18n'
import * as store from './store'

const C = (k: string): string => styles[k] ?? k

/** 胶囊文案:当前 Git 分支(有仓库显示「当前分支：xxx」,无仓库回退原标题)。 */
export function useGitBranchLabel(): string {
  const cwd = store.useActiveCwd()
  const [branch, setBranch] = useState<string | null>(null)
  const [detached, setDetached] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    const poll = async (): Promise<void> => {
      if (!cwd) { setBranch(null); setDetached(null); return }
      try {
        const res = await api<{ ok: boolean; branch?: string | null; detachedSha?: string | null }>('branch', { root: cwd })
        if (cancelled) return
        if (res.ok) { setBranch(res.branch ?? null); setDetached(res.detachedSha ?? null) }
        else { setBranch(null); setDetached(null) }
      } catch { if (!cancelled) { setBranch(null); setDetached(null) } }
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, 3000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [cwd])
  if (branch) return tr('drawer.branch', { name: branch })
  if (detached) return tr('drawer.branchDetached', { sha: detached })
  return tr('drawer.label')
}

export function HeaderAction() {
  const on = store.useOpen()
  const label = useGitBranchLabel()
  return (
    <button type="button" data-dshwe-toggle="" className={C('dshwe-hicon') + (on ? ` ${C('dshwe-hicon-on')}` : '')}
      onClick={() => store.setOpen(!store.getOpen())} title={tr('drawer.tip')} aria-label={tr('drawer.open')} aria-expanded={on}>
      <span>{label}</span>
      <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true">
        <path d={FOLDER_D} fill="currentColor" />
      </svg>
    </button>
  )
}
