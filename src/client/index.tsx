/**
 * dsh-file-pop — Client 半区(原生包 v0.3)
 *
 * 交互对标 dsh-better-sidebar:面板顶部 Tab 栏(文件 / 设置)切换页面;
 * 设置页逐项开关/下拉实时生效;并注册 DSH 设置壳的 settings.section 页。
 * 通过 /dsh-we/api/* JSON 路由调用 Host(list / peek / config)。
 * 浏览器 bundle(src/client/index.tsx → lib/client.js,__ModuleLoader__ 格式)。
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { InputTriggerSource } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import styles from './panel.module.css'
import { basename, basenameOfAddress, changedFileRelLocal, changesDiffUrl, changesSummaryUrl, displayPath, extOf, fmtSize, formatTreeBlock, isAbsoluteFsPath, isChangesDiffLike, isChangesSummaryLike, isExternalEmbeddedSrc, mediaFileUrl, mediaTypeOf, normalizeAbsPath, pageForLine, parseAbsoluteFileAddress, parseChangesReviewAddress, parseSessionFileAddress, relFromAbs, resolveEmbeddedMediaRel, rootFromEntryPath, sameRootPath, sessionFileAddressLocal, splitAbsDirBase, visibleEntries } from './format'
import type { ChangedFileLike, ChangesDiffLike } from './format'
import { isMarkdownFile, parseMarkdown } from './markdown'
import type { MdInline, MdNode } from './markdown'
import { cloneZoomSvg, isMermaidLang, loadMermaid } from './mermaid'
import { autoPopupBottom, autoPopupHeight, autoPopupTop, autoPopupWidth, clampPopupHeight, clampPopupWidth, clampStoredHeight, clampStoredWidth, loadManualHeight, loadManualWidth, parseTitlebarHeight, saveManualHeight, saveManualWidth } from './popupLayout'
import pkg from '../../package.json'
import { clearSavedPreview, getLatestPreviewOpenRequest, getSavedBrowse, getSavedHtmlView, getSavedMdView, getSavedPreview, getSavedTab, requestPreviewOpen, saveBrowse, saveHtmlView, saveMdView, savePreviewRef, savePreviewTab, shouldRestorePreview, subscribePreviewOpen } from './previewState'
import { isHtmlFile } from './html'
import { DiffHunks } from './reviewDiff'

const MARKER = 'application/x-dsh-ws-file'
const C = (k: string): string => styles[k] ?? k

// ---------- 与 Host 的 JSON RPC(fetch 版 host.call) ----------
async function api<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`/dsh-we/api/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.json() as Promise<T>
}

// ---------- 国际化(跟随 DSH 界面语言) ----------
const NS = 'dsh-file-pop'
const DICTS: Record<string, Record<string, string>> = {
  zh: {
    'panel.title': '工作区文件', 'ws.current': '当前目录', 'search.ph': '搜索文件(仅已加载目录)…',
    hint: '点击文件:预览 | 点击 ↙ 或拖拽:插入到对话 | Shift/Ctrl + 点击:多选', 'empty.title': '还没有可浏览的工作区。选择一个项目文件夹,即可在这里查看目录文件。',
    'empty.add': '+ 选择文件夹作为工作区', 'loading.ws': '正在加载工作区…', hit: '匹配 {n} 项',
    'hit.none': '没有匹配「{q}」的文件(搜索范围:已加载目录)', truncated: '已截断,仅显示前 {n} 项',
    loading: '加载中…', 'load.fail': '加载失败: ', read: '读取中…', 'read.fail': '读取失败: ',
    'too.large': '文件过大({s}),仅支持插入引用', binary: '二进制文件,仅支持插入引用',
    'btn.ref': '插入引用', 'btn.content': '插入内容',
    'btn.content.tip': '把文件内容插入输入框', 'btn.content.no': '文件过大或二进制,无法内联',
    'sidebar.tooltip': '工作区文件', 'sidebar.label': '文件', refresh: '刷新', close: '关闭',
    'fullscreen.on': '全屏', 'fullscreen.off': '退出全屏',
    'close.preview': '关闭预览', 'row.tip': '点击预览,拖拽到输入框插入',
    'insert.tip': '插入引用', 'drop.hint': '松开以插入文件引用到输入框', 'drop.hint.dir': '松开以插入目录树',
    'add.ws': '添加工作区', 'dir.tree.fail': '目录树生成失败: ',
    'sel.count': '已选 {n} 项', 'sel.insert': '插入所选', 'sel.clear': '清除',
    'preview.page': '第 {n} 页', 'preview.lines': '{n} 行', 'preview.prev': '上一页', 'preview.next': '下一页',
    'font.dec': '缩小字体', 'font.inc': '放大字体', 'font.reset': '重置字体大小',
    'edit': '编辑', 'edit.save': '保存', 'edit.discard': '放弃', 'edit.cancel': '取消',
    'edit.dirty': '已修改', 'edit.saving': '保存中…', 'edit.save.fail': '保存失败: ',
    'edit.save.ok': '已保存', 'edit.confirm.discard': '放弃修改？', 'edit.readonly': '只读文件',
    'share.tip': '插入到对话 (@引用)',
    'tab.files': '文件', 'tab.preview': '预览', 'tab.settings': '设置',
    'md.source': '源码', 'md.rendered': '渲染',
    'md.source.tip': '查看 Markdown 源码', 'md.rendered.tip': '查看渲染效果',
    'html.source': '源码', 'html.rendered': '渲染',
    'html.source.tip': '查看 HTML 源码', 'html.rendered.tip': '查看渲染效果',
    'mermaid.render': '渲染图表', 'mermaid.loading': '图表加载中…',
    'mermaid.source': '看源码', 'mermaid.diagram': '看图表', 'mermaid.fit': '适应宽度', 'mermaid.full': '实际尺寸',
    'mermaid.retry': '重试', 'mermaid.fail': '图表渲染失败: ',
    'zoom.close': '关闭', 'zoom.hint': '点击任意处或按 Esc 关闭', 'mermaid.zoom': '放大', 'md.image.zoom': '放大图片',
    'md.image': '图片', 'md.image.render': '渲染图片', 'md.image.loading': '图片加载中…',
    'md.image.retry': '重试', 'md.image.fail': '图片加载失败（路径不存在或不在工作区内）',
    'preview.empty': '还没有预览。点击任意文件行，即可在这里查看。',
    'resize.tip': '左下角拖拽调整大小，双击恢复自动',
    'settings.title': '面板设置', 'settings.general': '通用',
    'settings.hideNoise': '隐藏噪声目录', 'settings.hideNoise.desc': '. 开头目录 · node_modules · dist 等',
    'settings.showSize': '显示文件大小',
    'settings.refStyle': '文件引用格式', 'settings.refStyle.rel': '相对路径', 'settings.refStyle.abs': '绝对路径',
    'settings.restore': '恢复默认', 'settings.note': '配置在本次会话内生效,重启插件后恢复默认。',
    'settings.nav': '工作区文件', 'settings.version': '版本 v{ver}',
    'settings.open': '文件打开',
    'settings.takeover': '接管默认文件打开', 'settings.takeover.desc': '会话里点击文件(含已修改文件)时直接在本插件弹窗的「预览」页打开;关闭交回 DSH 内置预览(已打开的标签不受影响)',
    'settings.autoRefresh': '文件变更自动重载', 'settings.autoRefresh.desc': '文件被外部修改时自动刷新预览;编辑中未保存则只提醒',
    'takeover.changed': '文件已变更', 'takeover.reloadNow': '立即重载', 'takeover.reload': '重载',
    'takeover.dir': '这是一个文件夹(地址指向工作区根目录),没有可显示的文件内容。',
    'takeover.outside': '该文件不在会话工作区内,本插件无法读取。',
    'preview.outside': '该文件不在工作区内',
    'takeover.invalid': '无法识别的文件地址。', 'takeover.noroot': '尚不知道该会话的工作区目录,无法读取文件。',
    'drawer.branch': '当前分支：{name}', 'drawer.branchDetached': '游离 HEAD（{sha}）',
    'review.title': '第 {turn} 轮的修改', 'review.selectFile': '选择文件', 'review.unified': '统一视图', 'review.split': '双列视图',
    'review.wrap': '自动换行', 'review.nowrap': '不换行', 'review.openFile': '打开文件本身', 'review.openFileAria': '打开文件本身：{name}', 'review.directHint': '点此直接打开文件；对比只是辅助',
    'review.loading': '加载中…', 'review.missing': '这轮修改已不可用（会话已结束或记录已清理）。',
    'review.binary': '二进制文件', 'review.oversized': '文件过大，仅列出不显示对比', 'review.created': '新建文件', 'review.deleted': '已删除',
    'review.unchanged': '无文本差异', 'review.retry': '重试', 'review.loadFail': '对比加载失败: ',
    'review.switchFile': '切换文件', 'review.previous': '上一文件', 'review.next': '下一文件',
    'review.added': '+{n}', 'review.deletedLines': '-{n}',
    'star.ask': '⭐ 授人 Star，手留余香',
    'star.cta': '★ 给一颗 Star',
    'drawer.tip': '文件目录', 'drawer.open': '打开文件抽屉', 'drawer.label': '工作区文件',
  },
  en: {
    'panel.title': 'Workspace Files', 'ws.current': 'Current dir', 'search.ph': 'Search files (loaded dirs only)…',
    hint: 'Click file: preview | ↙ or drag: insert into chat | Shift/Ctrl + click: multi-select', 'empty.title': 'No browsable workspace yet. Pick a project folder to view its files.',
    'empty.add': '+ Choose a folder as workspace', 'loading.ws': 'Loading workspaces…', hit: '{n} match(es)',
    'hit.none': 'No files match "{q}" (search covers loaded dirs)', truncated: 'Truncated: showing the first {n}',
    loading: 'Loading…', 'load.fail': 'Load failed: ', read: 'Reading…', 'read.fail': 'Read failed: ',
    'too.large': 'File too large ({s}); reference only', binary: 'Binary file; reference only',
    'btn.ref': 'Insert reference', 'btn.content': 'Insert content',
    'btn.content.tip': 'Insert the file content into the composer', 'btn.content.no': 'Too large or binary — cannot inline',
    'sidebar.tooltip': 'Workspace Files', 'sidebar.label': 'Files', refresh: 'Refresh', close: 'Close',
    'fullscreen.on': 'Fullscreen', 'fullscreen.off': 'Exit fullscreen',
    'close.preview': 'Close preview', 'row.tip': 'click to preview; drag to the composer to insert',
    'insert.tip': 'Insert reference', 'drop.hint': 'Release to insert the file reference into the composer', 'drop.hint.dir': 'Release to insert the folder tree',
    'add.ws': 'Add workspace', 'dir.tree.fail': 'Folder tree failed: ',
    'sel.count': '{n} selected', 'sel.insert': 'Insert', 'sel.clear': 'Clear',
    'preview.page': 'Page {n}', 'preview.lines': '{n} lines', 'preview.prev': 'Previous page', 'preview.next': 'Next page',
    'font.dec': 'Decrease font size', 'font.inc': 'Increase font size', 'font.reset': 'Reset font size',
    'edit': 'Edit', 'edit.save': 'Save', 'edit.discard': 'Discard', 'edit.cancel': 'Cancel',
    'edit.dirty': 'Modified', 'edit.saving': 'Saving…', 'edit.save.fail': 'Save failed: ',
    'edit.save.ok': 'Saved', 'edit.confirm.discard': 'Discard changes?', 'edit.readonly': 'Read-only',
    'share.tip': 'Insert into chat (@reference)',
    'tab.files': 'Files', 'tab.preview': 'Preview', 'tab.settings': 'Settings',
    'md.source': 'Source', 'md.rendered': 'Rendered',
    'md.source.tip': 'View Markdown source', 'md.rendered.tip': 'View rendered output',
    'html.source': 'Source', 'html.rendered': 'Rendered',
    'html.source.tip': 'View HTML source', 'html.rendered.tip': 'View rendered output',
    'mermaid.render': 'Render diagram', 'mermaid.loading': 'Loading diagram…',
    'mermaid.source': 'Source', 'mermaid.diagram': 'Diagram', 'mermaid.fit': 'Fit width', 'mermaid.full': 'Actual size',
    'mermaid.retry': 'Retry', 'mermaid.fail': 'Diagram render failed: ',
    'zoom.close': 'Close', 'zoom.hint': 'Click anywhere or press Esc to close', 'mermaid.zoom': 'Zoom', 'md.image.zoom': 'Zoom image',
    'md.image': 'Image', 'md.image.render': 'Render image', 'md.image.loading': 'Loading image…',
    'md.image.retry': 'Retry', 'md.image.fail': 'Image failed to load (missing or outside the workspace)',
    'preview.empty': 'No preview yet. Click any file row to view it here.',
    'resize.tip': 'Drag from the corner to resize, double-click to reset',
    'settings.title': 'Panel settings', 'settings.general': 'General',
    'settings.hideNoise': 'Hide noise dirs', 'settings.hideNoise.desc': 'dot-dirs · node_modules · dist …',
    'settings.showSize': 'Show file sizes',
    'settings.refStyle': 'File reference format', 'settings.refStyle.rel': 'Relative path', 'settings.refStyle.abs': 'Absolute path',
    'settings.restore': 'Reset to defaults', 'settings.note': 'Settings apply for this run; they reset when the plugin restarts.',
    'settings.nav': 'Workspace Explorer', 'settings.version': 'Version v{ver}',
    'settings.open': 'File opening',
    'settings.takeover': 'Take over default file opening', 'settings.takeover.desc': 'Clicking a file in a session (including changed files) opens it directly in this popup\u2019s Preview tab; off returns to the built-in preview (already-open tabs unaffected)',
    'settings.autoRefresh': 'Auto-reload on file change', 'settings.autoRefresh.desc': 'Refresh the preview when the file changes externally; unsaved edits only get a notice',
    'takeover.changed': 'File changed', 'takeover.reloadNow': 'Reload now', 'takeover.reload': 'Reload',
    'takeover.dir': 'This is a folder (the address points at the workspace root); there is no file content to show.',
    'takeover.outside': 'This file is outside the session workspace and cannot be read here.',
    'preview.outside': 'Outside the workspace',
    'takeover.invalid': 'Unrecognized file address.', 'takeover.noroot': 'This session\u2019s workspace directory is not known yet, so the file cannot be read.',
    'drawer.branch': 'Branch: {name}', 'drawer.branchDetached': 'Detached HEAD ({sha})',
    'review.title': 'Turn {turn} changes', 'review.selectFile': 'Select file', 'review.unified': 'Unified view', 'review.split': 'Split view',
    'review.wrap': 'Wrap lines', 'review.nowrap': 'No wrap', 'review.openFile': 'Open the file itself', 'review.openFileAria': 'Open the file itself: {name}', 'review.directHint': 'Click to open the file directly; comparison is auxiliary',
    'review.loading': 'Loading…', 'review.missing': 'This turn\u2019s changes are no longer available (session ended or record cleaned up).',
    'review.binary': 'Binary file', 'review.oversized': 'File too large; listed only, no comparison', 'review.created': 'New file', 'review.deleted': 'Deleted file',
    'review.unchanged': 'No text differences', 'review.retry': 'Retry', 'review.loadFail': 'Comparison failed to load: ',
    'review.switchFile': 'Switch file', 'review.previous': 'Previous file', 'review.next': 'Next file',
    'review.added': '+{n}', 'review.deletedLines': '-{n}',
    'star.ask': '⭐ Give Stars, keep the fragrance',
    'star.cta': '★ Give a Star',
    'drawer.tip': 'Files', 'drawer.open': 'Open files drawer', 'drawer.label': 'Workspace Files',
  },
}

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

/** workspaces 服务(与动态版一致:pickDirectory 弹出目录选择,create 注册新工作区)。 */
interface WorkspacesSvcLike {
  pickDirectory(): Promise<string | null>
  create(p: { path: string }): Promise<{ path: string }>
}
let workspacesSvc: WorkspacesSvcLike | null = null

// ---------- 图标 ----------
const FOLDER_D = 'M1.5 2.5A1.5 1.5 0 0 1 3 1h3.2l1.6 2H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5v-9z'
const DOC_BODY = 'M4.3 1.7h5.3l2.7 2.7v8.9a1 1 0 0 1-1 1H4.3a1 1 0 0 1-1-1V2.7a1 1 0 0 1 1-1z'
const DOC_FOLD = 'M9.6 1.7L12.3 4.4H9.6z'
const GEAR_D = 'M8 9.9a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8zM8 4.3V2.9M8 13.1v-1.4M4.3 8H2.9M13.1 8h-1.4M5.2 5.2L4.1 4.1M11.9 11.9l-1.1-1.1M5.2 10.8L4.1 11.9M11.9 4.1l-1.1 1.1'
const GLYPHS: Record<string, string> = {
  code: 'M6.4 6.1L4.9 8l1.5 1.9M9.6 6.1l1.5 1.9L9.6 9.9',
  image: 'M3.6 12.4l2.7-2.7 1.8 1.8 1.5-1.5 2.8 2.4M5.4 6.4a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2z',
  markdown: 'M5.1 11.2l1.9-2.9 1.9 2.9M5.1 8.4h3.8',
  config: 'M3.2 5.6h3.6M9 5.6h3.8M3.2 10.4h3.6M9 10.4h3.8M7.4 3.8v3.6M7.4 8.6v3.6',
  css: 'M6.2 4.4v7.2M9.8 4.4v7.2M4.9 6.9h6.2M4.9 9.1h6.2',
  shell: 'M3.6 5.4l2.4 2.6L3.6 10.6M8.1 10.6h4.3',
  plain: '',
}
const FILE_META: Record<string, [string, string]> = {
  ts: ['#3178c6', 'code'], tsx: ['#3178c6', 'code'], mts: ['#3178c6', 'code'], cts: ['#3178c6', 'code'],
  js: ['#d4a72c', 'code'], jsx: ['#d4a72c', 'code'], mjs: ['#d4a72c', 'code'], cjs: ['#d4a72c', 'code'],
  py: ['#3572a5', 'code'], pyi: ['#3572a5', 'code'], rs: ['#e0a15e', 'code'], go: ['#00add8', 'code'],
  java: ['#b07219', 'code'], rb: ['#cc342d', 'code'], php: ['#777bb4', 'code'], swift: ['#f05138', 'code'], kt: ['#7f52ff', 'code'],
  sh: ['#4c9a4a', 'shell'], bash: ['#4c9a4a', 'shell'], zsh: ['#4c9a4a', 'shell'],
  json: ['#c9a227', 'config'], yml: ['#5b7c99', 'config'], yaml: ['#5b7c99', 'config'], toml: ['#5b7c99', 'config'], ini: ['#5b7c99', 'config'], env: ['#5b7c99', 'config'], cfg: ['#5b7c99', 'config'], conf: ['#5b7c99', 'config'],
  md: ['#4f8ac9', 'markdown'], mdx: ['#4f8ac9', 'markdown'], txt: ['#8a919c', 'plain'], rst: ['#4f8ac9', 'markdown'],
  css: ['#2965f1', 'css'], scss: ['#c6538c', 'css'], less: ['#1d70b8', 'css'],
  html: ['#e34c26', 'code'], htm: ['#e34c26', 'code'], xml: ['#e34c26', 'code'],
  svg: ['#5a67d8', 'image'], png: ['#5a67d8', 'image'], jpg: ['#5a67d8', 'image'], jpeg: ['#5a67d8', 'image'], gif: ['#5a67d8', 'image'], webp: ['#5a67d8', 'image'], ico: ['#5a67d8', 'image'], avif: ['#5a67d8', 'image'],
  sql: ['#c98a1b', 'config'],
}
const DEFAULT_META: [string, string] = ['#8a919c', 'plain']

interface WsEntry {
  name: string
  type: 'directory' | 'file'
  path: string
  rel: string
  size: number | null
}
interface ListResult { ok: boolean; error?: string; path?: string; rel?: string; entries?: WsEntry[]; truncated?: boolean }
interface PeekResult {
  ok: boolean; error?: string; binary?: boolean; size?: number
  lineCount?: number | null; startLine?: number; content?: string; hasMore?: boolean
}

/** 独立图片文件预览:适应容器双限显示;单击进共用放大层(ZoomOverlay,按屏宽放大
 *  ——与 md 内嵌图/Mermaid 同一套放大行为,点任意处/Esc 关闭),不再按原图自然
 *  尺寸溢出滚动;中键/ctrl+点击在新标签页打开原图(保留原能力,不与单击放大抢)。
 *  fit 态只在预览框内自适应,不离开当前页。 */
function ZoomableImage({ src, alt }: { src: string; alt: string }): React.ReactNode {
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

/** 放大查看层(内嵌图片/Mermaid 共用):内容经 Portal 挂到 <body>,固定全屏居中展示,
 *  点任意处或 Esc 关闭;SVG 按原生尺寸等比放大(矢量渲染,放大不糊)。
 *  关键:本层盖在弹窗之上——pointerdown 必须在捕获阶段拦下 stopPropagation,
 *  否则 DrawerRoot 的「点外部关弹窗」(document 捕获 pointerdown)会把关放大这一下
 *  当成点外部、连弹窗一起关掉;Esc 同理要在捕获阶段拦,免得被弹窗的 Esc 关窗逻辑抢先。
 *  注意别拦 click:React 17+ 的事件委托挂在根容器上,窗口捕获阶段 stopPropagation
 *  会让本层自己的 onClick 永远收不到(0.13.8 的回归:光标是 zoom-out 但点不动)。
 *  click 不需要拦——DrawerRoot 只听 pointerdown,不听 click,放行 click 不会关弹窗。 */
function ZoomOverlay(props: { onClose: () => void; children: React.ReactNode }) {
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

/** 媒体文件(图片/PDF/音/视)用浏览器原生元素渲染:字节走宿主受限路由(api/media),
 *  不引任何渲染库;非媒体返回 undefined(走文本预览)。 */
function MediaPreview(props: { root: string; rel: string; name: string }): React.ReactNode | null {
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
interface TreeResult { ok: boolean; error?: string; name?: string; entries?: WsEntry[]; entryCount?: number; truncated?: boolean }
interface ConfigResult { ok: boolean; ignore?: string[]; max?: number; peekMaxLines?: number }

// ---------- 运行期配置(内存级;面板设置 Tab 与 DSH 设置页共享) ----------
const NOISE = ['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.pytest_cache', '.ruff_cache', '.mypy_cache', 'dist', 'build', '.next', '.nuxt', 'coverage', '.idea', 'target']
interface WsCfg {
  hideNoise: boolean
  showSize: boolean
  refStyle: 'relative' | 'absolute'
  /** 默认宽度:仅左下角拉手双击恢复时用,平时宽度由手动拖拽记忆 */
  width: number
  /** 接管默认文件打开:会话里点击文件优先用本插件右栏 tab(extension 档),关则交回内置预览 */
  takeover: boolean
  /** 文件被外部修改时自动重载右栏预览(编辑未保存时只提醒) */
  autoRefresh: boolean
}
const CFG_DEFAULTS: WsCfg = { hideNoise: true, showSize: true, refStyle: 'relative', width: 384, takeover: true, autoRefresh: true }
let cfg: WsCfg = { ...CFG_DEFAULTS }
const cfgListeners = new Set<(c: WsCfg) => void>()
const getCfg = (): WsCfg => cfg
const notifyCfg = (): void => { cfgListeners.forEach((fn) => fn(cfg)) }
const syncHostCfg = (): void => {
  void api<ConfigResult>('config', { ignore: cfg.hideNoise ? NOISE.slice() : [] }).catch(() => {})
}
const setCfg = (patch: Partial<WsCfg>): void => { cfg = { ...cfg, ...patch }; notifyCfg(); syncHostCfg() }
const resetCfg = (): void => { cfg = { ...CFG_DEFAULTS }; notifyCfg(); syncHostCfg() }
const subscribeCfg = (fn: (c: WsCfg) => void): (() => void) => { cfgListeners.add(fn); return () => { cfgListeners.delete(fn) } }
syncHostCfg()

// ---------- 目录树文本(目录拖拽 / 多选批量插入共用) ----------
async function fetchTreeText(root: string, rel: string, depth = 3): Promise<string | null> {
  try {
    const res = await api<TreeResult>('tree', { root, rel, depth })
    if (!res.ok || !res.entries) { console.warn('ws-tree.tree failed', res.error); return null }
    return formatTreeBlock(res.name ?? basename(root), res.entries, res.truncated === true)
  } catch (err) {
    console.warn('ws-tree.tree failed', String((err as Error)?.message ?? err))
    return null
  }
}

function FolderSvg({ open }: { open: boolean }) {
  return <svg viewBox="0 0 16 16" width={16} height={16} className={C('dshwe-ico dshwe-folder-svg')} aria-hidden="true">
    <path d={FOLDER_D} fill={open ? '#e8c47c' : '#dcb67a'} />
  </svg>
}
function FileSvg({ color, glyph }: { color: string; glyph: string }) {
  return <svg viewBox="0 0 16 16" width={16} height={16} className={C('dshwe-ico')} aria-hidden="true">
    <path d={DOC_BODY} fill={color} />
    <path d={DOC_FOLD} fill="rgba(255,255,255,.92)" />
    {glyph !== '' ? <path d={glyph} fill="none" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
  </svg>
}
function ChevronSvg({ open }: { open: boolean }) {
  return <svg viewBox="0 0 16 16" width={14} height={14} className={C('dshwe-chev') + (open ? ` ${C('dshwe-chev-on')}` : '')} aria-hidden="true">
    <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}
function TabFolderSvg() {
  return <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d={FOLDER_D} fill="currentColor" /></svg>
}
function GearSvg() {
  return <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d={GEAR_D} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function iconFor(entry: WsEntry, open: boolean): React.ReactNode {
  if (entry.type === 'directory') return <FolderSvg open={open} />
  const meta = FILE_META[extOf(entry.name)] ?? DEFAULT_META
  return <FileSvg color={meta[0]} glyph={GLYPHS[meta[1]] ?? ''} />
}

// ---------- Markdown 渲染视图(React 元素构建,无 innerHTML,XSS 安全) ----------
// 上下文:md 文件的工作区根 + 工作区相对路径(内嵌图相对路径以 md 所在目录为基解析)
interface MdRenderCtx { root: string; mdRel: string }

/** md 内嵌图片块:挂载即自动加载(本地 media 路由/外链直连,失败保留在框内可重试),
 *  点图放大;「隐藏图片」收回图片只留边框条。解析不出(越界/不支持类型/file: 等)回退纯文本 alt。 */
function MdImageBlock(props: { alt: string; rawSrc: string; ctx: MdRenderCtx }) {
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

function renderMdInline(nodes: MdInline[], keyPrefix: string, ctx: MdRenderCtx | null): React.ReactNode[] {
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
// ---------- Mermaid 图表块:点击才从 CDN 懒加载渲染,失败回落源码 ----------
function MermaidBlock(props: { code: string; idKey: string }) {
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
  const renderNow = (): void => {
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
  }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
/**
 * 裸 SVG 清洗后注入:剥 script/foreignObject、on* 事件属性、javascript: 链接,
 * 其余原样。清洗只删危险部分,不重写结构(保持原图外观);删空则回落源码文本。
 */
function sanitizeInlineSvg(raw: string): string {
  let s = raw
  s = s.replace(/<script[\s\S]*?<\/script\s*>/gi, '')
  s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
  s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  s = s.replace(/\s(?:href|xlink:href)\s*=\s*("|')(?:\s*javascript:[^"']*)\1/gi, '')
  s = s.replace(/\s(?:href|xlink:href)\s*=\s*javascript:[^\s>]*/gi, '')
  return s.trim() === '' ? '' : s
}

/** 裸 SVG 块:清洗后在边框内注入(与 Mermaid/图片同框风格),点图放大看全文。 */
function InlineSvgBlock(props: { text: string }) {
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

function renderMdBlocks(nodes: MdNode[], keyPrefix: string, ctx: MdRenderCtx | null = null): React.ReactNode[] {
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

/** 每会话 cwd 表(右栏接管按地址里的 sessionId 查根目录;每次 sessions 快照刷新全量重写) */
const sessionCwds = new Map<string, string>()
const sessionCwdListeners = new Set<() => void>()
function notifySessionCwds(): void { sessionCwdListeners.forEach((fn) => fn()) }
function getSessionCwd(sessionId: string): string | null {
  return sessionCwds.get(sessionId) ?? null
}
function setSessionCwd(sessionId: string, cwd: string | null): boolean {
  if (cwd) {
    if (sessionCwds.get(sessionId) === cwd) return false
    sessionCwds.set(sessionId, cwd)
    return true
  }
  return sessionCwds.delete(sessionId)
}
function subscribeSessionCwds(fn: () => void): () => void {
  sessionCwdListeners.add(fn)
  return () => { sessionCwdListeners.delete(fn) }
}

// ---------- 右栏接管 tab(extension 档接管内置 kind:会话里点文件经选型转交弹窗预览页) ----------
// 宿主选型:tab 注册表按档位 extension > builtin > fallback 排名(内置 text 是
// fallback、与任何档都不共存;changes-review 是 builtin)。因此接管必须走
// 插件私有 kind + extension 档:私有 kind 不与内置共存规则冲突,靠档位压过
// 内置 fallback/builtin 选型胜出;开关(canOpen)关闭时内置定义自动恢复。
// (桌面端 0.3.0-rc.2 实测:以同名 text + extension 注册会被注册表以
//  "tab kind already registered" 拒绝,接管永远落不到本插件。)
// 正文(FileTabBody)挂载后把文件转交到弹窗「预览」页(requestPreviewOpen)并关掉
// 右侧栏标签;解析失败/会话根目录未知时保留正文兜底渲染,不依赖宿主 Remote 读文件接口。
const FILE_TAB_ID = '@doubleelec/dsh-file-pop'
const REVIEW_TAB_ID = '@doubleelec/dsh-file-pop/changes-review'
// 私有 kind(0.14.x 主路):不再与内置同名抢 kind——同名注册在 fallback 宿主
// 上必抛 "tab kind already registered"。以 extension 档 + 与内置同款 pattern
// 注册,选型排名压过内置,接管行为不变;正文按 definition id(包名)分发到
// sidebar.right.pane.tab,Observer 按 tab 身份(providerId/ownerId)认领。
const FILE_FALLBACK_KIND = 'dshwe-file'
const REVIEW_FALLBACK_KIND = 'dshwe-changes-review'
/**
 * 判断一个右栏标签是不是本插件的:按 tab 身份(providerId/ownerId 为插件 id),
 * 不再按 kind 等值——接管标签的 kind 可能是插件私有 kind(dshwe-file /
 * dshwe-changes-review)或与内置同名(text),按 kind 判断会把内置标签也误认
 * 成自己的,导致持续隐藏侧栏整列、展开按钮一并消失。
 */
function isOwnTab(tab: { providerId?: string; ownerId?: string; kind?: string } | null | undefined): boolean {
  if (!tab) return false
  if (tab.providerId === FILE_TAB_ID || tab.ownerId === FILE_TAB_ID) return true
  if (tab.providerId === REVIEW_TAB_ID || tab.ownerId === REVIEW_TAB_ID) return true
  return false
}
const WHOLE_MAX = 512 * 1024
const PAGE_SIZE = 200

interface TabPropsLike {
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

interface SidebarRightLike {
  isExpanded?: () => boolean
  toggleExpanded?: () => void
  active?: () => { kind?: string; providerId?: string; ownerId?: string } | undefined
}

let sidebarRightSvc: SidebarRightLike | null = null

/** 转交后关掉右侧栏本标签;正文在布局阶段(绘制前)调用时标签尚未进 layout、closeIn 会落空,故下一帧再试一次;关闭后恢复整列可见性。 */
const closeTabAfterHandoff = (close: (() => void) | undefined): void => {
  close?.()
  window.setTimeout(() => { close?.(); showSidebarColumn() }, 320)
}

/** 若右侧栏还展开着则收起整列(用户诉求:进小窗时右侧栏别打开)。 */
const collapseSidebarIfExpanded = (): void => {
  try {
    if (sidebarRightSvc?.isExpanded?.() === true) sidebarRightSvc.toggleExpanded?.()
  } catch { /* 无屏幕会话时忽略 */ }
}

// 转交前隐藏右侧栏整列:宿主在正文挂载前就展开了列,直接删 data 属性会被
// React 下一渲染覆盖,故改用标记类 + 全局式样(同悬停对比抑制的式样块管理),
// 标签关掉后移除标记恢复。仅隐藏视觉,不改布局状态。
const hideSidebarColumn = (): void => {
  document.documentElement.classList.add('dshwe-takeover-hide-sidebar')
}
const showSidebarColumn = (): void => {
  document.documentElement.classList.remove('dshwe-takeover-hide-sidebar')
}

/** 订阅每会话 cwd 表变化(正文重算目标根目录用)。 */
function useCwdVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => subscribeSessionCwds(() => setV((n) => n + 1)), [])
  return v
}

function useTakeoverCfg(): { takeover: boolean; autoRefresh: boolean } {
  const [c, setC] = useState<{ takeover: boolean; autoRefresh: boolean }>({ takeover: cfg.takeover, autoRefresh: cfg.autoRefresh })
  useEffect(() => subscribeCfg((v) => setC({ takeover: v.takeover, autoRefresh: v.autoRefresh })), [])
  return c
}

/**
 * 地址 → {root, rel} 或拒绝原因。同时认 session / absolute 两种文件地址:
 * - 工作区内:root = 会话 cwd,rel = 相对部分;
 * - 工作区外(含 ../ 出圈):归一化绝对路径后拆「父目录 + 文件名」转交弹窗
 *   (root = 父目录,rel = 文件名),不再直接返回 outside 落回内置侧栏。
 */
function resolveTakeoverTarget(
  address: string,
  sessionId: string | undefined,
  cwdFor: (id: string) => string | null,
): { root: string; rel: string } | { error: string } {
  const parsed = parseSessionFileAddress(address)
  const absolute = parsed === undefined ? parseAbsoluteFileAddress(address) : undefined
  if (!parsed && !absolute) return { error: 'invalid' }
  const rawPath = parsed ? parsed.path : absolute!.path
  const p = rawPath.replace(/\\/g, '/')
  if (p === '') return { error: 'dir' }
  const cwd = parsed ? (cwdFor(parsed.sessionId) ?? (parsed.sessionId === sessionId ? activeCwd : null)) : (sessionId ? cwdFor(sessionId) : null) ?? activeCwd ?? null
  if (isAbsoluteFsPath(p)) {
    const abs = normalizeAbsPath(p)
    // 工作区内:root = cwd,rel = 相对部分
    if (cwd) {
      const rel = relFromAbs(cwd, abs)
      if (rel !== undefined) {
        if (rel === '') return { error: 'dir' }
        return { root: cwd, rel }
      }
    }
    // 工作区外:拆父目录 + 文件名转交
    const { dir, base } = splitAbsDirBase(abs)
    if (base === '') return { error: 'dir' }
    return { root: dir, rel: base }
  }
  // 相对路径:先与 cwd 一起归一(处理 ../),再按上面的绝对规则分流
  if (!cwd) return { error: 'noroot' }
  const abs = normalizeAbsPath(p, cwd)
  const rel = relFromAbs(cwd, abs)
  if (rel !== undefined) {
    if (rel === '') return { error: 'dir' }
    return { root: cwd, rel }
  }
  const { dir, base } = splitAbsDirBase(abs)
  if (base === '') return { error: 'dir' }
  return { root: dir, rel: base }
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
function FileTabBody(props: TabPropsLike) {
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
    () => resolveTakeoverTarget(contentId, sessionId, getSessionCwd),
    // cwdVersion 变化时重算(getSessionCwd 读取的外置表不在依赖里)
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal, liveVersion])

  // 接管转交:选型命中后本正文只做一次转交——把文件送进插件弹窗的「预览」页
  // 并打开弹窗,随后关掉本右侧栏标签;转交失败(解析不了/会话根目录未知)时
  // 保留本正文兜底渲染,不让点击落空。行号页由转交请求决定起始页(loadPreviewPage
  // 当前只支持从第 0 页打开,行号参数暂只在正文兜底路径生效)。
  const handedOffRef = useRef('')
  // 布局阶段转交:在浏览器绘制出右侧栏标签之前就请求转交、关标签并收起整列,
  // 用户看不到侧边栏弹出(标签在宿主选型时必然先创建,此处赶在首帧绘制前关掉)。
  useLayoutEffect(() => {
    if (!('root' in target)) return
    const handoffKey = `${target.root}\n${target.rel}\n${revision}\n${lineParam ?? ''}`
    if (handedOffRef.current === handoffKey) return
    handedOffRef.current = handoffKey
    hideSidebarColumn()
    requestPreviewOpen(target.root, target.rel, basename(target.rel))
    setOpen(true)
    closeTabAfterHandoff(tabActions?.close)
    collapseSidebarIfExpanded()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, revision, lineParam])

  // 首次/地址变化:读文件(行号参数决定起始页);同一 revision 的后续 effect 不再重复标记,
  // 定位 effect 等数据到齐后自己滚动(仅当目标行不在预加载的那一页时才另读一页)
  useEffect(() => {
    if (!('root' in target)) return
    if (seenLineRef.current.revision !== revision || seenLineRef.current.line !== lineParam) {
      seenLineRef.current = { revision: -1, line: lineParam }
    }
    void load(target.root, target.rel, pageForLine(lineParam ?? 1, PAGE_SIZE))
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      if ('root' in target) void load(target.root, target.rel, page)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      if ('root' in target) void load(target.root, target.rel, cur.page, false, 'reload')
    } else {
      setState((prev) => ({ ...prev, changed: true, version: liveVersion }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVersion, targetKey])

  // 刷新命令(标题栏刷新快捷键)
  useEffect(() => {
    if (!tabActions?.bindCommands) return
    return tabActions.bindCommands({
      refresh: () => { if ('root' in target) void load(target.root, target.rel, stateRef.current.page, false, 'reload') },
    }) as () => void
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const useRel = cfg.refStyle === 'relative' && target.root === activeCwd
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

/** 拉宿主 changes-review 的摘要/对比(与宿主 HostReadStore 同款:按 URL fetch 一次,失败态可重试)。 */
async function fetchChangesJson(url: string): Promise<unknown | null> {
  const res = await fetch(url)
  if (!res.ok) return null
  return res.json() as Promise<unknown>
}

interface ReviewFileState {
  summary: import('./format').ChangesSummaryLike | null
  summaryErr: string | null
  index: number
  split: boolean
  wrap: boolean
  diff: ChangesDiffLike | null
  diffErr: string | null
  loading: boolean
}

/** changes-review 正文:文件切换 + 统一/双列对比 + 打开文件本身(走本插件 file tab)。 */
function ReviewTabBody(props: {
  coords: import('./format').ChangesReviewCoordinates
  navParams?: { index?: number }
  revision: number
  sessionId?: string
  tabActions?: { bindCommands?: (c: { refresh?: () => void }) => unknown; openResource?: (address: string, options?: { params?: { line?: number } }) => void; close?: () => void }
}) {
  const { coords, sessionId, tabActions } = props
  const activeSessionId = sessionId ?? coords.sessionId
  const [st, setSt] = useState<ReviewFileState>({ summary: null, summaryErr: null, index: 0, split: true, wrap: false, diff: null, diffErr: null, loading: true })
  const navIndex = typeof props.navParams?.index === 'number' && Number.isSafeInteger(props.navParams.index) && props.navParams.index >= 0 ? props.navParams.index : undefined
  const stRef = useRef(st)
  stRef.current = st
  const loadedRef = useRef<string>('')
  const loadSeq = (seq: number, index: number, force = false): void => {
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
  }
  useEffect(() => {
    const want = navIndex ?? stRef.current.index
    loadSeq(coords.seq, want)
    // 单文件时默认直达文件本身(点开即见文件,不必再点一次);多文件保留对比页供切换。
    // 自动打开一次为限:revise 变化或用户手动留在对比页时不重复跳转。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords.sessionId, coords.seq, props.revision])
  useEffect(() => {
    if (!tabActions?.bindCommands) return
    return tabActions.bindCommands({
      refresh: () => { loadSeq(coords.seq, stRef.current.index, true) },
    }) as () => void
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabActions, coords.seq])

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
    const cwd = getSessionCwd(activeSessionId) ?? undefined
    const rel = changedFileRelLocal(cwd, target.path)
    if (!cwd || rel === undefined) return
    handedOffRef.current = handoffKey
    hideSidebarColumn()
    requestPreviewOpen(cwd, rel, basename(target.path))
    setOpen(true)
    closeTabAfterHandoff(tabActions?.close)
    collapseSidebarIfExpanded()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, navIndex, files.length, coords.sessionId, coords.seq])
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
    const cwd = getSessionCwd(activeSessionId) ?? undefined
    const rel = changedFileRelLocal(cwd, file.path)
    if (cwd && rel !== undefined) {
      hideSidebarColumn()
      requestPreviewOpen(cwd, rel, basename(file.path))
      setOpen(true)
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
        <div className={C('dshwe-preview-name')} title={file !== undefined && getSessionCwd(activeSessionId) ? `${getSessionCwd(activeSessionId)!.replace(/\/+$/, '')}/${changedFileRelLocal(getSessionCwd(activeSessionId) ?? undefined, file.path) ?? file.path}` : undefined}>{file !== undefined ? (changedFileRelLocal(getSessionCwd(activeSessionId) ?? undefined, file.path) ?? file.display) : tr('review.title', { turn: coords.turn })}</div>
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

// ---------- 共享状态(面板开关 / 输入桥) ----------
const openListeners = new Set<(v: boolean) => void>()
let open = false
const getOpen = (): boolean => open
const setOpen = (v: boolean): void => { open = v; openListeners.forEach((fn) => fn(open)) }
const subscribeOpen = (fn: (v: boolean) => void): (() => void) => { openListeners.add(fn); return () => { openListeners.delete(fn) } }
// 打开/关闭右侧文件弹窗(纯 UI 状态,不驱动壳的 details 列)
const toggleDrawer = (): void => { setOpen(!getOpen()) }
// 关闭弹窗
const closeDrawer = (): void => { setOpen(false) }

// 动态测量弹窗区域:默认几何 = 顶部盖住 header 胶囊、底部盖住输入框上部,
// 宽度取会话列宽 55%(略过半)。窗口/header/composer 变化时实时更新
// 根因:高度 = composer 顶部 − header 底部 − 16,输入框多行变高、手机键盘弹起
// (visualViewport 缩小)、会话切换后旧监听没更新都会让它变矮;旧下限 200 被
// 头部+搜索框(~150px)吃完就只剩几行。数学部分抽到 popupLayout.ts 做单测。
// ---------- 视口高度:移动端键盘弹起时 visualViewport.height 缩小,innerHeight 不变——取小者 ----------
const viewportHeight = (): number => Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight)

const measurePopup = (): { top: number; height: number } => {
  // 移动端键盘弹起时 visualViewport.height 缩小,innerHeight 不变——取小者
  const vh = viewportHeight()
  const header = queryHeader()
  const hr = rectOf(header)
  // 桌面标题栏高度(宿主正式契约):根元素 data-windows-titlebar +
  // --dsh-windows-titlebar-height;普通浏览器无此属性时为 null,退 header 顶。
  const top = autoPopupTop(isVisibleRect(hr) ? hr.top : null, measureTitlebarHeight())
  const composer = queryComposer()
  const cr = rectOf(composer)
  const bottomLimit = autoPopupBottom(isVisibleRect(cr) ? cr.top : null, vh)
  return { top, height: autoPopupHeight(top, bottomLimit, vh) }
}

/** 读桌面标题栏高度:根元素 data-windows-titlebar + CSS 变量(与 dockkit 同款)。 */
const measureTitlebarHeight = (): number | null => {
  try {
    const root = document.documentElement
    if (!root.hasAttribute('data-windows-titlebar')) return null
    return parseTitlebarHeight(getComputedStyle(root).getPropertyValue('--dsh-windows-titlebar-height'))
  } catch { return null }
}

/** 默认宽度测量:会话列宽(主窗口去掉左侧边栏)的 55%;不可测退设置页宽度。 */
const measureDefaultWidth = (fallback: number): number => {
  try {
    const composer = queryComposer()
    const cr = rectOf(composer)
    if (composer instanceof HTMLElement && isVisibleRect(cr)) {
      let p: HTMLElement | null = composer.parentElement
      while (p && p !== document.body) {
        const r = rectOf(p)
        if (isVisibleRect(r) && r.width >= cr.width + 40 && r.top <= cr.top - 100) {
          return autoPopupWidth(r.width, window.innerWidth, fallback)
        }
        p = p.parentElement
      }
    }
  } catch { /* 无屏幕会话时退兜底宽度 */ }
  return clampPopupWidth(fallback, window.innerWidth)
}

// 全屏测量:只罩会话消息区。
// 左边界顺输入框向上冒泡找会话列容器:输入框恒可见且必在会话列内,
// 向上爬的第一个"明显比输入框宽"的可见祖先即会话列(收起 x=56 / 展开 x=280,
// 实时跟随侧边栏伸缩)。这比查 [data-slot="sidebar"]/会话列槽位可靠 ——
// 槽位可能是 0 宽占位、会话列可能有隐藏副本,冒泡只认有盒子的祖先。
// 右 = 可见 details 栏左 edge - 8(没打开时退视口右 edge);
// 上 = 桌面标题栏高度(dockkit 同款:--dsh-windows-titlebar-height,全屏回落 20px;
//     无此属性的普通浏览器为 0,仍顶满视口,工具栏全盖住;纵向空间全给文件预览);
// 下 = 视口底 - 8(盖住输入框:用户要求最大化时输入框也盖住,关弹窗即可恢复输入;
//     底部仅留 8px 边距,不再为输入框预留——代价是全屏时打不了字,退出全屏/关闭即恢复)。
const measureFullscreen = (): { top: number; left: number; width: number; height: number } => {
  const vh = viewportHeight()
  const vw = window.innerWidth
  const header = queryHeader()
  const composer = queryComposer()
  const details = pickVisible('[data-slot="details"]')
  const composerRect = rectOf(composer)
  const dtRect = rectOf(details)
  // 会话列:从输入框向上冒泡。注意包输入框的栈容器虽宽、顶部却与输入框齐平,
  // 必须跳过 —— 只要"更宽且向上延伸至少 100px"(盖住消息区)的可见祖先。
  // 同时记下最深宽容器的 left(短会话列的极端 fallback,至少保证左侧让位正确)。
  let colRect: DOMRect | null = null
  let colLeft: number | null = null
  if (composer instanceof HTMLElement && isVisibleRect(composerRect)) {
    let p: HTMLElement | null = composer.parentElement
    while (p && p !== document.body) {
      const r = rectOf(p)
      if (isVisibleRect(r) && r.width >= composerRect.width + 40) {
        if (colLeft === null) colLeft = r.left
        if (r.top <= composerRect.top - 100) { colRect = r; break }
      }
      p = p.parentElement
    }
  }
  // 冒泡失败才退到槽位查询(只认可见节点)
  if (!colRect) {
    const col = queryConvCol(header)
    const r = rectOf(col)
    if (isVisibleRect(r)) colRect = r
  }
  const left = colRect ? Math.round(colRect.left) + 8 : colLeft !== null ? Math.round(colLeft) + 8 : 16
  const right = isVisibleRect(dtRect) && dtRect.left > left ? Math.round(dtRect.left) - 8 : vw - 16
  // 上:桌面标题栏高度(系统按钮行不盖),测不到回落 0 顶满视口(与 dockkit 全屏回落同向)
  const top = measureTitlebarHeight() ?? 0
  // 下:视口底 - 8 —— 全屏覆盖输入框(用户要求)。composerRect 仅供冒泡找会话列,
  // 不再用于底部收窄;输入框被盖住期间打不了字,退出全屏/关闭弹窗即恢复。
  const bottomLimit = vh - 8
  const out = {
    top,
    left,
    width: Math.max(320, right - left),
    height: Math.max(320, bottomLimit - top),
  }
  return out
}

// 可见节点挑选:页面可能有多个会话副本(非活跃会话的隐藏节点 rect 全 0),
// 只选非零面积最大的;一个都不可见时返回 null(由调用方 fallback,不再用隐藏节点)
const rectOf = (el: Element | null): DOMRect | null =>
  el instanceof HTMLElement ? el.getBoundingClientRect() : null
const isVisibleRect = (r: DOMRect | null): r is DOMRect =>
  !!r && r.width > 0 && r.height > 0
function pickVisible(sel: string): Element | null {
  const all = Array.from(document.querySelectorAll(sel))
  let best: Element | null = null
  let bestArea = 0
  for (const el of all) {
    const r = rectOf(el)
    if (!isVisibleRect(r)) continue
    const area = r.width * r.height
    if (area > bestArea) { bestArea = area; best = el }
  }
  return best
}
// composer 锚点:输入框容器(实测 data-slot="conversation.composer.bar",
// 旧 [data-composer-card] 在当前壳不存在,仅作兼容 fallback)
const queryComposer = (): Element | null =>
  pickVisible('[data-slot="conversation.composer.bar"], [data-slot="conversation.composer"], [data-composer-card]')
// 会话列锚点:只认可见节点 —— 可见 header 的会话祖先(且该祖先可见)优先,
// 否则直接取面积最大的可见会话列。header 本身常被压成 0 高,不可靠时直接忽略它。
const queryConvCol = (header: Element | null): Element | null => {
  const viaHeader = header instanceof HTMLElement ? header.closest('[data-slot="conversation"]') : null
  if (viaHeader instanceof HTMLElement && isVisibleRect(rectOf(viaHeader))) return viaHeader
  return pickVisible('[data-slot="conversation"]')
}
const queryHeader = (): Element | null =>
  pickVisible('[data-slot="conversation.session.header"]')

// ---------- 输入桥接口:插入 @引用 文本 ----------
// 插入语义:优先插到编辑器光标处(captureInsertion + insertText,官方 InputActions 契约),
// 只有光标插入被拒(draft 已变/提交中)才退化为末尾追加。绝不整文替换,保护原文。
interface InputActionsLike {
  captureInsertion?: () => unknown
  insertText?: (text: string, span: unknown) => boolean
  setDraft?: (d: string) => void
}
/** 光标插入,被拒回 false(调用方再退化追加) */
function insertAtCaret(actions: InputActionsLike, text: string): boolean {
  try {
    if (typeof actions.captureInsertion !== 'function' || typeof actions.insertText !== 'function') return false
    const span = actions.captureInsertion()
    if (span === undefined || span === null) return false
    return actions.insertText(text, span) === true
  } catch {
    return false
  }
}
interface WsBridge {
  /** 插入文本到输入框(光标处,退化末尾追加) */
  insert(text: string): void
}
let bridge: WsBridge | null = null
const setBridge = (b: WsBridge | null): void => { bridge = b }
const getBridge = () => bridge

// ---------- @ 触发源:工作区文件搜索 ----------
interface FlatFile { rel: string; name: string; type: 'directory' | 'file'; path: string }

/** 当前工作区根目录(Panel 打开/切换时同步;也可由 apply() 通过 sessions 服务自动推导) */
let activeWorkspaceRoot: string | null = null
const rootListeners = new Set<(r: string | null) => void>()
const setActiveRoot = (r: string | null): void => {
  if (r !== activeWorkspaceRoot) {
    activeWorkspaceRoot = r
    rootListeners.forEach((fn) => fn(r))
    if (r !== null) invalidateFileCache() // 根目录变化时清除文件缓存
  }
}

/** 从 sessions 服务自动推导工作区根目录(面板未打开时的 fallback) */
let sessionsCwdRoot: string | null = null

/** 当前会话的 cwd(用于 @ 引用格式化:判断是否可用相对路径) */
let activeCwd: string | null = null
const cwdListeners = new Set<(c: string | null) => void>()
function setActiveCwd(c: string | null): void {
  if (c === activeCwd) return
  activeCwd = c
  cwdListeners.forEach((fn) => fn(c))
}

/** 当前会话 id(mainView 行;预览记忆按它分桶,切会话各恢复各的) */
let activeSessionId: string | null = null
const sessionIdListeners = new Set<(id: string | null) => void>()
function setActiveSessionId(id: string | null): void {
  if (id === activeSessionId) return
  activeSessionId = id
  sessionIdListeners.forEach((fn) => fn(id))
}
function getActiveSessionId(): string | null { return activeSessionId }
/** 订阅当前会话 id(与 useActiveCwd 同款:模块级值 + 监听集合) */
function useActiveSessionId(): string | null {
  const [id, setId] = useState<string | null>(() => activeSessionId)
  useEffect(() => {
    const sync = (v: string | null): void => setId((prev) => (prev === v ? prev : v))
    sessionIdListeners.add(sync)
    sync(activeSessionId)
    return () => { sessionIdListeners.delete(sync) }
  }, [])
  return id
}
/** 通知根目录订阅者(不碰文件缓存;缓存清除仍只归 setActiveRoot 管) */
function emitRoot(): void {
  const r = getEffectiveRoot()
  rootListeners.forEach((fn) => fn(r))
}
function getEffectiveRoot(): string | null {
  return activeWorkspaceRoot ?? sessionsCwdRoot
}

/**
 * 订阅有效工作区根目录。
 *
 * 背景(DSH 0.2.0 起):`shell.overlay` 等 slot 改传空 props(`renderSlot("shell.overlay", {})`),
 * 旧的 `props.useSessions` 注入不再存在(调用即 TypeError,整棵面板树崩溃)。
 * 改为订阅模块级 root(Panel 开关经 setActiveRoot 同步;sessions cwd 经 apply 订阅兜底)。
 */
function useEffectiveRoot(): string | null {
  const [root, setRoot] = useState<string | null>(() => getEffectiveRoot())
  useEffect(() => {
    const sync = (): void => {
      const r = getEffectiveRoot()
      setRoot((prev) => (prev === r ? prev : r))
    }
    rootListeners.add(sync)
    sync()
    return () => { rootListeners.delete(sync) }
  }, [])
  return root
}

/** 订阅当前会话 cwd(同上,不再经 slot props 注入) */
function useActiveCwd(): string | null {
  const [cwd, setCwd] = useState<string | null>(() => activeCwd)
  useEffect(() => {
    const sync = (c: string | null): void => setCwd((prev) => (prev === c ? prev : c))
    cwdListeners.add(sync)
    sync(activeCwd)
    return () => { cwdListeners.delete(sync) }
  }, [])
  return cwd
}

/** 文件列表缓存:root → files */
let fileCacheRoot: string | null = null
let fileCache: FlatFile[] = []
let fileCachePromise: Promise<FlatFile[]> | null = null

async function fetchAllFiles(root: string): Promise<FlatFile[]> {
  if (fileCacheRoot === root && fileCache.length > 0) return fileCache
  if (fileCachePromise) return fileCachePromise
  fileCachePromise = (async () => {
    try {
      // 增加深度和条目数限制，以支持更深层级的目录搜索
      const res = await api<TreeResult>('tree', { root, rel: '', depth: 10, maxEntries: 5000 })
      if (!res.ok || !res.entries) return []
      const files: FlatFile[] = res.entries.map((e) => ({
        rel: e.rel, name: e.name, type: e.type,
        path: root.replace(/\/+$/, '') + '/' + e.rel,
      }))
      fileCacheRoot = root
      fileCache = files
      return files
    } catch {
      return []
    } finally {
      fileCachePromise = null
    }
  })()
  return fileCachePromise
}

function invalidateFileCache(): void { fileCacheRoot = null; fileCache = [] }

// ---------- 会话头部工具区按钮(与 session log 同排:功能名称 + 图标胶囊) ----------
// 开着再点 = 关闭(标准 toggle)。注意 CSS Module 类名经哈希,document 级 closest
// 必须用 data 属性定位 —— 因此按钮带 data-dshwe-toggle,关闭后 300ms 内
// 点外部自动关闭监听忽略该按钮(否则 pointerdown 先关、click 再开,看起来像"刷新")。
/** 胶囊文案:当前 Git 分支(有仓库显示「当前分支：xxx」,无仓库回退原标题)。 */
function useGitBranchLabel(): string {
  const cwd = useActiveCwd()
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

function HeaderAction() {
  const [on, setOn] = useState(getOpen())
  useEffect(() => subscribeOpen(setOn), [])
  const label = useGitBranchLabel()
  return (
    <button type="button" data-dshwe-toggle="" className={C('dshwe-hicon') + (on ? ` ${C('dshwe-hicon-on')}` : '')}
      onClick={toggleDrawer} title={tr('drawer.tip')} aria-label={tr('drawer.open')} aria-expanded={on}>
      <span>{label}</span>
      <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true">
        <path d={FOLDER_D} fill="currentColor" />
      </svg>
    </button>
  )
}

// ---------- 输入桥(捕获 inputActions) ----------
function DockBridge(props: { useInput?: (s: unknown) => unknown; inputActions?: InputActionsLike }) {
  const input = props.useInput ? (props.useInput((s: unknown) => s) as { draft?: string }) : undefined
  const actions = props.inputActions
  const draftRef = useRef(input?.draft ?? '')
  draftRef.current = input?.draft ?? ''
  useEffect(() => {
    if (!actions) return
    setBridge({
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

// ---------- 设置控件 ----------
function SwitchRow(props: { label: string; caption?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={C('dshwe-setrow')}>
      <div className={C('dshwe-setinfo')}>
        <div className={C('dshwe-setlabel')}>{props.label}</div>
        {props.caption ? <div className={C('dshwe-setcap')}>{props.caption}</div> : null}
      </div>
      <button type="button" role="switch" aria-checked={props.checked} className={C('dshwe-switch')}
        onClick={() => props.onChange(!props.checked)} aria-label={props.label} />
    </div>
  )
}
function SelectRow(props: { label: string; caption?: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) {
  return (
    <div className={C('dshwe-setrow')}>
      <div className={C('dshwe-setinfo')}>
        <div className={C('dshwe-setlabel')}>{props.label}</div>
        {props.caption ? <div className={C('dshwe-setcap')}>{props.caption}</div> : null}
      </div>
      <select className={C('dshwe-setselect')} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}
function SettingsView() {
  const [c, setC] = useState(getCfg())
  useEffect(() => subscribeCfg(setC), [])
  const refOpts = [
    { value: 'relative', label: tr('settings.refStyle.rel') },
    { value: 'absolute', label: tr('settings.refStyle.abs') },
  ]
  // 版本号取自 package.json(构建时打进 bundle,DSH 加载的代码版本即显示的版本)
  const version = (pkg as { version?: string }).version ?? '?'
  return (
    <div className={C('dshwe-set')}>
      <div className={C('dshwe-star-section')}>
        <div className={C('dshwe-star-row')}>
          <div className={C('dshwe-star-info')}>
            <div className={C('dshwe-star-label')}>{tr('star.ask')}</div>
          </div>
          <a className={C('dshwe-star-link')}
            href="https://github.com/doubleelec/dsh-file-pop"
            target="_blank" rel="noreferrer">
            {tr('star.cta')}
          </a>
        </div>
      </div>
      <div className={C('dshwe-setsec')}>{tr('settings.general')}</div>
      <SwitchRow label={tr('settings.hideNoise')} caption={tr('settings.hideNoise.desc')} checked={c.hideNoise} onChange={(v) => setCfg({ hideNoise: v })} />
      <SwitchRow label={tr('settings.showSize')} checked={c.showSize} onChange={(v) => setCfg({ showSize: v })} />
      <SelectRow label={tr('settings.refStyle')} value={c.refStyle} options={refOpts} onChange={(v) => setCfg({ refStyle: v as 'relative' | 'absolute' })} />
      <div className={C('dshwe-setsec')}>{tr('settings.open')}</div>
      <SwitchRow label={tr('settings.takeover')} caption={tr('settings.takeover.desc')} checked={c.takeover} onChange={(v) => setCfg({ takeover: v })} />
      <SwitchRow label={tr('settings.autoRefresh')} caption={tr('settings.autoRefresh.desc')} checked={c.autoRefresh} onChange={(v) => setCfg({ autoRefresh: v })} />
      <div className={C('dshwe-setfoot')}>
        <button type="button" className={C('dshwe-prevbtn')} onClick={resetCfg}>{tr('settings.restore')}</button>
      </div>
      <div className={C('dshwe-setnote')}>{tr('settings.note')}</div>
      <div className={C('dshwe-setnote')}>{tr('settings.version', { ver: version })}</div>
    </div>
  )
}

// ---------- 右侧面板(顶部 Tab:文件 / 设置) ----------
// 注意:DSH 0.2 起 slot 传空 props,不再注入 useSessions/useWorkspaces;
// root/cwd 改经 useEffectiveRoot()/useActiveCwd() 从 cordis 服务订阅。
function Panel(props: {
  onDraggingChange: (v: 'file' | 'dir' | null) => void
  fullscreen: boolean
  onToggleFullscreen: () => void
}) {
  const cwd = useActiveCwd() ?? undefined
  // 当前会话 id(预览记忆分桶 key;未知时 previewState 退根目录桶)
  const sessionId = useActiveSessionId()
  const sessionIdRef = useRef<string | null>(sessionId)
  sessionIdRef.current = sessionId
  // 浏览滚动容器(文件树 / 预览正文):恢复时定位、离开时由 scroll 事件回写桶。
  // previewContainerRef 是外层 preview-tab(overflow:hidden,不可滚),只作查找根;
  // 真正可滚的是内层 md/pre,findPreviewScrollHost 在其后代里定位。
  const treeRef = useRef<HTMLDivElement | null>(null)
  const previewContainerRef = useRef<HTMLDivElement | null>(null)
  const previewScrollHostRef = useRef<HTMLElement | null>(null)
  const findPreviewScrollHost = useCallback((): HTMLElement | null => {
    if (previewScrollHostRef.current && document.contains(previewScrollHostRef.current)) return previewScrollHostRef.current
    const rootEl = previewContainerRef.current
    if (!rootEl) return null
    const found = rootEl.querySelector<HTMLElement>(`.${C('dshwe-md')}, .${C('dshwe-preview-pre')}`)
    if (found) previewScrollHostRef.current = found
    return found
  }, [])

  const effRoot = useEffectiveRoot()
  const [root, setRoot] = useState<string | null>(() => effRoot)
  const [dirs, setDirs] = useState<Record<string, { loading: boolean; error: string | null; entries: WsEntry[]; truncated: boolean }>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [filter, setFilter] = useState('')
  const [preview, setPreview] = useState<{ entry: WsEntry; loading: boolean; data: PeekResult | null; error: string | null; page: number; mode: 'preview' | 'edit'; editContent: string; dirty: boolean; saving: boolean; saveError: string | null } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selAnchor, setSelAnchor] = useState<string | null>(null)
  const [tab, setTab] = useState<'files' | 'preview' | 'settings'>(() => getSavedTab(getActiveSessionId(), getEffectiveRoot()) ?? 'files')
  // MD/HTML 渲染视图切换(切文件时重置为渲染视图;重开弹窗时恢复记忆)
  const [mdView, setMdView] = useState<'rendered' | 'source'>(() => getSavedMdView())
  const [htmlView, setHtmlView] = useState<'rendered' | 'source'>(() => getSavedHtmlView())
  // 预览字体缩放(档位记忆在本文件模块级,切文件/重开不丢;纯展示,不动 host)
  const [fontStep, setFontStep] = useState(0)
  const fontScale = [0.85, 1, 1.18, 1.36, 1.56][Math.min(Math.max(fontStep + 1, 0), 4)] ?? 1
  const fontDec = (): void => setFontStep((s) => Math.max(-1, s - 1))
  const fontInc = (): void => setFontStep((s) => Math.min(3, s + 1))
  const [c, setC] = useState(getCfg())
  useEffect(() => subscribeCfg(setC), [])

  // 跟随开关:默认跟随当前会话 cwd;显式打开外部根目录(接管转交)后置 false,
  // 避免 cwd 同步 effect 把刚切到的外部根拉回会话工作区;切换会话时重置为跟随。
  const followSessionRootRef = useRef(true)
  const lastSessionIdRef = useRef<string | null>(sessionId)
  const lastEffectSessionIdRef = useRef<string | null>(sessionId)
  // 会话切换时重置跟随:放 effect 里做(渲染期副作用会被并发渲染丢弃而失效)
  useEffect(() => {
    if (lastSessionIdRef.current !== sessionId) {
      lastSessionIdRef.current = sessionId
      followSessionRootRef.current = true
    }
  }, [sessionId])
  // root 默认跟随会话 cwd(下拉框已删:单工作区是唯一现实场景,多工作区边际收益不抵维护成本);
  // 跟随关闭时(已显式打开外部根)不改根。
  useEffect(() => {
    if (!followSessionRootRef.current) return
    const cand = cwd ?? effRoot
    if (cand !== root) setRoot(cand)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwd, effRoot])

  const loadDir = useCallback(async (r: string, rel: string) => {
    setDirs((d) => ({ ...d, [rel]: { loading: true, error: null, entries: d[rel]?.entries ?? [], truncated: false } }))
    try {
      const res = await api<ListResult>('list', { path: r, rel })
      if (!res.ok) throw new Error(res.error ?? 'unknown')
      setDirs((d) => ({ ...d, [rel]: { loading: false, error: null, entries: res.entries ?? [], truncated: res.truncated === true } }))
    } catch (err) {
      setDirs((d) => ({ ...d, [rel]: { loading: false, error: String((err as Error)?.message ?? err), entries: [], truncated: false } }))
    }
  }, [])

  // 离开当前会话/根目录前,把可见状态存回旧会话桶(切走再切回原样恢复);
  // 状态全程只写 previewState,Panel 内不另存镜像——恢复以桶为准。
  const expandedRef = useRef(expanded)
  expandedRef.current = expanded
  const filterRef = useRef(filter)
  filterRef.current = filter
  const treeScrollRef = useRef(0)
  const previewScrollRef = useRef(0)
  const persistSessionState = useCallback((sid: string | null, r: string | null, previewOverride?: typeof preview | null): void => {
    savePreviewTab(sid, r, tabRef.current)
    const e = (previewOverride ?? previewRef.current)?.entry
    // 预览按自身根保存:从 entry 绝对路径与 rel 反推,不要用其它记忆的根
    const pRoot = e ? rootFromEntryPath(e.path, e.rel, r) : r
    if (e && pRoot !== null) savePreviewRef(sid, pRoot, e.rel, e.name, e.size)
    saveBrowse(sid, r, {
      expanded: Object.keys(expandedRef.current).filter((k) => expandedRef.current[k]),
      treeScrollTop: treeScrollRef.current,
      previewScrollTop: previewScrollRef.current,
      filter: filterRef.current,
    })
  }, [])
  const tabRef = useRef(tab)
  // tabRef 只在 effect 里同步 state,禁止渲染期 `tabRef.current = tab`:
  // 渲染期覆盖会把点击处理里刚钉的值(如点「文件」钉 files)刷回旧页签,
  // 切根恢复分支因此抢页签 → 要点两次「文件」。改为提交后同步。
  useEffect(() => { tabRef.current = tab }, [tab])
  const previewRef = useRef(preview)
  previewRef.current = preview
  // 追踪当前会话的预览,用于离开会话时持久化。与 previewRef 不同:
  // 会话切换时 previewRef 会被置空(避免旧预览 bleed),但 persistPreviewRef 保留
  // 上一会话的预览供 cleanup 持久化,之后再清空。仅在同会话渲染时更新,
  // 会话切换的那次渲染不更新,从而保留待持久化的旧预览。
  const persistPreviewRef = useRef(preview)
  if (lastEffectSessionIdRef.current === sessionId && preview !== null) {
    persistPreviewRef.current = preview
  }

  useEffect(() => {
    if (root === null) return
    // 会话切换检测:切会话时丢弃上一会话残留在内存里的预览,回到新会话自己的
    // 记忆(或清空),避免旧预览在新会话里继续显示。
    const sessionChanged = lastEffectSessionIdRef.current !== sessionId
    lastEffectSessionIdRef.current = sessionId
    if (sessionChanged) previewRef.current = null
    setDirs({}); setSelected(new Set()); setSelAnchor(null)
    // 恢复浏览位置(0.13.14):展开目录从桶还原并逐个加载,搜索词还原;
    // 滚动在目录树渲染后(rAF)按桶值定位,加载未完时位置可能差几像素,可接受。
    const browse = getSavedBrowse(sessionId, root)
    const restoredExpanded: Record<string, boolean> = {}
    for (const rel of browse.expanded) restoredExpanded[rel] = true
    setExpanded(restoredExpanded)
    setFilter(browse.filter)
    void loadDir(root, '')
    for (const rel of browse.expanded) { if (rel !== '') void loadDir(root, rel) }
    treeScrollRef.current = browse.treeScrollTop
    previewScrollRef.current = browse.previewScrollTop
    // 文件树滚动当帧定位;预览正文滚动在 loadPreviewPage 成功后对内层容器定位
    // (外层 preview-tab 是 overflow:hidden,SPA 式写入无效——0.13.15 修正)
    const raf = requestAnimationFrame(() => {
      if (treeRef.current) treeRef.current.scrollTop = browse.treeScrollTop
    })
    // 同会话同 root 才恢复上次预览(重开弹窗/切回该会话即回到上次文件);
    // 没命中的会话(无记忆或文件已不存在/读失败在 loadPreviewPage 里回落)默认文件夹页,
    // 不把上一个会话的 preview 页签带过去显空预览(0.13.13)。
    // 若期间有接管转交请求待消费,以它为准,不恢复旧预览覆盖它。
    const pending = getLatestPreviewOpenRequest()
    // 用户刚钉了 files 时旧转交请求不抢页签(同恢复分支纪律)
    if (pending !== null && getSavedTab(sessionId, root) !== 'files' && sameRootPath(pending.root, root) && pending.seq > handledOpenSeqRef.current) {
      handledOpenSeqRef.current = pending.seq
      void loadPreviewPage(
        { name: pending.name, type: 'file', path: `${root.replace(/\/+$/, '')}/${pending.rel}`, rel: pending.rel, size: null },
        0,
      )
      tabRef.current = 'preview'
      setTab('preview')
      savePreviewTab(sessionId, root, 'preview')
    } else {
      const saved = getSavedPreview(sessionId, root)
      // 用户刚点的「文件」已把页签钉为 files(tabRef)时不自动抢回 preview——
      // 否则切根后的恢复分支 setTab('preview') 会弹回页签,表现为要点两次「文件」。
      if (shouldRestorePreview(saved, root) && getSavedTab(sessionId, root) !== 'files') {
        setMdView(getSavedMdView())
        setHtmlView(getSavedHtmlView())
        setTab('preview')
      // 恢复读失败(文件已删/不可读):清掉这条坏记忆并回文件夹页,不停在报错预览
        void loadPreviewPage(
          { name: saved.name, type: 'file', path: `${saved.root.replace(/\/+$/, '')}/${saved.rel}`, rel: saved.rel, size: saved.size },
          0,
        ).then(() => {
          const cur = previewRef.current
          if (cur !== null && cur.error !== null && cur.entry.rel === saved.rel) {
            clearSavedPreview(sessionId, root)
            savePreviewTab(sessionId, root, 'files')
            setPreview(null)
            setTab('files')
          }
        })
      } else if (previewRef.current !== null) {
        // 当前预览不在当前根下(工作区外文件,或切会话时上一个会话的预览)时保留它:
        // 回「文件」切根回工作区不应清掉正在看的外部预览,点「预览」页签即回到它。
        // 切会话时保留的是上个会话刚看的预览在内存里,持久化仍按 prevSid 分桶,
        // 回到那个会话时 saved 恢复即可;此处只定页签为文件页,内容不动。
        setTab('files')
      } else {
        setPreview(null)
        setTab(getSavedTab(sessionId, root) === 'preview' ? 'files' : (getSavedTab(sessionId, root) ?? 'files'))
      }
    }
    // 同步工作区根目录给 @ 触发源
    setActiveRoot(root)
    const prevSid = sessionId
    const prevRoot = root
    return () => {
      cancelAnimationFrame(raf)
      persistSessionState(prevSid, prevRoot, persistPreviewRef.current)
      persistPreviewRef.current = null
      setActiveRoot(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, sessionId, loadDir])

  // 噪声目录开关变化时,重新加载已展开的目录 + 清除 @ 触发源的文件缓存
  useEffect(() => {
    if (root === null) return
    void loadDir(root, '')
    Object.keys(expanded).forEach((rel) => { if (rel !== '') void loadDir(root, rel) })
    invalidateFileCache()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.hideNoise])

  const toggle = (rel: string): void => {
    const willExpand = !expanded[rel]
    setExpanded((e) => { const n = { ...e }; if (willExpand) n[rel] = true; else delete n[rel]; return n })
    if (willExpand && root) void loadDir(root, rel)
  }
  const refresh = (): void => {
    if (root === null) return
    void loadDir(root, '')
    Object.keys(expanded).forEach((rel) => { if (rel !== '') void loadDir(root, rel) })
  }
  const refPath = (entry: WsEntry): string => (c.refStyle === 'relative' && root === cwd) ? displayPath(entry.rel) : displayPath(entry.path)
  /** 生成 @引用 文本:目录带 / 后缀,文件带扩展名 */
  const refAt = (entry: WsEntry): string => entry.type === 'directory' ? `@${refPath(entry)}/` : `@${refPath(entry)}`
  const insertMarker = (entry: WsEntry): void => { getBridge()?.insert(refAt(entry)) }

  // 整文件预览:≤512KB 一次加载全文、面板内滚动查看,不再按行分页;
  // 超大文件(>512KB)才走分页(保内存、保渲染流畅),此时保留上一页/下一页
  // (512KB 约装 25 万字,已覆盖绝大多数文档;上限与 host WHOLE_MAX_BYTES 一致,
  //  更大时 whole 自动回落分页,MD 渲染门限 hasMore!==true 照旧生效)
  const loadPreviewPage = useCallback(async (entry: WsEntry, page: number, keepMode = false): Promise<void> => {
    setPreview((prev) => ({
      entry, loading: true, data: null, error: null, page,
      mode: keepMode && prev?.entry.rel === entry.rel ? prev.mode : 'preview',
      editContent: keepMode && prev?.entry.rel === entry.rel ? prev.editContent : '',
      dirty: keepMode && prev?.entry.rel === entry.rel ? prev.dirty : false,
      saving: false, saveError: null,
    }))
    try {
      const tooLarge = (entry.size ?? 0) > WHOLE_MAX
      const pRoot = rootFromEntryPath(entry.path, entry.rel, root) ?? ''
      const res = tooLarge
        ? await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, offset: page * 200, limit: 200 })
        : await api<PeekResult>('peek', { root: pRoot, rel: entry.rel, whole: true })
      if (!res.ok) throw new Error(res.error ?? 'unknown')
      setPreview((prev) => ({
        entry, loading: false, data: res, error: null, page,
        mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
        editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
        dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
        saving: false, saveError: null,
      }))
      // 恢复预览滚动:内容就绪下一帧滚到桶里存的位置。真正可滚的是内层
      // md/pre 容器(.dshwe-md/.dshwe-preview-pre, overflow:auto),外层
      // preview-tab 是 overflow:hidden 写 scrollTop 无效(0.13.14 的 bug)。
      const wantScroll = previewScrollRef.current
      if (wantScroll > 0) {
        requestAnimationFrame(() => {
          if (previewScrollRef.current !== wantScroll) return
          const inner = findPreviewScrollHost()
          if (inner) inner.scrollTop = wantScroll
          previewScrollRef.current = 0
        })
      }
    } catch (err) {
      setPreview((prev) => ({
        entry, loading: false, data: null, error: String((err as Error)?.message ?? err), page,
        mode: prev?.entry.rel === entry.rel ? prev.mode : 'preview',
        editContent: prev?.entry.rel === entry.rel ? prev.editContent : '',
        dirty: prev?.entry.rel === entry.rel ? prev.dirty : false,
        saving: false, saveError: null,
      }))
    }
  }, [root])
  // 预览自身的根目录:从当前预览 entry 的绝对路径与 rel 反推(同一文件必然对齐);
  // 工作区外文件预览时文件树根已切回工作区,peek/write 必须用预览自身根。
  const previewRoot = preview ? rootFromEntryPath(preview.entry.path, preview.entry.rel, root) : null
  const openPreview = (entry: WsEntry): void => {
    setMdView('rendered')
    saveMdView('rendered')
    setHtmlView('rendered')
    saveHtmlView('rendered')
    const pRoot = rootFromEntryPath(entry.path, entry.rel, root)
    if (pRoot !== null) savePreviewRef(sessionId, pRoot, entry.rel, entry.name, entry.size)
    setTab('preview')
    savePreviewTab(sessionId, root, 'preview')
    // 手动打开新文件:清掉待恢复的预览滚动,新文件从顶部开始(恢复路径不经此处)
    previewScrollRef.current = 0
    void loadPreviewPage(entry, 0)
  }
  // 接管转交落点:右栏正文选中文件后发 PreviewOpenRequest,这里转成弹窗预览页打开。
  // Panel 挂载晚于请求时靠 latest 留存补执行;root 不一致时只切根不标已处理,
  // 等 root effect 的 pending 分支真正打开时再标——提前标 handled 会让切根后
  // 的 pending 分支因 seq 已处理跳过(只切目录没内容)。
  // 消费入口先切页签(并同步 tabRef),避免根切换恢复分支把页签写回「文件」。
  const handledOpenSeqRef = useRef(0)
  const consumeOpenRequest = useCallback((req: { root: string; rel: string; name: string; seq: number }): void => {
    if (req.seq <= handledOpenSeqRef.current) return
    // 显式打开请求:停留在该根,不再被会话 cwd 同步拉回
    followSessionRootRef.current = false
    tabRef.current = 'preview'
    setTab('preview')
    savePreviewTab(sessionId, root, 'preview')
    if (root === null || !sameRootPath(req.root, root)) {
      if (root === null || !sameRootPath(req.root, root)) setRoot(req.root)
      return
    }
    handledOpenSeqRef.current = req.seq
    openPreview({ name: req.name, type: 'file', path: `${root.replace(/\/+$/, '')}/${req.rel}`, rel: req.rel, size: null })
  }, [root, loadPreviewPage])
  useEffect(() => {
    const off = subscribePreviewOpen(consumeOpenRequest)
    const latest = getLatestPreviewOpenRequest()
    if (latest !== null) consumeOpenRequest(latest)
    return off
  }, [consumeOpenRequest])
  const previewPrev = (): void => { if (preview && preview.page > 0 && !preview.loading) void loadPreviewPage(preview.entry, preview.page - 1) }
  const previewNext = (): void => { if (preview && preview.data?.hasMore && !preview.loading) void loadPreviewPage(preview.entry, preview.page + 1) }
  // 「插入内容」:小文件(≤32KB)整文件取回
  const insertContent = async (): Promise<void> => {
    if (!preview || preview.loading || preview.error || !preview.data || root === null) return
    const d = preview.data
    if (d.binary || (d.size ?? 0) > 32768) return
    const pRoot = previewRoot ?? root
    const res = await api<PeekResult>('peek', { root: pRoot, rel: preview.entry.rel, whole: true })
    if (!res.ok || res.content == null) return
    const b = getBridge()
    if (b) b.insert(res.content)
  }

  // ---------- 编辑模式 ----------
  const enterEditMode = async (): Promise<void> => {
    if (!preview || preview.loading || preview.error || !preview.data || root === null) return
    // 加载完整文件内容用于编辑
    const d = preview.data
    let fullContent = d.content ?? ''
    if (d.binary || (d.size ?? 0) > WHOLE_MAX) return // 超大文件不编辑
    if (d.hasMore) {
      // 超大文件分页内容不完整,加载全文
      const pRoot2 = previewRoot ?? root
      const res = await api<PeekResult>('peek', { root: pRoot2, rel: preview.entry.rel, whole: true })
      if (!res.ok || res.content == null) return
      fullContent = res.content
    }
    setPreview((prev) => prev ? { ...prev, mode: 'edit', editContent: fullContent, dirty: false, saveError: null } : prev)
  }
  const updateEditContent = (content: string): void => {
    setPreview((prev) => prev ? { ...prev, editContent: content, dirty: true } : prev)
  }
  const saveFile = async (): Promise<void> => {
    if (!preview || !root || preview.mode !== 'edit') return
    setPreview((prev) => prev ? { ...prev, saving: true, saveError: null } : prev)
    try {
      const pRoot3 = previewRoot ?? root
      const res = await api<{ ok: boolean; error?: string; size?: number }>('write', {
        root: pRoot3, rel: preview.entry.rel, content: preview.editContent, expectedSize: preview.entry.size,
      })
      if (!res.ok) {
        if (res.error === 'file-changed') {
          setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + '文件已被外部修改' } : prev)
        } else {
          setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + (res.error ?? 'unknown') } : prev)
        }
        return
      }
      // 保存成功:更新 entry.size,用已保存内容刷新预览 data,切回预览模式
      setPreview((prev) => prev ? {
        ...prev, saving: false, saveError: null, dirty: false, mode: 'preview',
        entry: { ...prev.entry, size: res.size ?? prev.entry.size },
        data: prev.data ? {
          ...prev.data,
          content: prev.editContent,
          lineCount: prev.editContent.length === 0 ? 0 : prev.editContent.split('\n').length,
        } : prev.data,
      } : prev)
      // 刷新文件树(反映可能的大小变化)
      if (root) void loadDir(root, '')
    } catch (err) {
      setPreview((prev) => prev ? { ...prev, saving: false, saveError: tr('edit.save.fail') + String((err as Error)?.message ?? err) } : prev)
    }
  }
  const discardEdit = (): void => {
    if (preview?.dirty && !window.confirm(tr('edit.confirm.discard'))) return
    setPreview((prev) => prev ? { ...prev, mode: 'preview', editContent: '', dirty: false, saveError: null } : prev)
  }
  const cancelEdit = (): void => {
    setPreview((prev) => prev ? { ...prev, mode: 'preview', editContent: '', dirty: false, saveError: null } : prev)
  }

  // 拖拽:文件 → 引用标记;目录 → 目录树文本(落点处异步生成)
  const onDragStart = (ev: React.DragEvent, entry: WsEntry): void => {
    ev.dataTransfer.setData('text/plain', entry.type === 'directory' ? entry.name : refAt(entry))
    ev.dataTransfer.setData(MARKER, JSON.stringify({ root, rel: entry.rel, name: entry.name, type: entry.type }))
    ev.dataTransfer.effectAllowed = 'copy'
    props.onDraggingChange(entry.type === 'directory' ? 'dir' : 'file')
  }

  const addWorkspace = async (): Promise<void> => {
    if (!workspacesSvc) return
    try {
      const p = await workspacesSvc.pickDirectory()
      if (!p) return
      await workspacesSvc.create({ path: p })
      // root 跟随会话 cwd:新建后等用户切会话,面板自动跟过去,不再手动 setRoot
    } catch (err) {
      console.warn('addWorkspace failed', String((err as Error)?.message ?? err))
    }
  }

  const q = filter.trim().toLowerCase()
  // 搜索时使用 fetchAllFiles 获取所有文件（包括未展开的目录）
  const [searchFiles, setSearchFiles] = useState<FlatFile[]>([])
  const [searchLoading, setSearchLoading] = useState(false)

  // 当搜索框有内容时，异步加载所有文件用于搜索
  useEffect(() => {
    if (q === '' || !root) {
      setSearchFiles([])
      return
    }
    let cancelled = false
    setSearchLoading(true)
    fetchAllFiles(root).then((files) => {
      if (!cancelled) {
        setSearchFiles(files)
        setSearchLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [q, root])

  const collectMatches = (rel: string, out: WsEntry[]): void => {
    const data = dirs[rel]
    if (!data) return
    for (const entry of visibleEntries(data.entries, c.hideNoise)) {
      if (entry.name.toLowerCase().includes(q)) out.push(entry)
      if (entry.type === 'directory') collectMatches(entry.rel, out)
    }
  }

  // 搜索所有文件（包括未展开的目录）;面板内搜索是展示,跟随隐藏开关(@ 菜单走 searchFiles 全量,不受影响)
  const collectAllMatches = (out: WsEntry[]): void => {
    for (const f of visibleEntries(searchFiles, c.hideNoise)) {
      if (f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q)) {
        out.push({
          name: f.name,
          type: f.type as 'directory' | 'file',
          path: f.path,
          rel: f.rel,
          size: null,
        })
      }
    }
  }

  // 当前可见条目(平铺):搜索模式取匹配,否则按展开树顺序
  const flatVisible = (): WsEntry[] => {
    if (q !== '') {
      const hits: WsEntry[] = []
      collectAllMatches(hits)
      return hits
    }
    const out: WsEntry[] = []
    const walk = (rel: string): void => {
      const data = dirs[rel]
      if (!data) return
      for (const entry of visibleEntries(data.entries, c.hideNoise)) {
        out.push(entry)
        if (entry.type === 'directory' && expanded[entry.rel]) walk(entry.rel)
      }
    }
    walk('')
    return out
  }
  // 行点击:Shift 扩展选择区间,⌘/Ctrl 切换选择;普通点击:目录展开 / 文件打开预览(分享走左侧 @ 按钮)
  const onRowClick = (ev: React.MouseEvent, entry: WsEntry): void => {
    const isDir = entry.type === 'directory'
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
      ev.preventDefault()
      if (ev.shiftKey && selAnchor !== null) {
        const list = flatVisible()
        const a = list.findIndex((e) => e.rel === selAnchor)
        const b = list.findIndex((e) => e.rel === entry.rel)
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a]
          const range = list.slice(lo, hi + 1).map((e) => e.rel)
          setSelected((prev) => new Set([...prev, ...range]))
        }
      } else {
        setSelected((prev) => {
          const n = new Set(prev)
          if (n.has(entry.rel)) n.delete(entry.rel); else n.add(entry.rel)
          return n
        })
      }
      setSelAnchor(entry.rel)
    } else if (isDir) {
      toggle(entry.rel)
    } else {
      openPreview(entry)
    }
  }
  // 批量插入所选:文件 → 引用;目录 → 目录树文本
  const insertSelected = async (): Promise<void> => {
    const b = getBridge()
    if (!b) return
    const rels = new Set(selected)
    const list = flatVisible().filter((e) => rels.has(e.rel))
    // 统一:文件和目录都插入 @引用(与面板点击、@菜单一致)
    const parts: string[] = []
    for (const e of list) {
      parts.push(refAt(e))
    }
    if (parts.length > 0) b.insert(parts.join('\n'))
    setSelected(new Set())
    setSelAnchor(null)
  }

  const rowFor = (entry: WsEntry, depth: number, isExp: boolean): React.ReactNode => {
    const isDir = entry.type === 'directory'
    const isSel = selected.has(entry.rel)
    const isPreviewActive = preview?.entry.rel === entry.rel
    return (
      <div key={entry.rel} role="button" tabIndex={0}
        className={C('dshwe-row') + (isDir ? ` ${C('dshwe-row-dir')}` : ` ${C('dshwe-row-file')}`) + (isSel ? ` ${C('dshwe-row-sel')}` : '') + (isPreviewActive ? ` ${C('dshwe-row-active')}` : '')}
        style={{ paddingLeft: 10 + depth * 16 }}
        title={isDir ? undefined : tr('row.tip')}
        draggable
        onDragStart={(ev) => onDragStart(ev, entry)}
        onClick={(ev) => onRowClick(ev, entry)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (isDir) toggle(entry.rel); else openPreview(entry) }
          else if (ev.key === '@' || ev.key === 'i') { ev.preventDefault(); insertMarker(entry) }
        }}>
        <span className={C('dshwe-chev-slot')}>{isDir ? <ChevronSvg open={isExp} /> : null}</span>
        <button type="button" className={C('dshwe-share-btn') + (isPreviewActive ? ` ${C('dshwe-share-btn-on')}` : '')}
            title={tr('share.tip')} aria-label={tr('share.tip')}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
            onClick={(e) => { e.stopPropagation(); insertMarker(entry) }}>
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M17 7 7 17" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              <path d="M17 17H7V7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        {iconFor(entry, isExp)}
        <span className={C('dshwe-name')}>{entry.name}</span>
        {!isDir && c.showSize && entry.size != null ? <span className={C('dshwe-size')}>{fmtSize(entry.size)}</span> : null}
        {!isDir && isPreviewActive ? <span className={C('dshwe-row-preview-dot')} /> : null}
      </div>
    )
  }

  const renderTree = (rel: string, depth: number): React.ReactNode[] => {
    const data = dirs[rel]
    if (!data) return []
    const rows: React.ReactNode[] = []
    for (const entry of visibleEntries(data.entries, c.hideNoise)) {
      const isDir = entry.type === 'directory'
      const isExp = isDir && !!expanded[entry.rel]
      rows.push(rowFor(entry, depth, isExp))
      if (isExp) rows.push(...renderTree(entry.rel, depth + 1))
    }
    const noteKey = (tag: string): string => `${rel}::${tag}`
    if (data.truncated) rows.push(<div key={noteKey('trunc')} className={C('dshwe-note')}>{tr('truncated', { n: data.entries.length })}</div>)
    if (data.loading) rows.push(<div key={noteKey('load')} className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('loading')}</div>)
    if (data.error) rows.push(<div key={noteKey('err')} className={C('dshwe-note dshwe-note-err')}>{tr('load.fail')}{data.error}</div>)
    return rows
  }

  let body: React.ReactNode
  if (q !== '') {
    const hits: WsEntry[] = []
    collectAllMatches(hits)
    body = (
      <>
        <div className={C('dshwe-note')}>{tr('hit', { n: hits.length })}</div>
        {hits.length ? hits.map((h) => rowFor(h, 0, false)) : <div className={C('dshwe-empty')}>{tr('hit.none', { q: filter })}</div>}
      </>
    )
  } else if (root === null) {
    body = (
      <div className={C('dshwe-empty')}>
        <div className={C('dshwe-empty-ico')}>
          <svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d={FOLDER_D} fill="currentColor" /></svg>
        </div>
        <div>{tr('empty.title')}</div>
        <button type="button" className={C('dshwe-addbtn')} onClick={() => void addWorkspace()}>{tr('empty.add')}</button>
      </div>
    )
  } else {
    body = <>{renderTree('', 0)}</>
  }

  // 小窗头部是全路径的唯一常驻显示处:按当前页签显示——预览页显示文件全路径,
  // 文件/设置页显示当前文件树根(外部预览切回「文件」时头部回到工作区根,不粘预览根);
  // 窗内各处(预览头、文件树行)不再常驻路径,避免同一路径两处出现造成混淆。
  // 与预览自身根一致,避免回「文件」切根后头部路径跳变到工作区根
  const previewRootRender = previewRoot ?? root
  const headPath = displayPath(tab === 'preview' && preview ? preview.entry.path : (root ?? ''))

  let pv: React.ReactNode = null
  if (preview) {
    const d = preview.data
    const isEdit = preview.mode === 'edit'
    const canInline = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === undefined && (d.size ?? 0) <= 32768
    const canEdit = !preview.loading && !preview.error && !!d && !d.binary && mediaTypeOf(preview.entry.name) === undefined && (d.size ?? 0) <= WHOLE_MAX
    const metaBits: string[] = []
    if (preview.entry.size != null) metaBits.push(fmtSize(preview.entry.size))
    if (d?.lineCount != null && d.lineCount > 0) metaBits.push(tr('preview.lines', { n: d.lineCount }))
    if (!isEdit && (preview.page > 0 || d?.hasMore === true)) metaBits.push(tr('preview.page', { n: preview.page + 1 }))
    if (isEdit && preview.dirty) metaBits.push(tr('edit.dirty'))

    let contentArea: React.ReactNode
    const isMd = isMarkdownFile(preview.entry.name)
    const isHtml = isHtmlFile(preview.entry.name)
    // MD/HTML 渲染视图只在整读成功、无分页时启用(分页内容不完整,渲染会断裂)
    const mdRendered = isMd && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0
    const htmlRendered = isHtml && !isEdit && !preview.loading && preview.error === null && !!d && !d.binary && d.hasMore !== true && preview.page === 0
    if (preview.loading) {
      contentArea = <div className={C('dshwe-note')}><span className={C('dshwe-spin')} />{tr('read')}</div>
    } else if (preview.error) {
      contentArea = <div className={C('dshwe-note dshwe-note-err')}>{tr('read.fail')}{preview.error}</div>
    } else if (mediaTypeOf(preview.entry.name) !== undefined) {
      contentArea = <MediaPreview root={previewRootRender ?? ''} rel={preview.entry.rel} name={preview.entry.name} />
    } else if (d?.binary) {
      contentArea = <div className={C('dshwe-note')}>{tr('binary')}</div>
    } else if (isEdit) {
      contentArea = (
        <textarea className={C('dshwe-editor')} value={preview.editContent}
          onChange={(e) => updateEditContent(e.target.value)}
          spellCheck={false} />
      )
    } else if (mdRendered && mdView === 'rendered') {
      // 放大内嵌图前把恢复记忆钉在当前 md 上:zoom 层关闭路径异常时重开也回到 md,
      // 而不是被中途打开过的图片文件顶掉(放大本身不改 preview 状态,这是双保险)。
      if (previewRootRender !== null) savePreviewRef(sessionId, previewRootRender, preview.entry.rel, preview.entry.name, preview.entry.size)
      contentArea = <div className={C('dshwe-md')} style={{ fontSize: `${fontScale}em` }} onScroll={(e) => { previewScrollRef.current = e.currentTarget.scrollTop }}>{renderMdBlocks(parseMarkdown(d?.content ?? ''), preview.entry.rel, { root: previewRootRender ?? '', mdRel: preview.entry.rel })}</div>
    } else if (htmlRendered && htmlView === 'rendered') {
      // 简单 HTML 渲染:sandbox 空(禁脚本/同源/表单/顶层跳转)只做静态展示,无清洗器依赖
      contentArea = <iframe className={C('dshwe-html')} sandbox="" srcDoc={d?.content ?? ''} title={preview.entry.name} referrerPolicy="no-referrer" />
    } else {
      contentArea = <pre className={C('dshwe-preview-pre')} style={{ fontSize: `${fontScale}em` }} onScroll={(e) => { previewScrollRef.current = e.currentTarget.scrollTop }}>{d?.content ?? ''}</pre>
    }

    pv = (
      <div ref={previewContainerRef} className={C('dshwe-preview-tab')}>
        <div className={C('dshwe-preview-head')}>
          <div className={C('dshwe-preview-name')} title={preview.entry.name}>{preview.entry.name}</div>
          {(() => {
            // 工作区外提醒:预览根不在会话工作区内时,在预览头加小标签(温和提示,不阻断阅读)
            const pRoot = previewRoot
            const ws = cwd ?? effRoot
            return pRoot !== null && ws !== null && !sameRootPath(pRoot, ws)
              ? <span className={C('dshwe-outside-tag')} title={displayPath(pRoot)}>{tr('preview.outside')}</span>
              : null
          })()}
          <div className={C('dshwe-preview-meta')}>{metaBits.join(' · ')}</div>
          {isEdit ? (
            <>
              {preview.saving ? <span className={C('dshwe-edit-saving')}>{tr('edit.saving')}</span> : null}
              {preview.saveError ? <span className={C('dshwe-edit-saveerr')}>{preview.saveError}</span> : null}
              <button type="button" className={C('dshwe-prevbtn')} onClick={() => void saveFile()} disabled={preview.saving || !preview.dirty}>{tr('edit.save')}</button>
              <button type="button" className={C('dshwe-prevbtn')} onClick={discardEdit}>{tr('edit.discard')}</button>
              <button type="button" className={C('dshwe-prevbtn')} style={{ width: 28, padding: 0 }} onClick={cancelEdit} title={tr('edit.cancel')} aria-label={tr('edit.cancel')}>
                <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
              </button>
            </>
          ) : (
            <>
              {(preview.page > 0 || d?.hasMore === true) && !preview.loading ? (
                <>
                  <button type="button" className={C('dshwe-pager-btn')} disabled={preview.page === 0 || preview.loading} onClick={previewPrev} title={tr('preview.prev')} aria-label={tr('preview.prev')}>‹</button>
                  <button type="button" className={C('dshwe-pager-btn')} disabled={d?.hasMore !== true || preview.loading} onClick={previewNext} title={tr('preview.next')} aria-label={tr('preview.next')}>›</button>
                </>
              ) : null}
              <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep <= -1 || preview.loading || (htmlRendered && htmlView === 'rendered')} onClick={fontDec} title={tr('font.dec')} aria-label={tr('font.dec')}>A-</button>
              <button type="button" className={C('dshwe-pager-btn')} disabled={fontStep >= 3 || preview.loading || (htmlRendered && htmlView === 'rendered')} onClick={fontInc} title={tr('font.inc')} aria-label={tr('font.inc')}>A+</button>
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
              {canEdit ? <button type="button" className={C('dshwe-prevbtn')} onClick={() => void enterEditMode()}>{tr('edit')}</button> : null}
              <button type="button" className={C('dshwe-icobtn')} onClick={() => {
                setPreview(null); clearSavedPreview(sessionId, root)
                // 关闭外部预览同样回到工作区文件页(与「文件」tab 同逻辑)
                // 先钉页签再切根,避免恢复分支抢回 preview(连点两次的同因)
                tabRef.current = 'files'
                followSessionRootRef.current = true
                const wsRoot = cwd ?? effRoot
                if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot)
                setTab('files'); savePreviewTab(sessionId, wsRoot ?? root, 'files')
              }} title={tr('close.preview')} aria-label={tr('close.preview')}>
                <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
              </button>
            </>
          )}
        </div>
        {contentArea}
        {!isEdit ? (
          <div className={C('dshwe-preview-actions')}>
            <button type="button" className={C('dshwe-prevbtn')} onClick={() => insertMarker(preview.entry)}>{tr('btn.ref')}</button>
            <button type="button" className={C('dshwe-prevbtn')} disabled={!canInline}
              title={canInline ? tr('btn.content.tip') : tr('btn.content.no')} onClick={() => void insertContent()}>{tr('btn.content')}</button>
          </div>
        ) : null}
      </div>
    )
  }

  const filesBody = (
    <>
      <div className={C('dshwe-filterrow')} style={{ paddingTop: 12 }}>
        <input className={C('dshwe-filter')} type="text" value={filter} placeholder={tr('search.ph')} onChange={(e) => setFilter(e.target.value)} />
        {filter !== '' ? (
          <button type="button" className={C('dshwe-filter-clear')} onClick={() => setFilter('')} title={tr('close')} aria-label={tr('close')}>
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
          </button>
        ) : null}
      </div>
      <div className={C('dshwe-hintline')}>{tr('hint')}</div>
      <div ref={treeRef} className={C('dshwe-tree')} onScroll={(e) => { treeScrollRef.current = e.currentTarget.scrollTop }}>{body}</div>
      {selected.size > 0 ? (
        <div className={C('dshwe-selbar')}>
          <span className={C('dshwe-selbar-count')}>{tr('sel.count', { n: selected.size })}</span>
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => void insertSelected()}>{tr('sel.insert')}</button>
          <button type="button" className={C('dshwe-prevbtn')} onClick={() => { setSelected(new Set()); setSelAnchor(null) }}>{tr('sel.clear')}</button>
        </div>
      ) : null}
    </>
  )

  return (
    <div className={C('dshwe-panel')}>
      <div className={C('dshwe-head')}>
        <span className={C('dshwe-head-ico')}>
          <svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d={FOLDER_D} fill="currentColor" /></svg>
        </span>
        <div className={C('dshwe-title')} title={headPath || tr('panel.title')}>{headPath !== '' ? headPath : tr('panel.title')}</div>
        <button type="button" className={C('dshwe-icobtn')} onClick={refresh} title={tr('refresh')} aria-label={tr('refresh')}>
          <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.61-3.89M13.5 1.5v3h-3" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" /></svg>
        </button>
        <button type="button" className={C('dshwe-icobtn')} onClick={props.onToggleFullscreen}
          title={props.fullscreen ? tr('fullscreen.off') : tr('fullscreen.on')}
          aria-label={props.fullscreen ? tr('fullscreen.off') : tr('fullscreen.on')}>
          {props.fullscreen ? (
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        <button type="button" className={C('dshwe-closebtn')} onClick={closeDrawer} title={tr('close')} aria-label={tr('close')}>
          <svg viewBox="0 0 16 16" width={20} height={20} aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className={C('dshwe-tabs')} role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'files'}
          className={C('dshwe-tab') + (tab === 'files' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => {
            // 回到「文件」:停留在外部根只对预览有意义,切回文件应回到会话工作区
            // 先钉页签再切根:根恢复分支读到 files 就不抢回 preview(连点两次的根因)
            tabRef.current = 'files'
            savePreviewTab(sessionId, cwd ?? effRoot ?? root, 'files')
            followSessionRootRef.current = true
            const wsRoot = cwd ?? effRoot
            if (wsRoot && root !== null && !sameRootPath(wsRoot, root)) setRoot(wsRoot)
            setTab('files'); savePreviewTab(sessionId, wsRoot ?? root, 'files')
          }}>
          <TabFolderSvg /><span>{tr('tab.files')}</span><span className={C('dshwe-tab-ind')} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'preview'}
          className={C('dshwe-tab') + (tab === 'preview' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => {
            setTab('preview'); savePreviewTab(sessionId, root, 'preview')
            // 预览为空时按已保存预览恢复一次(回「文件」切根后点「预览」应回到上次文件,
            // 含工作区外文件——按其自身根恢复,而非当前文件树根)
            if (preview === null) {
              const saved = getSavedPreview(sessionId, root)
              const pRoot = saved ? saved.root : root
              if (saved && pRoot !== null) {
                void loadPreviewPage({ name: saved.name, type: 'file', path: `${pRoot.replace(/\/+$/, '')}/${saved.rel}`, rel: saved.rel, size: saved.size }, 0)
              }
            }
          }}>
          <svg viewBox="0 0 16 16" width={13} height={13} aria-hidden="true"><path d="M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" /></svg><span>{tr('tab.preview')}</span><span className={C('dshwe-tab-ind')} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settings'}
          className={C('dshwe-tab') + (tab === 'settings' ? ` ${C('dshwe-tab-on')}` : '')}
          onClick={() => { setTab('settings'); savePreviewTab(sessionId, root, 'settings') }}>
          <GearSvg /><span>{tr('tab.settings')}</span><span className={C('dshwe-tab-ind')} />
        </button>
      </div>
      {tab === 'files' ? (
        <div className={C('dshwe-body')}>
          <div className={C('dshwe-tree-col')}>{filesBody}</div>
        </div>
      ) : tab === 'preview' ? (
        <div className={C('dshwe-tabbody')}>{pv ?? <div className={C('dshwe-empty')}><div className={C('dshwe-empty-ico')}><svg viewBox="0 0 16 16" width={17} height={17} aria-hidden="true"><path d="M1.5 8s2.6-4.5 6.5-4.5S14.5 8 14.5 8 11.9 12.5 8 12.5 1.5 8 1.5 8zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" /></svg></div><div>{tr('preview.empty')}</div></div>}</div>
      ) : <div className={C('dshwe-tabbody')}><SettingsView /></div>}
    </div>
  )
}

// ---------- 弹窗根:浮动面板,位于顶部 header 与输入框之间,带展开/收起动画 ----------
// 注意:同 Panel,DSH 0.2 起 slot 传空 props,此处不再声明/透传 use* 注入。
function DrawerRoot() {
  const [on, setOn] = useState(getOpen())
  const [shown, setShown] = useState(getOpen())
  const [closing, setClosing] = useState(false)
  const [rect, setRect] = useState({ top: 48, height: 480 })
  // 手动高度:localStorage 持久化,打开弹窗时恢复;双击拖拽条清除回自动
  const [manualH, setManualH] = useState<number | null>(() => loadManualHeight())
  // 手动宽度:localStorage 持久化,优先于设置页三档;双击竖条清除回设置宽度
  const [manualW, setManualW] = useState<number | null>(() => loadManualWidth())
  const [dragKind, setDragKind] = useState<'file' | 'dir' | null>(null)
  // 全屏:弹窗覆盖整个会话区(愿望:点一下展开看大文件,再点恢复)
  const [fullscreen, setFullscreen] = useState(false)
  // 全屏矩形:只罩会话消息区,跟随会话列/composer 实时重测
  const [fullRect, setFullRect] = useState({ top: 16, left: 16, width: 640, height: 480 })
  // 切换全屏时同步算一次矩形(不等 effect),避免首帧闪错位
  const toggleFullscreen = (): void => {
    if (!fullscreen) setFullRect(measureFullscreen())
    setFullscreen((v) => !v)
  }
  const [c, setC] = useState(getCfg())
  useEffect(() => subscribeOpen(setOn), [])
  useEffect(() => subscribeCfg(setC), [])
  // 打开/收起动画:打开先挂载再置 shown,关闭保留挂载 ~200ms 让过渡播完
  useEffect(() => {
    if (on) {
      setClosing(false)
      setShown(false)
      const raf = requestAnimationFrame(() => setShown(true))
      return () => cancelAnimationFrame(raf)
    }
    setShown(false)
    setClosing(true)
    const t = setTimeout(() => setClosing(false), 200)
    return () => clearTimeout(t)
  }, [on])
  // Esc 关闭弹窗;全屏时先退全屏,再按才关
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      let handled = false
      setFullscreen((v) => { if (v) { handled = true; return false } return v })
      if (!handled) closeDrawer()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // 点击外部自动关闭:点中面板自身 / 输入框(composer) / 头部胶囊按钮都不关,
  // 点聊天区等其它位置才关(避免打字定位光标、拖拽插入时误关);全屏时不自动关。
  // 胶囊按钮用 data-dshwe-toggle 定位(CSS Module 类名经哈希,document 级 closest 认不出);
  // 关后 300ms 内忽略该按钮的 pointerdown —— 否则"点按钮关闭"这一下:
  // pointerdown 先关、随后的 click(toggle) 再开,看起来就像"刷新"。
  const closeAtRef = useRef(0)
  useEffect(() => { if (!on) closeAtRef.current = Date.now() }, [on])
  useEffect(() => {
    if (!on || fullscreen) return
    const onDown = (e: PointerEvent): void => {
      const t = e.target instanceof HTMLElement ? e.target : null
      if (!t) return
      if (t.closest('[data-dshwe-popup], [data-composer-card], [data-dshwe-toggle]')) return
      closeDrawer()
    }
    const onDownGuarded = (e: PointerEvent): void => {
      // 刚关闭(300ms 内)且点的是胶囊按钮:跳过,让 click 的 toggle 生效(保持关闭)
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('[data-dshwe-toggle]') && Date.now() - closeAtRef.current < 300) return
      onDown(e)
    }
    document.addEventListener('pointerdown', onDownGuarded, true)
    return () => document.removeEventListener('pointerdown', onDownGuarded, true)
  }, [on, fullscreen])
  // 动态测量弹窗区域:顶部固定视口顶(与全屏同锚点)、底部 = composer 顶部 + 浅盖深;
  // 窗口尺寸/布局变化时实时更新(顶部不再依赖 header,普通态不绑 header 节点)
  // 加固点(针对忽高忽矮):①弹窗打开时强制重测一次;②composer 高度变化(多行输入)
  // 走同一 ResizeObserver;③会话切换导致 composer 替换时重新绑定节点;
  // ④移动端键盘弹起 visualViewport.resize 触发更新。手动拖过高度时以手动为准。
  const rectRef = useRef(rect)
  rectRef.current = rect
  useEffect(() => {
    const update = (): void => setRect(measurePopup())
    update()
    const observed = new Set<Element>()
    const ro = new ResizeObserver(update)
    const bind = (): void => {
      for (const el of Array.from(document.querySelectorAll('[data-slot="conversation.composer.bar"], [data-slot="conversation.composer"], [data-composer-card]'))) {
        if (!observed.has(el)) { observed.add(el); ro.observe(el) }
      }
    }
    bind()
    // 会话切换/布局重挂载时节点被替换,MutationObserver 补绑新节点并重测
    const mo = new MutationObserver(() => { bind(); update() })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [])
  // 弹窗每次打开时重测(避免沿用上一次会话/键盘状态的旧高度);关闭不重置手动高度
  useEffect(() => { if (on) setRect(measurePopup()) }, [on])
  // 左下角拉手:一次拖动同时改宽高(左拉变宽/右推变窄,下拉变高/上推变矮),
  // 松开即存 localStorage;双击同时恢复自动高度 + 设置宽度(鼠标 + 触屏);
  // 全屏时拉手仍可见,第一次拖动即退出全屏(窗口状态同步恢复普通弹窗)
  const resizeRef = useRef<{ startX: number; startY: number; startW: number; startH: number; curW: number; curH: number; moved: boolean; wasFullscreen: boolean } | null>(null)
  const fullscreenRef = useRef(fullscreen)
  fullscreenRef.current = fullscreen
  const fullRectRef = useRef(fullRect)
  fullRectRef.current = fullRect
  const applyResizeDelta = (clientX: number, clientY: number): void => {
    const st = resizeRef.current
    if (!st) return
    // 全屏中拖拽 = 退出最大化(第一次真正移动时退,单纯点按不动不退)
    if (!st.moved) {
      st.moved = true
      if (st.wasFullscreen) setFullscreen(false)
    }
    const vh = viewportHeight()
    const w = clampPopupWidth(st.startW - (clientX - st.startX), window.innerWidth)
    const h = clampPopupHeight(st.startH + (clientY - st.startY), rectRef.current.top, vh)
    st.curW = w
    st.curH = h
    setManualW(w)
    setManualH(h)
    setRect((r) => ({ ...r, height: h }))
  }
  const endResize = (): void => {
    // 点按无移动:直接丢弃(尤其全屏下点一下不应把全屏尺寸存成手动尺寸)
    if (resizeRef.current?.moved) { saveManualWidth(resizeRef.current.curW); saveManualHeight(resizeRef.current.curH) }
    resizeRef.current = null
    document.removeEventListener('mousemove', onResizeMove)
    document.removeEventListener('mouseup', endResize)
    document.removeEventListener('touchmove', onResizeTouchMove)
    document.removeEventListener('touchend', endResize)
  }
  const onResizeMove = (ev: MouseEvent): void => applyResizeDelta(ev.clientX, ev.clientY)
  const onResizeTouchMove = (ev: TouchEvent): void => {
    if (ev.touches.length > 0) applyResizeDelta(ev.touches[0].clientX, ev.touches[0].clientY)
  }
  const onResizeDown = (e: React.MouseEvent): void => {
    e.preventDefault()
    // 全屏中起拖:起点取全屏矩形,退出后从当前视觉尺寸连续收缩,不跳变;
    // 普通态起点取手动/自动尺寸(与之前一致)
    const wasFullscreen = fullscreenRef.current
    const fr = fullRectRef.current
    const startW = wasFullscreen ? fr.width : manualW ?? c.width
    const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height
    resizeRef.current = { startX: e.clientX, startY: e.clientY, startW, startH, curW: startW, curH: startH, moved: false, wasFullscreen }
    document.addEventListener('mousemove', onResizeMove)
    document.addEventListener('mouseup', endResize)
  }
  const onResizeTouchStart = (e: React.TouchEvent): void => {
    if (e.touches.length === 0) return
    const wasFullscreen = fullscreenRef.current
    const fr = fullRectRef.current
    const startW = wasFullscreen ? fr.width : manualW ?? c.width
    const startH = wasFullscreen ? fr.height : manualH ?? rectRef.current.height
    resizeRef.current = { startX: e.touches[0].clientX, startY: e.touches[0].clientY, startW, startH, curW: startW, curH: startH, moved: false, wasFullscreen }
    document.addEventListener('touchmove', onResizeTouchMove, { passive: false })
    document.addEventListener('touchend', endResize)
  }
  const onResizeReset = (): void => {
    // 全屏时双击同样先退全屏,再恢复自动高度 + 设置宽度
    if (fullscreenRef.current) setFullscreen(false)
    setManualH(null); saveManualHeight(null); setManualW(null); saveManualWidth(null); setRect(measurePopup())
  }
  const popupH = clampStoredHeight(manualH, rect.top, viewportHeight()) ?? rect.height
  // 默认宽度:无手动宽度时按会话列宽 55%(主窗口去掉左侧边栏后的一半多一点),
  // 有手动宽度仍优先手动(拖拽结果不被默认覆盖)。
  const popupW = clampStoredWidth(manualW, window.innerWidth) ?? measureDefaultWidth(c.width)
  useEffect(() => {
    const hasMarker = (e: DragEvent): boolean => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes(MARKER)
    const readPayload = (e: DragEvent): { root?: string; rel?: string; name?: string; type?: string } | null => {
      const raw = e.dataTransfer?.getData(MARKER) ?? ''
      try { return raw ? JSON.parse(raw) as { root?: string; rel?: string; name?: string; type?: string } : null } catch { return null }
    }
    const onDragOver = (e: DragEvent): void => { if (!hasMarker(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy' }
    const onDrop = (e: DragEvent): void => {
      if (!hasMarker(e)) return
      const payload = readPayload(e)
      const target = e.target instanceof HTMLElement ? e.target : null
      const inComposer = !!target?.closest('[data-composer-card] textarea')
      // 目录:插入 @引用(与面板点击一致)
      if (payload?.type === 'directory') {
        e.preventDefault(); e.stopPropagation(); setDragKind(null)
        const b = getBridge()
        if (b && payload.rel) {
          const root = payload.root ?? getEffectiveRoot()
          const useRel = cfg.refStyle === 'relative' && root !== null && root === activeCwd
          const absPath = root ? `${root.replace(/\/+$/, '')}/${payload.rel}` : payload.rel
          const p = useRel ? displayPath(payload.rel) : displayPath(absPath)
          b.insert(`@${p}/`)
        } else if (!b) {
          console.warn('[dsh-file-pop] drop: bridge not set, cannot insert directory reference')
        }
        return
      }
      // 文件:插入 @引用
      if (inComposer) { setDragKind(null); return }
      e.preventDefault(); e.stopPropagation(); setDragKind(null)
      const b = getBridge()
      if (b && payload?.rel) {
        const isDir = payload.type === 'directory'
        // 统一格式:尊重 refStyle 设置
        const root = payload.root ?? getEffectiveRoot()
        const useRel = cfg.refStyle === 'relative' && root !== null && root === activeCwd
        const absPath = root ? `${root.replace(/\/+$/, '')}/${payload.rel}` : payload.rel
        const p = useRel ? displayPath(payload.rel) : displayPath(absPath)
        b.insert(isDir ? `@${p}/` : `@${p}`)
      } else if (!b) {
        console.warn('[dsh-file-pop] drop: bridge not set, cannot insert file reference')
      }
    }
    const onDragEnd = (): void => setDragKind(null)
    document.addEventListener('dragover', onDragOver, true)
    document.addEventListener('drop', onDrop, true)
    document.addEventListener('dragend', onDragEnd)
    return () => {
      document.removeEventListener('dragover', onDragOver, true)
      document.removeEventListener('drop', onDrop, true)
      document.removeEventListener('dragend', onDragEnd)
    }
  }, [])
  // 全屏矩形:只罩会话消息区,跟随会话列/composer 实时重测(初始值只在 effect 跑之前闪一下)
  useEffect(() => {
    if (!fullscreen) return
    const update = (): void => setFullRect(measureFullscreen())
    update()
    const observed = new Set<Element>()
    const ro = new ResizeObserver(update)
    const bind = (): void => {
      for (const el of Array.from(document.querySelectorAll('[data-slot="conversation"], [data-slot="conversation.session.header"], [data-slot="conversation.composer.bar"], [data-slot="conversation.composer"]'))) {
        if (!observed.has(el)) { observed.add(el); ro.observe(el) }
      }
    }
    bind()
    const mo = new MutationObserver(() => { bind(); update() })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update) }
  }, [fullscreen, on])
  return (
    <div className={C('dshwe-layer')}>
      {dragKind !== null ? <div className={C('dshwe-hint')}><div className={C('dshwe-hint-chip')}><svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true"><path d="M8 3.5v6M5.7 7.2L8 9.5l2.3-2.3M3.5 12.5h9" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></svg>{dragKind === 'dir' ? tr('drop.hint.dir') : tr('drop.hint')}</div></div> : null}
      {on || closing ? <div data-dshwe-popup="" className={C('dshwe-popup') + (shown ? ` ${C('dshwe-popup-on')}` : '') + (fullscreen ? ` ${C('dshwe-popup-full')}` : '')} style={fullscreen ? { top: fullRect.top, left: fullRect.left, width: fullRect.width, height: fullRect.height } as React.CSSProperties : { top: rect.top, height: popupH, width: popupW, '--dshwe-base-w': `${popupW}px` } as React.CSSProperties}><Panel onDraggingChange={setDragKind} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} /><div className={C('dshwe-resize-corner')} onMouseDown={onResizeDown} onTouchStart={onResizeTouchStart} onDoubleClick={onResizeReset} title={tr('resize.tip')} role="separator" aria-orientation="horizontal" aria-label={tr('resize.tip')}><span className={C('dshwe-resize-corner-bar')} /></div></div> : null}
    </div>
  )
}

// ---------- i18n / 入口 ----------
let tr = (k: string, vars?: Record<string, string | number>): string => {
  let s = DICTS.zh[k] ?? k
  if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]))
  return s
}

interface SlotsLike {
  inject(name: string, fn: () => unknown): () => void
  register(options: { name: string; id?: string; key?: string; order?: number; label?: string | (() => string) }, component: (props: never) => React.ReactNode): unknown
}
interface SidebarRightTabsLike {
  register(definition: {
    id: string
    kind: string
    multiple?: boolean
    patterns?: readonly string[]
    priority?: 'extension' | 'builtin' | 'fallback'
    canOpen?: (address: string) => boolean
    title: (address: string) => string
  }): () => void
}
interface CtxLike {
  get(name: string): unknown
  effect(fn: () => () => void): void
  inject(deps: string[], callback: (scope: unknown) => unknown): void
}

export const inject = ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight']

export function apply(ctx: CtxLike): void {
  sidebarRightSvc = (ctx.get('sidebarRight') as SidebarRightLike | undefined) ?? null
  const slots = ctx.get('slots') as SlotsLike | undefined
  if (slots === undefined) return
  workspacesSvc = (ctx.get('workspaces') as WorkspacesSvcLike | undefined) ?? null
  const locale = ctx.get('locale') as LocaleLike | undefined
  if (locale !== undefined) {
    try {
      ctx.effect(() => {
        const d1 = locale.register(NS, 'zh', DICTS.zh)
        const d2 = locale.register(NS, 'en', DICTS.en)
        return () => { d1(); d2() }
      })
      const t = locale.bind(NS)
      tr = (k: string, vars?: Record<string, string | number>): string => {
        let s = t(k)
        if (typeof s !== 'string' || s === k) s = DICTS.zh[k] ?? k
        if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]))
        return s
      }
    } catch (err) {
      console.warn('locale init failed, fallback zh', String(err))
    }
  }

  // ---------- 自动推导工作区根目录(面板未打开时,从 sessions 服务获取 cwd) ----------
  // 这样 @ 触发源即使面板未打开也能搜索文件
  // 注意(DSH 0.2 起):SessionListState 已无 `current` 字段(选择态在 Controller 之外);
  // 当前会话取主视图 retain 的行(retainedBy.mainView > 0,官方同款写法),退化取 ids[0]。
  try {
    ctx.inject(['sessions'], (scope) => {
      const sessions = (scope as unknown as { sessions?: { list: { subscribe: (fn: () => void) => () => void; getSnapshot: () => { ids?: string[]; byId?: Record<string, { cwd?: string; retainedBy?: { mainView?: number } }> } } } }).sessions
      if (sessions === undefined) return
      const update = (): void => {
        let snap
        try { snap = sessions.list.getSnapshot() }
        catch { return }
        const rows = snap.byId ? Object.values(snap.byId) : []
        const main = rows.find((r) => (((r.retainedBy as { mainView?: number } | undefined)?.mainView) ?? 0) > 0)
        const firstId = snap.ids && snap.ids.length > 0 ? snap.ids[0] : undefined
        const cwd = main?.cwd ?? (firstId !== undefined && snap.byId !== undefined ? snap.byId[firstId]?.cwd : undefined) ?? rows[0]?.cwd ?? null
        // 当前会话 id(mainView 行;预览记忆按它分桶。无 mainView 行退第一行)
        const mainId = main !== undefined
          ? (Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === main) ?? null)
          : (firstId ?? null)
        setActiveSessionId(mainId)
        // 顺带把每会话 cwd 灌进表(右栏接管按地址 sessionId 查根;先于 setActiveCwd,订阅它的正文重渲染时已就绪)
        if (snap.byId) {
          let cwdsChanged = false
          for (const [id, row] of Object.entries(snap.byId)) {
            if (row && typeof row.cwd === 'string' && row.cwd !== '') { if (setSessionCwd(id, row.cwd)) cwdsChanged = true }
            else if (row) { if (setSessionCwd(id, null)) cwdsChanged = true }
          }
          if (cwdsChanged) notifySessionCwds()
        }
        setActiveCwd(cwd)
        // 只在面板未主动设置根目录时使用 sessions cwd 作为 fallback
        if (activeWorkspaceRoot === null) {
          if (sessionsCwdRoot !== cwd) {
            sessionsCwdRoot = cwd
            if (cwd !== null) {
              console.info('[dsh-file-pop] auto-discovered workspace root from session:', cwd)
            }
            emitRoot()
          }
        }
      }
      update()
      return sessions.list.subscribe(update)
    })
  } catch {
    // sessions 服务不可用时静默忽略(不影响核心功能)
  }

  // ---------- 自动设置输入桥:从 conversation.input 服务获取 inputActions ----------
  // DockBridge 可能未挂载(会话未激活或 dock 槽位未渲染),这里作为 fallback
  try {
    ctx.inject(['sessions', 'conversation'], (scope) => {
      const sessions = (scope as unknown as { sessions?: { list: { subscribe: (fn: () => void) => () => void; getSnapshot: () => { ids?: string[]; byId?: Record<string, { retainedBy?: { mainView?: number } }> } }; scope: (id: string) => unknown } }).sessions
      const conversation = (scope as unknown as { conversation?: { input: { for: (scope: unknown) => { actions?: InputActionsLike } } } }).conversation
      if (sessions === undefined || conversation === undefined) return
      const update = (): void => {
        const snap = sessions.list.getSnapshot()
        const rows = snap.byId ? Object.values(snap.byId) : []
        const mainRow = rows.find((r) => (((r.retainedBy as { mainView?: number } | undefined)?.mainView) ?? 0) > 0)
        const mainId = (Object.keys(snap.byId ?? {}).find((id) => snap.byId?.[id] === mainRow)) ?? (snap.ids && snap.ids.length > 0 ? snap.ids[0] : undefined)
        const currentId = mainId
        if (!currentId) return
        try {
          const actx = sessions.scope(currentId)
          if (actx === undefined) return
          const inputFace = conversation.input.for(actx)
          const inputActions = inputFace?.actions
          if (inputActions && (typeof inputActions.insertText === 'function' || typeof inputActions.setDraft === 'function')) {
            // 只在 bridge 未设置时更新(DockBridge 优先)
            // 注意:会话切换后 actions 身份会变,需刷新 bridge 闭包,否则插到旧会话 ——
            // 因此每次 update 都重设(以当前会话的 actions 为准)。
            setBridge({
              insert(text: string) {
                // 1) 光标插入(官方契约,不碰原文其余部分)
                if (insertAtCaret(inputActions, text)) return
                // 2) 退化:基于 input face 当前 draft 做末尾追加(不再读 DOM,旧选择器在新壳不存在)
                if (typeof inputActions.setDraft !== 'function') return
                let draft = ''
                try {
                  const st = (inputFace as unknown as { state?: { getSnapshot: () => { draft?: string } } }).state?.getSnapshot()
                  draft = typeof st?.draft === 'string' ? st.draft : ''
                } catch { draft = '' }
                const sep = draft === '' || draft.endsWith('\n') ? '' : '\n'
                inputActions.setDraft(draft + sep + text)
              },
            })
          }
        } catch {
          // session scope 不可用时忽略
        }
      }
      update()
      return sessions.list.subscribe(update)
    })
  } catch {
    // conversation 服务不可用时静默忽略
  }

  // ---------- 注册 @ 触发源:工作区文件搜索(@纯文本引用) ----------
  // inputTriggers 由 @deepseek-ai/dsh-client-ui-input-trigger 在独立 fiber 上提供(非 root),
  // 直接 ctx.inputTriggers 会抛 "cannot get property inputTriggers without inject"。
  // 用 ctx.inject 动态注入:inputTriggers 就绪时注册源、卸载时自动摘除,且不阻塞主插件。
  ctx.inject(['inputTriggers'], (scope) => {
    const triggers = (scope as unknown as { inputTriggers?: { registerSource(src: InputTriggerSource): () => void } }).inputTriggers
    if (triggers === undefined) return
    console.info('[dsh-file-pop] registering @ trigger source')
    return triggers.registerSource({
          trigger: '@',
          name: 'workspace-files',
          order: 10,

          async candidates(_session, req) {
            const root = getEffectiveRoot()
            if (!root) {
              console.debug('[dsh-file-pop] @ candidates: no workspace root available')
              return []
            }
            const files = await fetchAllFiles(root)
            const q = req.query.toLowerCase()
            const list = q !== ''
              ? files.filter((f) => f.name.toLowerCase().includes(q) || f.rel.toLowerCase().includes(q))
              : files
            console.debug(`[dsh-file-pop] @ candidates: ${list.length} files from ${root}`)
            return list.slice(0, 50).map((f) => ({
              name: f.name,
              description: f.type === 'directory' ? `${f.rel}/` : f.rel,
            }))
          },

          onPick(pick) {
            // 统一格式:与面板 refAt 一致 — @前缀 + 尊重 refStyle 设置
            const desc = pick.candidate.description ?? pick.candidate.name
            const isDir = desc.endsWith('/')
            const rel = isDir ? desc.slice(0, -1) : desc
            // 从文件缓存查找对应的绝对路径
            const cached = fileCache.find((f) => f.rel === rel)
            const absPath = cached?.path ?? rel
            const root = getEffectiveRoot()
            const useRel = cfg.refStyle === 'relative' && root !== null && root === activeCwd
            const p = useRel ? displayPath(rel) : displayPath(absPath)
            console.debug('[dsh-file-pop] @ onPick:', isDir ? `@${p}/` : `@${p}`)
            return { text: isDir ? `@${p}/` : `@${p}` }
          },

          lexicon(_session) {
            // 返回文件路径,让 @path/to/file 被高亮装饰
            const root = getEffectiveRoot()
            if (!root || fileCache.length === 0 || fileCacheRoot !== root) return undefined
            const paths: string[] = []
            for (const f of fileCache) {
              paths.push(f.type === 'directory' ? `${f.rel}/` : f.rel)
              if (paths.length >= 500) break
            }
            return paths
          },
        })
  })

  // 槽位注册一律经 ctx.effect 持有 disposer(与下方右栏 tab 同款):
  // 裸 slots.inject 的返回值被丢弃,Cordis 会话重组时根注册被摘除且不会重挂,
  // 新会话头部就看不到胶囊(老会话残留还在)——四处头部/浮层/dock/设置全改此形态。
  // 另外:空白/新会话 (hero 阶段) 的会话头部 utilities 会被 hideChrome 隐藏,
  // 胶囊在新会话不显示;因此在 hero.options (新会话顶栏右侧,始终渲染) 再挂一份,
  // 保证新会话也能打开文件抽屉。两处分别只在对应阶段渲染,不会重复。
  ctx.effect(() => slots.inject('conversation.session.header.utilities', () => slots.register(
    { name: 'conversation.session.header.utilities', id: 'workspace-explorer-drawer', order: 20, label: () => tr('drawer.tip') },
    () => <HeaderAction />,
  )))
  ctx.effect(() => slots.inject('conversation.hero.options', () => slots.register(
    { name: 'conversation.hero.options', id: 'workspace-explorer-drawer', order: 20, label: () => tr('drawer.tip') },
    () => <HeaderAction />,
  )))
  // 占位注册:顶掉旧版原生包在侧边栏底部的「文件」按钮(用户要求仅保留会话头部入口)
  ctx.effect(() => slots.inject('sidebar.footer.action', () => slots.register(
    { name: 'sidebar.footer.action', id: 'workspace-explorer' },
    () => null,
  )))
  ctx.effect(() => slots.inject('shell.overlay', () => slots.register(
    { name: 'shell.overlay', id: 'workspace-explorer-panel' },
    // DSH 0.2 起 slot 传空 props;root 改经 cordis sessions 服务订阅,不再经 props 注入
    () => <DrawerRoot />,
  )))
  ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
    { name: 'conversation.input.dock', id: 'workspace-explorer-bridge' },
    // 同上:DockBridge 自带无 props 防护 + apply 内 conversation.input fallback
    () => <DockBridge />,
  )))
  ctx.effect(() => slots.inject('settings.section', () => slots.register(
    { name: 'settings.section', id: 'workspace-explorer', order: 30, label: () => tr('settings.nav') },
    () => <div className={C('dshwe-setpage')}><SettingsView /></div>,
  )))

  // 接管开启时抑制宿主「已编辑文件」卡片的悬停对比(HoverCard):
  // 捕获阶段拦锚点上的进入事件防它打开 + 全局式样兜底隐藏其内容根节点。
  // 只在 cfg.takeover 为真时生效(开关关闭即恢复宿主行为),不拦截 click。
  ctx.effect(() => {
    const style = document.createElement('style')
    style.setAttribute('data-dshwe-takeover-hover-suppress', '')
    style.textContent = '[data-changes-hover-preview]{display:none!important}html.dshwe-takeover-hide-sidebar [data-rightbar-col]{display:none!important}'
    const syncStyle = (): void => {
      style.disabled = !cfg.takeover
      if (!cfg.takeover) showSidebarColumn()
    }
    syncStyle()
    document.head.appendChild(style)
    // Observer 提前隐藏:整列一展开就查当前激活标签,是本插件的 tab(按身份
    // providerId/ownerId 判断,不再按 kind 等值)时立刻加标记类——赶在浏览器
    // 绘制前,比正文挂载后的布局回调更早一拍。活动标签不是自己的(或已无
    // 活动标签)时必须恢复整列可见,不能只藏不恢复,否则展开按钮会消失。
    const observer = new MutationObserver(() => {
      if (!cfg.takeover) return
      try {
        if (isOwnTab(sidebarRightSvc?.active?.())) hideSidebarColumn()
        else showSidebarColumn()
      } catch { /* 无屏幕会话时忽略 */ }
    })
    observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-rightbar-open', 'data-sidebar-right-open', 'data-rightbar-collapsed'] })
    const offCfg = subscribeCfg(syncStyle)
    const guard = (e: Event): void => {
      if (!cfg.takeover) return
      const t = e.target
      if (t instanceof Element && t.closest('[data-changed-files]') !== null) e.stopPropagation()
    }
    const events = ['pointerover', 'mouseover', 'focusin'] as const
    events.forEach((name) => document.addEventListener(name, guard, true))
    return () => {
      events.forEach((name) => document.removeEventListener(name, guard, true))
      observer.disconnect()
      offCfg()
      style.remove()
    }
  })

  // ---------- 右栏接管 tab 注册(extension 档,会话里点文件经选型转交弹窗预览页) ----------
  // sidebarRightTabs 由宿主 ui-sidebar-right 提供;走静态注入(文件顶部 inject 数组
  // + package.json 的 dsh.client.inject 提供方行声明),服务未就绪时 apply 根本不
  // 执行,故走到这里服务必然在手,直接注册、卸载时自动摘除(register 返回 disposer)。
  // 此前走 ctx.inject 动态注入一直静默失效:该服务不在静态 inject 中,子上下文读它
  // 为 undefined,注册代码从未执行——与内置样板包(documentpreview)静态注入的形态对齐。
  // canOpen 动态读 cfg.takeover:关开关后新打开的文件地址交回内置 fallback 预览,
  // 已打开的本插件标签不受影响(选型只发生在打开时刻)。
  // 注册形态对齐宿主内置包:definition 与正文都由 ctx.effect 持有 disposer。
  const tabs = ctx.get('sidebarRightTabs') as SidebarRightTabsLike | undefined
  if (tabs !== undefined) {
    // 注册容错(0.13.17):直注册自有 kind,不再先抢内置 kind 碰运气——内置
    // text 在桌面/新版宿主是 fallback 档(fallback 与任何档都不共存),抢注
    // 原 kind 无论先后都会有一方抛错(我们抛、或内置抛),整插件跟着挂。
    // 自有 kind 以 extension 档 + 同款 pattern 注册,选型排名压过内置
    // fallback/builtin(canOpen 否决关闭时交回内置);注册再失败只记日志
    // 降级为无接管,绝不拖垮设置页/气泡等主体功能。
    const registerOwn = (id: string, kind: string, def: (k: string) => Parameters<SidebarRightTabsLike['register']>[0]): string | null => {
      try {
        ctx.effect(() => tabs.register(def(kind)))
        return kind
      } catch (err) {
        console.warn(`[dsh-file-pop] takeover register for ${id} (kind ${kind}) failed, takeover disabled this run:`, String((err as Error)?.message ?? err))
        return null
      }
    }
    registerOwn(FILE_TAB_ID, FILE_FALLBACK_KIND, (k) => ({
      id: FILE_TAB_ID,
      kind: k,
      multiple: true,
      // 与内置 text 同款 pattern(字符类重复含点段,picomatch globstar 会漏);
      // 档位 extension 压过内置 fallback,pattern 长度相同时仍以档位胜出。
      patterns: ['dsh-resource://file/[\\s\\S]+'],
      priority: 'extension',
      canOpen: (address) => cfg.takeover && (parseSessionFileAddress(address) !== undefined || parseAbsoluteFileAddress(address) !== undefined || parseChangesReviewAddress(address) !== undefined),
      title: (address) => basenameOfAddress(address),
    }))
    ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register(
      // keyed 槽位按 key 分发(与内置 text 同形状);id 同步给作兼容双写。
      { name: 'sidebar.right.pane.tab', key: FILE_TAB_ID, id: FILE_TAB_ID },
      (props: never) => <FileTabBody {...(props as unknown as TabPropsLike)} />,
    )))
    // 已修改文件点开的是 changes-review 地址(非 file 地址):用独立 id 接管,
    // 正文直接挂 ReviewTabBody,不再靠同 id 双 kind 的隐式分发。
    // extension 档压过内置的 changes-review;自有 kind 直注册同上。
    registerOwn(REVIEW_TAB_ID, REVIEW_FALLBACK_KIND, (k) => ({
      id: REVIEW_TAB_ID,
      kind: k,
      multiple: true,
      patterns: ['dsh-resource://changes-review/**'],
      priority: 'extension',
      canOpen: (address) => cfg.takeover && parseChangesReviewAddress(address) !== undefined,
      title: (address) => {
        const c = parseChangesReviewAddress(address)
        return c === undefined ? address : tr('review.title', { turn: c.turn })
      },
    }))
    ctx.effect(() => slots.inject('sidebar.right.pane.tab', () => slots.register(
      { name: 'sidebar.right.pane.tab', key: REVIEW_TAB_ID, id: REVIEW_TAB_ID },
      (props: never) => {
        const p = props as unknown as TabPropsLike
        const tabInfo = typeof p.useTabInfo === 'function' ? p.useTabInfo() : undefined
        const contentId = tabInfo?.tab.contentId ?? ''
        const coords = parseChangesReviewAddress(contentId)
        if (coords === undefined) return <div className={C('dshwe-tabpage')}><div className={C('dshwe-note')}>{tr('takeover.invalid')}</div></div>
        return <ReviewTabBody
          coords={coords}
          navParams={tabInfo?.tab.navigation?.params as { index?: number } | undefined}
          revision={tabInfo?.tab.navigation?.revision ?? 0}
          sessionId={p.sessionId}
          tabActions={tabInfo?.tab.actions}
        />
      },
    )))
  }
}
