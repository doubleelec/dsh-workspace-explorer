/**
 * 国际化词典与翻译函数(跟随 DSH 界面语言)。
 * apply() 通过 locale 服务绑定后调用 rebindLocale() 替换默认 zh 回退。
 */

export const NS = 'dsh-file-pop'
export const DICTS: Record<string, Record<string, string>> = {
  zh: {
    'panel.title': '工作区文件', 'ws.current': '当前目录', 'search.ph': '搜索文件(仅已加载目录)…',
    hint: '右键/长按:复制/剪切/粘贴/改名/删除 | 点击文件:预览 | ↙ 或拖拽:插入对话 | Shift/Ctrl + 点击:多选', 'empty.title': '还没有可浏览的工作区。选择一个项目文件夹,即可在这里查看目录文件。',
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
    'ops.copy': '复制', 'ops.cut': '剪切', 'ops.paste': '粘贴', 'ops.rename': '改名', 'ops.delete': '删除',
    'ops.confirm.delete': '确定删除选中的 {n} 项？此操作不可撤销。',
    'ops.fail': '操作失败: ', 'ops.err.exists': '目标已存在同名项，未做任何改动',
    'ops.err.intoSelf': '不能把目录放到它自己内部', 'ops.err.duplicate': '多个来源重名，未做任何改动',
    'ops.err.badName': '名字无效（不能含 / 或控制字符）', 'ops.err.invalid': '路径或目标无效',
    'ops.err.root': '剪贴板来自另一个工作区，无法在此粘贴',
  },
  en: {
    'panel.title': 'Workspace Files', 'ws.current': 'Current dir', 'search.ph': 'Search files (loaded dirs only)…',
    hint: 'Right-click/long-press: copy/cut/paste/rename/delete | Click file: preview | ↙ or drag: insert | Shift/Ctrl + click: multi-select', 'empty.title': 'No browsable workspace yet. Pick a project folder to view its files.',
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
    'ops.copy': 'Copy', 'ops.cut': 'Cut', 'ops.paste': 'Paste', 'ops.rename': 'Rename', 'ops.delete': 'Delete',
    'ops.confirm.delete': 'Delete {n} selected item(s)? This cannot be undone.',
    'ops.fail': 'Operation failed: ', 'ops.err.exists': 'A target with the same name exists; nothing was changed',
    'ops.err.intoSelf': 'A folder cannot be moved or copied into itself', 'ops.err.duplicate': 'Sources share a target name; nothing was changed',
    'ops.err.badName': 'Invalid name (no / or control characters)', 'ops.err.invalid': 'Invalid path or target',
    'ops.err.root': 'The clipboard belongs to another workspace; paste here is unavailable',
  },
}

export type TrFn = (k: string, vars?: Record<string, string | number>) => string

let trImpl: TrFn = (k: string, vars?: Record<string, string | number>): string => {
  let s = DICTS.zh[k] ?? k
  if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]))
  return s
}

export function tr(k: string, vars?: Record<string, string | number>): string {
  return trImpl(k, vars)
}

export function rebindLocale(next: TrFn): () => void {
  const prev = trImpl
  trImpl = next
  return () => { trImpl = prev }
}

export function makeLocaleTr(bound: (k: string) => string): TrFn {
  return (k: string, vars?: Record<string, string | number>): string => {
    let s = bound(k)
    if (typeof s !== 'string' || s === k) s = DICTS.zh[k] ?? k
    if (vars) for (const key in vars) s = s.split(`{${key}}`).join(String(vars[key]))
    return s
  }
}
