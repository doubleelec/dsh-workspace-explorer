import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { basename, displayPath, fmtSize, mediaTypeOf, pageForLine, parseChangesReviewAddress, parseSessionFileAddress } from './format'
import { isHtmlFile } from './html'
import { api } from './hostApi'
import { tr } from './i18n'
import { isMarkdownFile, parseMarkdown } from './markdown'
import { MediaPreview } from './MediaPreview'
import { renderMdBlocks } from './mdRender'
import { getSavedHtmlView, getSavedMdView, requestPreviewOpen, saveHtmlView, saveMdView } from './previewState'
import { ReviewTabBody } from './ReviewTabBody'
import * as store from './store'
import { C } from './styles'
import {
  closeTabAfterHandoff,
  collapseSidebarIfExpanded,
  hideSidebarColumn,
  PAGE_SIZE,
  resolveTakeoverTarget,
  WHOLE_MAX,
} from './takeover'
import type { PeekResult } from './types'
import { getBridge, getCfg, getSessionCwd, useCwdVersion, useTakeoverCfg } from './workspace'
export interface TabPropsLike {
  useTabInfo?: () => {
    tab: {
      contentId?: string
      navigation?: { params?: { line?: number } | undefined; revision?: number }
      signal?: AbortSignal
      actions?: { bindCommands?: (c: { refresh?: () => void }) => unknown; close?: () => void }
    }
  }
  useResource?: <P extends string>(address: string) => { status?: string; value?: { version?: string; absolutePath?: string } | undefined }
  sessionId?: string
}

interface TabState {
  loading: boolean
  error: string | null
  data: PeekResult | null
  page: number
  mode: 'preview' | 'edit'
  editContent: string
  dirty: boolean
  saving: boolean
  saveError: string | null
  changed: boolean
  version: string | undefined
}

/** 右栏 tab 正文:选型命中后转交弹窗预览页;转交不可达时兜底预览 / 编辑 / 行号定位 / 变更重载。 */
export function FileTabBody(props: TabPropsLike) {
  const useTabInfo = props.useTabInfo
  const useResource = props.useResource
  const sessionId = props.sessionId
  const { autoRefresh } = useTakeoverCfg()
  const cwdVersion = useCwdVersion()
  void cwdVersion
  const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : undefined
  const contentId = tabInfo?.tab.contentId ?? ''
  const lineParam = tabInfo?.tab.navigation?.params?.line
  const revision = tabInfo?.tab.navigation?.revision ?? 0
  const signal = tabInfo?.tab.signal
  const tabActions = tabInfo?.tab.actions
  const res = typeof useResource === 'function' && contentId !== '' ? useResource<'file'>(contentId) : undefined
  const liveVersion = res?.value?.version

  const target = useMemo(
    // cwdVersion 变化时重算(getSessionCwd 读取的外置表不在依赖里,cwdVersion 作触发令牌)
    () => { void cwdVersion; return resolveTakeoverTarget(contentId, sessionId, getSessionCwd) },
    [contentId, sessionId, cwdVersion],
  )
  const targetKey = 'root' in target ? `${target.root}\n${target.rel}` : `err:${target.error}`

  // 接管零渲染首帧:目标可解析时先不渲染任何内容(布局阶段转交随即关标签),
  // 避免宿主展开整列的同一帧把文件内容画出来;转交不可达(target 解析失败)时
  // 恢复兜底渲染。Hooks 顺序不变——此处只是早退到 render 结果。
  const canHandOff = 'root' in target

  const [state, setState] = useState<TabState>({
    loading: true, error: null, data: null, page: 0, mode: 'preview',
    editContent: '', dirty: false, saving: false, saveError: null, changed: false, version: undefined,
  })
  const [mdView, setMdView] = useState<'rendered' | 'source'>(() => getSavedMdView())
  const [htmlView, setHtmlView] = useState<'rendered' | 'source'>(() => getSavedHtmlView())
  const [fontStep, setFontStep] = useState(0)
  const fontScale = [0.85, 1, 1.18, 1.36, 1.56][Math.min(Math.max(fontStep + 1, 0), 4)] ?? 1
  const preRef = useRef<HTMLPreElement | null>(null)
  const mdRef = useRef<HTMLDivElement | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const autoRefreshRef = useRef(autoRefresh)
  autoRefreshRef.current = autoRefresh
  // effects 经 ref 读最新 target/tabActions/load,deps 只保留原触发键(targetKey/revision 等),
  // 避免把对象身份当 deps 导致额外重载/重复转交(Ticket 03 honest-deps)。
  const targetRef = useRef(target)
  targetRef.current = target
  const tabActionsRef = useRef(tabActions)
  tabActionsRef.current = tabActions
  const loadRef = useRef<(root: string, rel: string, page: number, keepMode?: boolean, via?: 'init' | 'reload') => Promise<void>>(async () => {})
  const liveVersionRef = useRef(liveVersion)
  liveVersionRef.current = liveVersion
  const seenLineRef = useRef<{ revision: number; line: number | undefined }>({ revision: -1, line: undefined })
  const scrollingRef = useRef(false)

  const load = useCallback(async (root: string, rel: string, page: number, keepMode = false, via: 'init' | 'reload' = 'init'): Promise<void> => {
    if (signal?.aborted) return
    setState((prev) => ({
      ...prev, loading: true, error: keepMode ? prev.error : null, page,
      mode: keepMode && prev.mode === 'edit' ? 'edit' : 'preview',
      editContent: keepMode ? prev.editContent : '',
      dirty: keepMode ? prev.dirty : false,
      saving: false, saveError: null,
      changed: false,
      version: via === 'reload' ? liveVersion ?? prev.version : prev.version,
    }))
    try {
      const first = await api<PeekResult>('peek', { root, rel, offset: page * PAGE_SIZE, limit: PAGE_SIZE })
      if (!first.ok) throw new Error(first.error ?? 'unknown')
      if (signal?.aborted) return
      const size = first.size ?? 0
      const binary = first.binary === true
      let data = first
      if (!binary && size <= WHOLE_MAX) {
        const whole = await api<PeekResult>('peek', { root, rel, whole: true })
        if (!whole.ok) throw new Error(whole.error ?? 'unknown')
        data = whole
      }
      if (signal?.aborted) return
      setState((prev) => ({
        ...prev, loading: false, error: null, data, page,
        mode: keepMode && prev.mode === 'edit' ? 'edit' : 'preview',
        editContent: keepMode ? prev.editContent : '',
        dirty: keepMode ? prev.dirty : false,
        saving: false, saveError: null,
        changed: false,
        version: liveVersion ?? prev.version,
      }))
    } catch (err) {
      if (signal?.aborted) return
      setState((prev) => ({
        ...prev, loading: false, data: prev.data, error: String((err as Error)?.message ?? err), page,
        mode: keepMode ? prev.mode : 'preview',
        editContent: keepMode ? prev.editContent : '',
        dirty: keepMode ? prev.dirty : false,
        saving: false, saveError: null, changed: false,
        version: liveVersion ?? prev.version,
      }))
    }
  }, [signal, liveVersion])
  loadRef.current = load

  // 接管转交:选型命中后本正文只做一次转交——把文件送进插件弹窗的「预览」页
  // 并打开弹窗,随后关掉本右侧栏标签;转交失败(解析不了/会话根目录未知)时
  // 保留本正文兜底渲染,不让点击落空。行号页由转交请求决定起始页(loadPreviewPage
  // 当前只支持从第 0 页打开,行号参数暂只在正文兜底路径生效)。
  const handedOffRef = useRef('')
  // 布局阶段转交:在浏览器绘制出右侧栏标签之前就请求转交、关标签并收起整列,
  // 用户看不到侧边栏弹出(标签在宿主选型时必然先创建,此处赶在首帧绘制前关掉)。
  useLayoutEffect(() => {
    const t = targetRef.current
    if (!('root' in t)) return
    const handoffKey = `${t.root}\n${t.rel}\n${revision}\n${lineParam ?? ''}`
    if (handedOffRef.current === handoffKey) return
    handedOffRef.current = handoffKey
    hideSidebarColumn()
    // 请求归属会话:地址里的 session 最准,回退到宿主给的 tab sessionId。
    requestPreviewOpen(t.root, t.rel, basename(t.rel), parseSessionFileAddress(contentId)?.sessionId ?? sessionId ?? null)
    store.setOpen(true)
    closeTabAfterHandoff(tabActionsRef.current?.close)
    collapseSidebarIfExpanded()
  }, [targetKey, revision, lineParam])

  // 首次/地址变化:读文件(行号参数决定起始页);同一 revision 的后续 effect 不再重复标记,
  // 定位 effect 等数据到齐后自己滚动(仅当目标行不在预加载的那一页时才另读一页)
  useEffect(() => {
    const t = targetRef.current
    if (!('root' in t)) return
    if (seenLineRef.current.revision !== revision || seenLineRef.current.line !== lineParam) {
      seenLineRef.current = { revision: -1, line: lineParam }
    }
    void loadRef.current(t.root, t.rel, pageForLine(lineParam ?? 1, PAGE_SIZE))
  }, [targetKey, revision])

  // 行号定位:数据到齐后滚动到目标行并高亮数秒
  useEffect(() => {
    if (state.loading || state.error || !state.data || state.mode === 'edit') return
    const seen = seenLineRef.current
    if (seen.revision === revision && seen.line === lineParam) return
    seenLineRef.current = { revision, line: lineParam }
    const line = lineParam
    if (line === undefined || line <= 0) return
    const page = Math.floor((line - 1) / PAGE_SIZE)
    if (page !== state.page) {
      const t = targetRef.current
      if ('root' in t) void loadRef.current(t.root, t.rel, page)
      return
    }
    const startLine = state.data.startLine ?? state.page * PAGE_SIZE
    const row = (line - 1) - startLine
    const host = preRef.current ?? mdRef.current
    if (!host || row < 0) return
    scrollingRef.current = true
    const lh = parseFloat(getComputedStyle(host).lineHeight || '0') || 18
    const top = host.scrollTop
    host.scrollTop = Math.max(0, top + row * lh - 24)
    window.setTimeout(() => { scrollingRef.current = false }, 450)
    // 行号高亮:给目标行包一个临时标记,3 秒后清除
    if (preRef.current && state.data.content) {
      const rows = preRef.current.querySelectorAll(':scope > [data-line]')
      const el = rows[row] as HTMLElement | undefined
      if (el) {
        el.dataset.dshweLine = '1'
        window.setTimeout(() => { delete el.dataset.dshweLine }, 3000)
      }
    }
  }, [state.data, state.loading, state.error, state.mode, revision, lineParam, targetKey])

  // 文件变更:version 变化 → 自动重载(预览态)或只提醒(编辑未保存)
  useEffect(() => {
    if (liveVersion === undefined) return
    const cur = stateRef.current
    if (cur.version === undefined) {
      setState((prev) => ({ ...prev, version: liveVersion }))
      return
    }
    if (liveVersion === cur.version) return
    if (cur.mode === 'edit' && cur.dirty) {
      setState((prev) => ({ ...prev, changed: true, version: liveVersion }))
      return
    }
    if (autoRefreshRef.current) {
      const t = targetRef.current
      if ('root' in t) void loadRef.current(t.root, t.rel, cur.page, false, 'reload')
    } else {
      setState((prev) => ({ ...prev, changed: true, version: liveVersion }))
    }
  }, [liveVersion, targetKey])

  // 刷新命令(标题栏刷新快捷键)
  useEffect(() => {
    const acts = tabActionsRef.current
    if (!acts?.bindCommands) return
    return acts.bindCommands({
      refresh: () => { const t = targetRef.current; if ('root' in t) void loadRef.current(t.root, t.rel, stateRef.current.page, false, 'reload') },
    }) as () => void
  }, [tabActions, targetKey])

  const reloadNow = (): void => {
    if ('root' in target) void load(target.root, target.rel, stateRef.current.page, false, 'reload')
  }
  const enterEdit = async (): Promise<void> => {
    const cur = stateRef.current
    if (!cur.data || cur.data.binary || (cur.data.size ?? 0) > WHOLE_MAX || !('root' in target)) return
    let full = cur.data.content ?? ''
    if (cur.data.hasMore) {
      const res2 = await api<PeekResult>('peek', { root: target.root, rel: target.rel, whole: true })
      if (!res2.ok || res2.content == null) return
      full = res2.content
    }
    setState((prev) => ({ ...prev, mode: 'edit', editContent: full, dirty: false, saveError: null }))
  }
  const saveEdit = async (): Promise<void> => {
    const cur = stateRef.current
    if (!('root' in target) || cur.mode !== 'edit' || cur.saving) return
    setState((prev) => ({ ...prev, saving: true, saveError: null }))
    try {
      const expected = cur.data?.size ?? (cur.editContent.length ? undefined : 0)
      const res2 = await api<{ ok: boolean; error?: string; size?: number }>('write', {
        root: target.root, rel: target.rel, content: cur.editContent, expectedSize: expected,
      })
      if (!res2.ok) {
        setState((prev) => ({ ...prev, saving: false, saveError: tr('edit.save.fail') + (res2.error === 'file-changed' ? '文件已被外部修改' : (res2.error ?? 'unknown')) }))
        return
      }
      setState((prev) => ({
        ...prev, saving: false, dirty: false, mode: 'preview', changed: false,
        data: prev.data ? { ...prev.data, content: prev.editContent, size: res2.size ?? prev.data.size, lineCount: prev.editContent.length === 0 ? 0 : prev.editContent.split('\n').length } : prev.data,
        version: liveVersion ?? prev.version,
      }))
    } catch (err) {
      setState((prev) => ({ ...prev, saving: false, saveError: tr('edit.save.fail') + String((err as Error)?.message ?? err) }))
    }
  }
  const exitEdit = (keep: boolean): void => {
    if (keep) { void saveEdit(); return }
    setState((prev) => ({ ...prev, mode: 'preview', editContent: '', dirty: false, saveError: null }))
  }

  // changes-review 地址不是文件地址(已修改文件的 review 标签):分发到 review 正文,
  // 否则本正文会把它当 invalid 显示出来、看起来像没接管。
  const reviewCoords = parseChangesReviewAddress(contentId)
  if (canHandOff && reviewCoords === undefined) return null
  if (reviewCoords !== undefined) {
    return <ReviewTabBody
      coords={reviewCoords}
      navParams={tabInfo?.tab.navigation?.params as { index?: number } | undefined}
      revision={revision}
      sessionId={props.sessionId}
      tabActions={tabActions}
    />
  }

  if (!('root' in target)) {
    const msg = target.error === 'dir' ? tr('takeover.dir')
      : target.error === 'outside' ? tr('takeover.outside')
      : target.error === 'noroot' ? tr('takeover.noroot')
      : tr('takeover.invalid')
    return <div className={C('dshwe-tabpage')}><div className={C('dshwe-note')}>{msg}</div></div>
  }

  const name = basename(target.rel)
  const d = state.data
  const isEdit = state.mode === 'edit'
  const isMd = isMarkdownFile(name)
  const isHtml = isHtmlFile(name)
  const mdRendered = isMd && !isEdit && !state.loading && state.error === null && !!d && !d.binary && d.hasMore !== true && state.page === 0
  const htmlRendered = isHtml && !isEdit && !state.loading && state.error === null && !!d && !d.binary && d.hasMore !== true && state.page === 0
  const canInline = !state.loading && !state.error && !!d && !d.binary && mediaTypeOf(name) === undefined && (d.size ?? 0) <= 32768
  const canEdit = !state.loading && !state.error && !!d && !d.binary && mediaTypeOf(name) === undefined && (d.size ?? 0) <= WHOLE_MAX
  const metaBits: string[] = []
  if (d?.size != null) metaBits.push(fmtSize(d.size))
  if (d?.lineCount != null && d.lineCount > 0) metaBits.push(tr('preview.lines', { n: d.lineCount }))
  if (!isEdit && (state.page > 0 || d?.hasMore === true)) metaBits.push(tr('preview.page', { n: state.page + 1 }))
  if (isEdit && state.dirty) metaBits.push(tr('edit.dirty'))

  let contentArea: React.ReactNode
  if (state.loading) {
    contentArea = <div className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('read')}</div>
  } else if (state.error) {
    contentArea = <div className={C('dshwe-note dshwe-note-err')}>{tr('read.fail')}{state.error}</div>
  } else if (mediaTypeOf(name) !== undefined) {
    // 媒体文件(图/PDF/音/视)优先原生渲染,不看 sniffBinary 结果:
    // PDF 等可能不含 NUL,peek 会标 binary=false,却仍应在原生元素里渲染。
    contentArea = <MediaPreview root={target.root} rel={target.rel} name={name} />
  } else if (d?.binary) {
    contentArea = <div className={C('dshwe-note')}>{tr('binary')}</div>
  } else if (isEdit) {
    contentArea = (
      <textarea className={C('dshwe-editor')} value={state.editContent} spellCheck={false}
        onChange={(e) => setState((prev) => ({ ...prev, editContent: e.target.value, dirty: true }))} />
    )
  } else if (mdRendered && mdView === 'rendered') {
    contentArea = <div ref={mdRef} className={C('dshwe-md')} style={{ fontSize: `${fontScale}em` }}>{renderMdBlocks(parseMarkdown(d?.content ?? ''), target.rel, { root: target.root, mdRel: target.rel })}</div>
  } else if (htmlRendered && htmlView === 'rendered') {
    contentArea = <iframe className={C('dshwe-html')} sandbox="" srcDoc={d?.content ?? ''} title={name} referrerPolicy="no-referrer" />
  } else {
    const lines = (d?.content ?? '').split('\n')
    const startLine = d?.startLine ?? state.page * PAGE_SIZE
    contentArea = (
      <pre ref={preRef} className={C('dshwe-preview-pre')} style={{ fontSize: `${fontScale}em` }}>
        {lines.map((ln, i) => <span key={i} data-line={startLine + i + 1}>{i === lines.length - 1 ? ln : ln + '\n'}</span>)}
      </pre>
    )
  }

  const insertRef = (): void => {
    const useRel = getCfg().refStyle === 'relative' && target.root === store.getActiveCwd()
    const p = useRel ? displayPath(target.rel) : displayPath(`${target.root.replace(/\/+$/, '')}/${target.rel}`)
    getBridge()?.insert(`@${p}`)
  }
  const insertBody = async (): Promise<void> => {
    if (!d || d.binary || (d.size ?? 0) > 32768 || !('root' in target)) return
    const res2 = await api<PeekResult>('peek', { root: target.root, rel: target.rel, whole: true })
    if (!res2.ok || res2.content == null) return
    getBridge()?.insert(res2.content)
  }

  return (
    <div className={C('dshwe-tabpage')}>
      <div className={C('dshwe-preview-head')}>
        <div className={C('dshwe-preview-name')} title={displayPath(`${target.root.replace(/\/+$/, '')}/${target.rel}`)}>{target.rel}</div>
        <div className={C('dshwe-preview-meta')}>{metaBits.join(' · ')}</div>
        {isEdit ? (
          <>
            {state.saving ? <span className={C('dshwe-edit-saving')}>{tr('edit.saving')}</span> : null}
            {state.saveError ? <span className={C('dshwe-edit-saveerr')}>{state.saveError}</span> : null}
            <button type="button" className={C('dshwe-prevbtn')} disabled={state.saving || !state.dirty} onClick={() => void saveEdit()}>{tr('edit.save')}</button>
            <button type="button" className={C('dshwe-prevbtn')} onClick={() => exitEdit(false)}>{tr('edit.discard')}</button>
          </>
        ) : (
          <>
            {(state.page > 0 || d?.hasMore === true) && !state.loading ? (
              <>
                <button type="button" className={C('dshwe-pager-btn')} disabled={state.page === 0 || state.loading} onClick={() => void load(target.root, target.rel, state.page - 1)} title={tr('preview.prev')} aria-label={tr('preview.prev')}>‹</button>
                <button type="button" className={C('dshwe-pager-btn')} disabled={d?.hasMore !== true || state.loading} onClick={() => void load(target.root, target.rel, state.page + 1)} title={tr('preview.next')} aria-label={tr('preview.next')}>›</button>
              </>
            ) : null}
            <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep <= -1 || state.loading || (htmlRendered && htmlView === 'rendered')} onClick={() => setFontStep((s) => Math.max(-1, s - 1))} title={tr('font.dec')} aria-label={tr('font.dec')}>A-</button>
            <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep >= 3 || state.loading || (htmlRendered && htmlView === 'rendered')} onClick={() => setFontStep((s) => Math.min(3, s + 1))} title={tr('font.inc')} aria-label={tr('font.inc')}>A+</button>
            {mdRendered ? (
              <button type="button" className={C('dshwe-prevbtn') + (mdView === 'source' ? ` ${C('dshwe-prevbtn-on')}` : '')}
                onClick={() => { const v = mdView === 'rendered' ? 'source' : 'rendered'; setMdView(v); saveMdView(v) }}
                title={mdView === 'rendered' ? tr('md.source.tip') : tr('md.rendered.tip')}>
                {mdView === 'rendered' ? tr('md.source') : tr('md.rendered')}
              </button>
            ) : null}
            {htmlRendered ? (
              <button type="button" className={C('dshwe-prevbtn') + (htmlView === 'source' ? ` ${C('dshwe-prevbtn-on')}` : '')}
                onClick={() => { const v = htmlView === 'rendered' ? 'source' : 'rendered'; setHtmlView(v); saveHtmlView(v) }}
                title={htmlView === 'rendered' ? tr('html.source.tip') : tr('html.rendered.tip')}>
                {htmlView === 'rendered' ? tr('html.source') : tr('html.rendered')}
              </button>
            ) : null}
            {canEdit ? <button type="button" className={C('dshwe-prevbtn')} onClick={() => void enterEdit()}>{tr('edit')}</button> : null}
            <button type="button" className={C('dshwe-prevbtn')} disabled={state.loading} onClick={reloadNow} title={tr('takeover.reload')} aria-label={tr('takeover.reload')}>{tr('takeover.reload')}</button>
          </>
        )}
      </div>
      {state.changed ? (
        <div className={C('dshwe-changedbar')}>
          <span>{tr('takeover.changed')}</span>
          <button type="button" className={C('dshwe-prevbtn')} onClick={reloadNow}>{tr('takeover.reloadNow')}</button>
        </div>
      ) : null}
      {contentArea}
      {!isEdit ? (
        <div className={C('dshwe-preview-actions')}>
          <button type="button" className={C('dshwe-prevbtn')} onClick={insertRef}>{tr('btn.ref')}</button>
          <button type="button" className={C('dshwe-prevbtn')} disabled={!canInline}
            title={canInline ? tr('btn.content.tip') : tr('btn.content.no')} onClick={() => void insertBody()}>{tr('btn.content')}</button>
        </div>
      ) : null}
    </div>
  )
}


