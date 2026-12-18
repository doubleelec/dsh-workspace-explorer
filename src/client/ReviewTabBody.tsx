import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  basename,
  changedFileRelLocal,
  changesDiffUrl,
  changesSummaryUrl,
  isChangesDiffLike,
  isChangesSummaryLike,
  sessionFileAddressLocal,
} from './format'
import type { ChangedFileLike, ChangesDiffLike, ChangesReviewCoordinates, ChangesSummaryLike } from './format'
import { tr } from './i18n'
import { requestPreviewOpen } from './previewState'
import { DiffHunks } from './reviewDiff'
import * as store from './store'
import { C } from './styles'
import {
  closeTabAfterHandoff,
  collapseSidebarIfExpanded,
  hideSidebarColumn,
} from './takeover'

/** 拉宿主 changes-review 的摘要/对比(与宿主 HostReadStore 同款:按 URL fetch 一次,失败态可重试)。 */
async function fetchChangesJson(url: string): Promise<unknown | null> {
  const res = await fetch(url)
  if (!res.ok) return null
  return res.json() as Promise<unknown>
}

interface ReviewFileState {
  summary: ChangesSummaryLike | null
  summaryErr: string | null
  index: number
  split: boolean
  wrap: boolean
  diff: ChangesDiffLike | null
  diffErr: string | null
  loading: boolean
}

/** changes-review 正文:文件切换 + 统一/双列对比 + 打开文件本身(走本插件 file tab)。 */
export function ReviewTabBody(props: {
  coords: ChangesReviewCoordinates
  navParams?: { index?: number }
  revision: number
  sessionId?: string
  tabActions?: { bindCommands?: (c: { refresh?: () => void }) => unknown; openResource?: (address: string, options?: { params?: { line?: number } }) => void; close?: () => void }
}) {
  const { coords, sessionId, tabActions, revision } = props
  const activeSessionId = sessionId ?? coords.sessionId
  const [st, setSt] = useState<ReviewFileState>({ summary: null, summaryErr: null, index: 0, split: true, wrap: false, diff: null, diffErr: null, loading: true })
  const navIndex = typeof props.navParams?.index === 'number' && Number.isSafeInteger(props.navParams.index) && props.navParams.index >= 0 ? props.navParams.index : undefined
  const stRef = useRef(st)
  stRef.current = st
  const loadedRef = useRef<string>('')
  const loadSeq = useCallback((seq: number, index: number, force = false): void => {
    const key = `${coords.sessionId}/${seq}/${index}`
    if (!force && loadedRef.current === key) return
    loadedRef.current = key
    setSt((prev) => ({ ...prev, loading: true, diffErr: null, index }))
    void (async (): Promise<void> => {
      try {
        const sumRaw = await fetchChangesJson(changesSummaryUrl(coords.sessionId, seq))
        if (!isChangesSummaryLike(sumRaw)) { setSt((prev) => ({ ...prev, loading: false, summaryErr: 'missing' })); return }
        const summary = sumRaw
        const cur = stRef.current
        const nextIndex = summary.files[cur.index] !== undefined ? cur.index : 0
        const diffRaw = await fetchChangesJson(changesDiffUrl(coords.sessionId, seq, nextIndex))
        if (!isChangesDiffLike(diffRaw)) { setSt((prev) => ({ ...prev, loading: false, summary, summaryErr: null, index: nextIndex, diffErr: 'missing' })); return }
        setSt((prev) => ({ ...prev, loading: false, summary, summaryErr: null, index: nextIndex, diff: diffRaw, diffErr: null }))
      } catch (err) {
        setSt((prev) => ({ ...prev, loading: false, summaryErr: String((err as Error)?.message ?? err) }))
      }
    })()
  }, [coords.sessionId])
  useEffect(() => {
    const want = navIndex ?? stRef.current.index
    loadSeq(coords.seq, want)
    // 单文件时默认直达文件本身(点开即见文件,不必再点一次);多文件保留对比页供切换。
    // 自动打开一次为限:revise 变化或用户手动留在对比页时不重��跳转。
  }, [loadSeq, coords.seq, navIndex, revision])
  useEffect(() => {
    if (!tabActions?.bindCommands) return
    return tabActions.bindCommands({
      refresh: () => { loadSeq(coords.seq, stRef.current.index, true) },
    }) as () => void
  }, [tabActions, loadSeq, coords.seq])

  const summary = st.summary
  const files = summary?.files ?? []
  const file: ChangedFileLike | undefined = files[st.index]
  // 点击具体已改文件时命中转交:宿主以 params.index 指定文件,摘要就绪后把该
  // 文件送进弹窗「预览」页并关掉本 review 标签;无 index(点标题看全部)时保留
  // 对比页。单文件自动打开归一到同一转交(不再经 openResource 开右侧栏标签)。
  // 二进制/超大/工作区外文件无法在弹窗预览页显示,保留对比页兜底。
  const handedOffRef = useRef('')
  const willHandOff = summary !== null && (navIndex !== undefined || files.length === 1)
  // 同 FileTabBody:布局阶段转交,赶在首帧绘制前关掉 review 标签并收起整列。
  useLayoutEffect(() => {
    if (summary === null) return
    if (navIndex === undefined && files.length !== 1) return
    const target = navIndex !== undefined ? files[navIndex] : files[0]
    if (target === undefined || target.binary === true || target.oversized === true) return
    const handoffKey = `${coords.sessionId}/${coords.seq}/${navIndex ?? 'single'}`
    if (handedOffRef.current === handoffKey) return
    const cwd = store.getSessionCwd(activeSessionId) ?? undefined
    const rel = changedFileRelLocal(cwd, target.path)
    if (!cwd || rel === undefined) return
    handedOffRef.current = handoffKey
    hideSidebarColumn()
    requestPreviewOpen(cwd, rel, basename(target.path), activeSessionId)
    store.setOpen(true)
    closeTabAfterHandoff(tabActions?.close)
    collapseSidebarIfExpanded()
  }, [summary, navIndex, files, coords.sessionId, coords.seq, activeSessionId, tabActions])
  const counts = (f: ChangedFileLike): string => f.binary === true ? tr('review.binary') : f.oversized === true ? tr('review.oversized') : `${tr('review.added', { n: f.added })} ${tr('review.deletedLines', { n: f.deleted })}`

  // 接管零渲染(review):会转交时首帧不渲染对比内容,避免宿主展开整列那帧可见。
  if (willHandOff) return null

  const body = ((): React.ReactNode => {
    if (st.loading && summary === null) return <div className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('review.loading')}</div>
    if (summary === null) return <div className={C('dshwe-note dshwe-note-err')}>{st.summaryErr === 'missing' ? tr('review.missing') : tr('review.loadFail') + (st.summaryErr ?? '')}</div>
    if (file === undefined) return <div className={C('dshwe-note')}>{tr('review.missing')}</div>
    if (file.binary === true) return <div className={C('dshwe-note')}>{tr('review.binary')}</div>
    if (file.oversized === true) return <div className={C('dshwe-note')}>{tr('review.oversized')}</div>
    if (st.loading) return <div className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('review.loading')}</div>
    if (st.diffErr !== null || st.diff === null) {
      return <div className={C('dshwe-diff')}><div className={C('dshwe-note dshwe-note-err')}>{tr('review.loadFail')}{st.diffErr ?? ''}</div>
        <button type="button" className={C('dshwe-prevbtn')} onClick={() => loadSeq(coords.seq, st.index, true)}>{tr('review.retry')}</button></div>
    }
    const diff = st.diff
    if (diff.kind !== 'text') return <div className={C('dshwe-note')}>{diff.kind === 'binary' ? tr('review.binary') : tr('review.oversized')}</div>
    const textDiff = diff
    const note = !textDiff.before ? tr('review.created') : !textDiff.after ? tr('review.deleted') : textDiff.hunks.length === 0 ? tr('review.unchanged') : ''
    return <div className={C('dshwe-diff')}>{note !== '' ? <div className={C('dshwe-note')}>{note}</div> : null}<DiffHunks diff={textDiff} split={st.split} wrap={st.wrap} cls={C} /></div>
  })()

  const openFileItself = (): void => {
    if (file === undefined) return
    const cwd = store.getSessionCwd(activeSessionId) ?? undefined
    const rel = changedFileRelLocal(cwd, file.path)
    if (cwd && rel !== undefined) {
      hideSidebarColumn()
      requestPreviewOpen(cwd, rel, basename(file.path), activeSessionId)
      store.setOpen(true)
      closeTabAfterHandoff(tabActions?.close)
      collapseSidebarIfExpanded()
      return
    }
    const addr = sessionFileAddressLocal(activeSessionId, cwd, file.path)
    if (tabActions?.openResource) tabActions.openResource(addr)
    else console.warn('[dsh-file-pop] review openFile: no tabActions.openResource')
  }

  return (
    <div className={C('dshwe-tabpage')}>
      <div className={C('dshwe-preview-head')}>
        <div className={C('dshwe-preview-name')} title={file !== undefined && store.getSessionCwd(activeSessionId) ? `${store.getSessionCwd(activeSessionId)!.replace(/\/+$/, '')}/${changedFileRelLocal(store.getSessionCwd(activeSessionId) ?? undefined, file.path) ?? file.path}` : undefined}>{file !== undefined ? (changedFileRelLocal(store.getSessionCwd(activeSessionId) ?? undefined, file.path) ?? file.display) : tr('review.title', { turn: coords.turn })}</div>
        <div className={C('dshwe-preview-meta')}>{file !== undefined ? counts(file) : ''}</div>
        <button type="button" className={C('dshwe-prevbtn')} disabled={files.length === 0 || st.index <= 0}
          onClick={() => loadSeq(coords.seq, Math.max(0, st.index - 1))} title={tr('review.previous')} aria-label={tr('review.previous')}>‹</button>
        <button type="button" className={C('dshwe-prevbtn')} disabled={files.length === 0 || st.index >= files.length - 1}
          onClick={() => loadSeq(coords.seq, Math.min(files.length - 1, st.index + 1))} title={tr('review.next')} aria-label={tr('review.next')}>›</button>
        <select className={C('dshwe-review-select')} value={String(st.index)} disabled={files.length === 0}
          aria-label={tr('review.selectFile')} title={tr('review.switchFile')}
          onChange={(e) => loadSeq(coords.seq, Number(e.target.value))}>
          {files.map((f, i) => <option key={i} value={String(i)}>{f.display}</option>)}
        </select>
        <button type="button" className={C('dshwe-prevbtn')} aria-pressed={st.split}
          title={st.split ? tr('review.unified') : tr('review.split')} aria-label={st.split ? tr('review.unified') : tr('review.split')}
          onClick={() => setSt((prev) => ({ ...prev, split: !prev.split }))}>{st.split ? tr('review.unified') : tr('review.split')}</button>
        <button type="button" className={C('dshwe-prevbtn')} aria-pressed={st.wrap}
          title={st.wrap ? tr('review.nowrap') : tr('review.wrap')} aria-label={st.wrap ? tr('review.nowrap') : tr('review.wrap')}
          onClick={() => setSt((prev) => ({ ...prev, wrap: !prev.wrap }))}>{st.wrap ? tr('review.nowrap') : tr('review.wrap')}</button>
        {file !== undefined && file.binary !== true && file.oversized !== true ? (
          <button type="button" className={C('dshwe-prevbtn')} onClick={openFileItself} title={tr('review.openFileAria', { name: file.display })} aria-label={tr('review.openFileAria', { name: file.display })}>{tr('review.openFile')}</button>
        ) : null}
        <span className={C('dshwe-note')}>{tr('review.directHint')}</span>
      </div>
      {body}
    </div>
  )
}
