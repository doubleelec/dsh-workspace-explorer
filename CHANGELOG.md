# Changelog

## [0.12.9] - 2026-12-11

### 改进 Improvement

- **整列展开瞬间先隐藏** — 宿主打开文件时先展开右侧栏再挂我们的正文,整列隐藏改由 MutationObserver 在展开属性变化的瞬间就触发(当前激活标签是我们的文件/review kind 时加标记类),比正文挂载更早一拍,闪烁明显减弱(仍可能瞥见一帧,宿主展开先于选型可达范围) / **Hide the column the moment it expands** — opening a file expands the right-bar column before our body mounts; a MutationObserver now hides the column as soon as the expansion attributes change (when the active tab is one of our file/review kinds), a frame earlier than body mount. The flash is much weaker, though one frame may still slip through since the host expansion precedes anything claim-side can reach.

## [0.12.8] - 2026-12-11

### 修复 Fix

- **转交时右侧栏整列先隐藏** — 宿主在正文挂载前就展开整列并可能已绘制一帧,布局阶段关标签压不住闪烁;现转交一开始先用标记类隐藏右侧栏整列(`[data-rightbar-col]`),标签关闭后再恢复,配合已有的关标签与整列收起 / **Hide the whole sidebar column during handoff** — the host expands the column before our body mounts and may paint a frame, so a layout-phase close still flashes; the handoff now hides the right-bar column up front (marker class on `<html>` + the existing suppression stylesheet), restores it after the tab close, and keeps the close + collapse as the state-level cleanup.

## [0.12.7] - 2026-12-11

### 改进 Improvement

- **侧边栏不再闪弹** — 转交关闭从绘制后改为布局阶段执行:正文挂载时浏览器尚未绘制右侧栏标签,就已发出转交、关标签并收起整列,用户看不到侧边栏弹出又收起的闪烁;下一帧重试关闭保留为兜底 / **No visible sidebar pop** — the handoff close now runs in the layout phase: when the body mounts, the browser has not painted the sidebar tab yet, so the handoff, tab close, and column collapse all land before the first frame; the next-frame retry remains as a fallback.

## [0.12.6] - 2026-12-11

### 改进 Improvement

- **接管时不再弹悬停对比** — 接管开关打开时,宿主「已编辑文件」卡片的悬停对比(HoverCard,500ms)被捕获阶段拦截并隐藏,鼠标划过文件行不再弹出对比干扰;点击打开文件本身的转交流程不受影响,关闭开关即恢复宿主行为 / **No hover comparison while takeover is on** — with the takeover toggle on, the host changed-files card's hover comparison (HoverCard, 500ms) is intercepted in the capture phase and hidden, so sweeping across file rows no longer pops a comparison; click-to-preview handoff is unaffected and turning the toggle off restores host behavior.

## [0.12.5] - 2026-12-11

### 修复 Fix

- **转交后真正关掉右侧栏** — 右侧栏标签刚 mint 时立即调 `close()` 会落空(标签尚未进 layout,宿主 `closeIn` 直接返回),此前表现为文件进了弹窗预览页但右侧栏标签还留着;现转交后下一帧重试关闭一次,并经 `sidebarRight` 服务在整列还展开时收起整列 / **Actually close the sidebar tab after handoff** — calling `close()` the moment the sidebar tab is minted missed (the tab is not in the layout yet, so the host's `closeIn` returned silently), leaving the sidebar tab behind after the file landed in the popup Preview tab; the handoff now retries the close on the next frame and collapses the whole column via the `sidebarRight` service when it is still expanded.

## [0.12.4] - 2026-12-11

### 修复 Fix

- **已修改文件直达弹窗预览页** — 点「已编辑 N 个文件」里的具体文件时,宿主以 `params.index` 命中该文件打开 review 标签;此前只有单文件才跳到文件本身,多文件停在对比页看起来仍像没接管,且「打开文件本身」走 `openResource` 又开了右侧栏标签。现 index 命中(或单文件)时直接转交弹窗「预览」页并关闭 review 标签,二进制/超大/工作区外文件保留对比页兜底 / **Changed files land in the popup Preview tab** — clicking a specific file under "edited N files" reaches the review tab with `params.index`; previously only single-file turns jumped to the file itself (multi-file stayed on the comparison, looking unclaimed) and "open the file itself" went through `openResource` into yet another sidebar tab. Now an index hit (or a single-file turn) hands the file to the popup Preview tab and closes the review tab; binary/oversized/outside-workspace files keep the comparison fallback.

## [0.12.3] - 2026-12-11

### 改进 Improvement

- **点击改为进弹窗预览页** — 右栏接管命中后不再把文件渲染在右侧栏标签里,而是经宿主选型后转交到本插件弹窗的「预览」页打开并关闭右侧栏标签;转交不可达(解析失败/会话根目录未知)时保留右侧栏正文兜底 / **Clicks land in the popup Preview tab** — after the host claims a file address, the sidebar body now hands the file to this popup's Preview tab and closes its own tab instead of rendering in the sidebar; when the handoff cannot resolve it keeps the sidebar body as fallback.

### 修复 Fix

- **转交请求不丢** — 右栏正文发出转交请求时弹窗可能还没挂载;预览状态改为模块级保留最新请求,Panel 挂载后补消费,且 root 恢复逻辑不再覆盖待消费的转交 / **Handoff requests are not lost** — the popup may not be mounted when the sidebar body hands a file off; preview state now retains the latest request at module level, Panel consumes it on mount, and the root-restore path no longer overwrites a pending handoff.

## [0.12.2] - 2026-12-11

### 修复 Fix

- **接管注入断点修复** — 右栏接管此前走 `ctx.inject` 动态注入读 `sidebarRightTabs`,该服务不在静态 `inject` 中、子上下文读到的恒是 `undefined`,注册代码从未执行,故会话链接仍走内置预览;现改为与内置样板(audio/documentpreview)同款静态注入:顶部 `inject` 数组加入 `sidebarRightTabs`,`package.json` 的 `dsh.client.inject` 加入提供方 `@deepseek-ai/dsh-client-ui-sidebar-right` 行声明,apply 内直接取服务注册 / **Fix the takeover injection break** — the takeover previously read `sidebarRightTabs` through dynamic `ctx.inject`, but that service was absent from the static `inject` list so the child scope always read `undefined` and registration never ran, leaving session links on the built-in preview; now uses the built-in static shape: `sidebarRightTabs` joins the exported `inject` array, `@deepseek-ai/dsh-client-ui-sidebar-right` joins `dsh.client.inject` in package.json, and apply reads the service directly.

## [0.12.1] - 2026-12-11

### 修复 Fix

- **已修改文件点开即见文件** — 单文件轮次直接打开文件本身(对比页保留切换入口),多文件仍进对比页并标注「点此直接打开文件」;review 以独立 id 双 kind 注册消除同 id 双 kind 的分发疑虑,对比渲染抽到独立模块 / **Changed files open the file directly** — single-file turns open the file itself right away (comparison stays reachable), multi-file turns keep the comparison with a direct-open hint; review registers under its own id to remove same-id/two-kind dispatch ambiguity, and diff rendering moves to its own module.
- **分支读取不越级** — `readGitBranch` 找到 `.git` 即停,HEAD 读取失败回无分支而不再上溯误报上级仓库;胶囊轮询失败回退原标题而非保留旧分支 / **Branch reads stay in-repo** — `readGitBranch` stops at the first `.git` and reports no branch on HEAD read failure instead of walking up into a parent repo; the capsule falls back to its original label on poll failure instead of keeping a stale branch.

## [0.12.0] - 2026-12-11

### 修复 Fix

- **接管真正生效** — 0.11.0 的接管注册在 `ctx.inject` 回调内手持 `slots.inject` 返回值,正文没挂进 slot 树,且“已修改文件”点开的是宿主 `changes-review` 标签而非文件地址、天然不走 file 接管;现改为与内置同款 `ctx.effect` 持有 disposer,并在同一正文接管 `changes-review` 地址(文件切换、统一/双列、打开文件本身),开关关闭时两种地址一并交回内置 / **Takeover actually takes effect** — 0.11.0 registered the takeover inside a `ctx.inject` callback holding the `slots.inject` disposer by hand, so the body never entered the slot tree, and “changed files” opens the host's `changes-review` tab rather than a file address; now uses the built-in `ctx.effect` shape for both definition and body, and takes over `changes-review` addresses in the same body (file switching, unified/split, open-the-file-itself); turning the toggle off hands both address kinds back to the built-in.

### 改进 Improvement

- **全屏覆盖输入框** — 最大化时底部不再为输入框预留,弹窗盖到视口底(留 8px 边距);全屏期间打不了字,退出全屏/关闭即恢复 / **Fullscreen covers the composer** — maximized mode no longer reserves space for the input box and extends to the viewport bottom (8px margin); typing is unavailable while fullscreen, exit or close to restore it.
- **胶囊显示当前分支** — 会话头部胶囊在 Git 仓库内显示「当前分支：xxx」(游离 HEAD 显示短 SHA,非仓库回退原标题),每 3 秒轮询 host 新增的 `/dsh-we/api/branch` 实时跟随切换;纯文件读 `.git/HEAD`,不起 git 子进程 / **Capsule shows the current branch** — in a Git repo the header capsule shows “Branch: xxx” (short SHA when detached, original label otherwise), polling the new host `/dsh-we/api/branch` every 3s to follow switches live; plain `.git/HEAD` file reads, no git subprocess.

## [0.11.0] - 2026-12-11

### 新功能 Feature

- **接管默认文件打开** — 会话里点击文件(引用 chip、宿主内置文件树等)优先在右侧栏以本插件的预览/编辑打开(extension 档压过内置 fallback 预览),不再默认走宿主文本预览;设置里可关(关后新打开交回内置,已打开标签不受影响),关时只影响 `dsh-resource://file/session/…` 域 / **Take over default file opening** — clicking a file in a session (reference chips, the built-in file tree, etc.) now opens it in the right sidebar with this plugin's preview/editor (extension band beats the built-in fallback preview); toggleable in settings (off returns newly opened files to the built-in preview; already-open tabs unaffected), session-scoped addresses only.
- **行号导航** — 打开文件时带行号参数(`line`)会预读到目标行所在页并滚动高亮约 3 秒,手动翻页/重载不重复触发 / **Line navigation** — opening a file with a line parameter preloads that page and scrolls to/highlight the line for ~3s; manual paging/reload does not retrigger it.
- **文件变更自动重载** — 文件被外部修改时按 `useResource` 的版本变化自动刷新预览(可关);编辑中未保存只提示不覆盖,工具栏「重载」按钮与标题栏刷新快捷键随时手动刷新 / **Auto-reload on external change** — previews refresh automatically when the file changes externally (toggleable); unsaved edits only get a notice instead of being overwritten, with a Reload button and the title-bar refresh shortcut for manual reloads.

## [0.10.4] - 2026-10-23

### 改进 Improvement

- **Mermaid 默认看全貌、一键看细节** — 0.10.3 按自然尺寸渲染在窄弹窗里根本看不全;改回 CSS 默认 `max-width: 100%` 等比收进容器看全貌,渲染后工具栏多一个「实际尺寸 / 适应宽度」切换,点一下按自然像素滚动看小字;配置层不再放大字号(撑大自然尺寸只会让适应宽度的缩放更小) / **Mermaid fit/actual-size toggle** — diagrams fit the panel by default with a one-click switch to actual-size scrolling; config no longer inflates type since that only shrinks the fitted scale.

## [0.10.3] - 2026-10-23

### 修复 Fix

- **时序图不再被压成小字** — 两层压小叠加:sequence 分支仍是 `useMaxWidth: true`(svg 宽 100% 按窄弹窗算出小字),又被 CSS `max-width: 100%` 二次压缩;现根 + sequence 双关 `useMaxWidth`,参与者字号 14→15、actor/message 间距放宽,svg 改 `min-width: 100%`(小图拉满窗口,大图横向滚动保字号);附带修掉 flex 居中 + overflow 下超宽图左侧滚不到 / **Sequence diagrams keep readable type** — `useMaxWidth: false` at root and for sequence, larger actor type and spacing, svg stretches to fill small widths and scrolls when wide; also fixes unreachable left edge on overflowed diagrams.

## [0.10.2] - 2026-10-21

### 修复 Fix

- **Mermaid 首次渲染必失败** — 点「渲染图表」第一次总是 `Could not find a suitable point for the given distance`,重试才好;根因是时序 bug:内容写入后零等待就 `run`,htmlLabels 的 foreignObject 尚未排版,dagre 读到零尺寸,边路由找不到落点;现同步提交 host 可见性(`flushSync`),等字体就绪(`document.fonts.ready`)+两帧排版后再 `run`,另加零尺寸门禁(无尺寸时报可读错误,不再漏出 dagre 原错);冷启动一次走通 / **First mermaid render no longer fails** — the first click always failed with a dagre edge-routing error and only the retry worked; root cause was a timing bug (running before labels were laid out); now flushes host visibility synchronously, waits for fonts plus two frames, and gates on non-zero host size with a readable error.
- **预览编辑保存后即时刷新** — 保存后渲染视图仍显示旧内容,需手动切换才更新;现保存成功即把新内容写入预览并重计行数 / **Preview refreshes immediately after save** — saved edits now update the rendered view at once instead of showing stale content.
- **Mermaid 原位渲染** — 离屏 `render()` 的字体度量与面板展示不一致,方块纵向偏窄、两行字第二行被截;改原位 `mermaid.run`,测量与展示同一字体上下文;host 渲染期间保持可见 / **In-place mermaid rendering** — labels are now measured in the same font context they display in, fixing vertically cramped nodes.
- **安全:拒绝反斜杠路径穿越** — `resolveRel` 拒绝含 `\` 的 rel,堵住 Windows 路径穿越 / **Security: reject backslash traversal** — `resolveRel` rejects `rel` containing backslashes.

## [0.10.1] - 2026-10-09

### 修复 Fix

- **兼容 DSH 0.2.0-rc.2** — 新版 `shell.overlay` / `conversation.session.header.utilities` 等 slot 改传空 props,旧的 `props.useSessions` 注入调用即崩溃(面板空白、看不到工作区文件);改为经 cordis `sessions` 服务订阅 root/cwd(`useEffectiveRoot` / `useActiveCwd`),slot 注册不再透传 props;另修复自动发现根目录:新版 `SessionListState` 已无 `current` 字段,改取主视图 retain 行(`retainedBy.mainView > 0`)的 cwd,退化取 `ids[0]`;Host 半区(`/dsh-we/api/*`)未动 / **DSH 0.2 compat** — slots now pass empty props, so the panel reads root/cwd from the `sessions` service instead of slot-injected hooks; auto-discovery follows the `mainView`-retained session row since the snapshot no longer carries `current`; host routes unchanged.
- **发送到输入框改为光标插入** — 以前经 `setDraft` 整文替换,输入框原文被清空(且旧 DOM 选择器在新壳读不到 draft,直接丢字);现优先用官方 `captureInsertion` + `insertText` 插到光标处(带 draftRev CAS,并发编辑被拒则退化为基于真实 draft 的末尾追加),原文完好 / **Insert at caret** — file references now splice at the editor caret via `captureInsertion`/`insertText` instead of replacing the whole draft; falls back to appending to the live draft.

### 新功能 Feature

- **HTML 简单渲染预览** — `.html` / `.htm` / `.xhtml` 预览默认渲染视图(`<iframe sandbox="" srcDoc>` 静态展示,禁脚本/同源/表单/顶层跳转,无额外依赖),头部可一键切回源码;超大分页文件自动回落源码,编辑态不受影响 / **Simple HTML preview** — `.html` files render by default in a sandboxed iframe with a source toggle; paged files fall back to source.

### 改进 Improvement

- **全屏保留左下角拖拽** — 全屏时拉手仍可见,第一次真正拖动即退出最大化(单纯点按不动不退),起点取全屏矩形连续收缩不跳变;双击同样先退全屏再恢复自动尺寸 / **Fullscreen keeps the resize handle** — dragging in fullscreen exits maximized mode and lands back in the normal popup.

## [0.9.1] - 2026-09-19

### 新功能 Feature

- **预览字体缩放** — 工具栏默认 `A-` / `A+`(5 档 0.85–1.56,到头禁用),Markdown 渲染/源码/纯文本跟随缩放,编辑态不动;档位切文件/重开保留 / **Preview font zoom** — A-/A+ controls, 5 steps, pager buttons only appear for paged (>512KB) files.

### 维护 Maintenance

- **构建确定性** — CSS 类名映射表排序后输出,无 src 改动时构建零差异,有改动时 diff 只剩真改动;`lib/` 构建产物与 `src/` 同步 / **Deterministic builds** — sorted CSS class map, no more bundle churn.

## [0.9.0] - 2026-09-16

### 新功能 Feature

- **Mermaid 图表渲染** — `.md` 预览里 ` ```mermaid ` 块显示「渲染图表」按钮,点击才从 CDN 懒加载(mermaid@10,jsdelivr 主 + unpkg 备)画图,可切回源码;`securityLevel: strict`,无网/CSP 拦截/语法报错时回落源码 + 重试;包体积仅 +6KB(mermaid 不打进 bundle,按需拉取),深浅色跟随系统 / **Mermaid diagrams** — `mermaid` code blocks render on demand via CDN lazy-load with source fallback; only +6KB to the bundle.
- **预览状态恢复** — 关闭重开文件浏览器回到上次状态:Tab(文件/预览/设置)+ 预览文件(只读重读最新内容)+ MD 渲染/源码视图;点 ✕ 关预览清记忆,换工作区不跨 root 恢复;mermaid 渲染态不记(重开回未渲染,不自动拉 CDN) / **Preview restore** — reopening the panel restores the tab, the previewed file and the MD view; mermaid stays unrendered until clicked.
- **设置页版本号** — 设置底部显示 `版本 v{package.json}`,构建时打进 bundle,装没装对一眼可辨 / **Version in Settings** — bundled version shown at the bottom of Settings for install verification.
- **展示层噪声过滤** — 「隐藏噪声目录」开关搬到前端展示层:名单目录必藏,开时加点开头目录,点开头文件(`.env`/`.gitignore`)保留;面板树/面板内搜索跟随开关,`@` 菜单走全量不受影响;host 零改动,刷新即生效 / **Display-layer noise filter** — dot-dirs hidden in the tree only; `@` index stays unfiltered; no host change.
- **删目录选择行** — 「当前目录」下拉框整行删除(含 `+` 按钮,搬进头部标题栏):root 跟随会话 cwd,搜索框顶上,目录树多出一行 / **Root selector removed** — root follows the session cwd; `+` moved to the header.
- **Star 文案** — 「授人 Star,手留余香」/ "Give Stars, keep the fragrance".

### 修复 Fix

- **头部胶囊开着再点真正关闭** — 修点外部自动关闭与 toggle 的竞态(关了又秒开,看起来像刷新):胶囊按钮改 `data-dshwe-toggle` 定位(CSS Module 哈希认不出),关后 300ms 内忽略按钮 pointerdown / **Header pill truly toggles** — fixed close-then-instant-reopen race.
- **Markdown XSS 单测断言纠正** — `never emits raw html nodes` 误断言序列化文本不含 `<script>` 字符;改为断言无 `html` 类型节点(原始标记只进 text 节点,由 React 渲染时转义),10 例全过 / **Fixed a wrong XSS test assertion** — assert no `html` node type instead of absence of the literal string.

### 维护 Maintenance

- **安装脚本加固** — `scripts/setup.ps1` 先删 web 旧副本再装(破 `file:` 复用缓存导致的静默旧版),装完校验 bundle 标记;任一步失败自动回滚 `.bak`;结尾区分 client 刷新与 host 重启 / **Setup script hardened** — delete-then-install with bundle verification and rollback.
- **文档合一** — `docs/` 5 篇 + 中文 README 并入英文 `README.md`(用户),开发者内容拆到 `DEV.md`;安装脚本只管 3080 / **Docs merged** — single English README for users, DEV.md for maintainers.

## [0.8.0] - 2026-09-15

### 版本 Version

- **去 `-fork` 后缀,独立版本线** — 从上游 fork 演进为独立产品,版本号 `0.7.1-fork.4` → `0.8.0`(新 minor:全屏/Markdown 渲染/预览优先均为新功能);包 scope 同步为 `@doubleelec`;此后 `npm publish` 直发 `latest`,无需 `--tag` / **Independent version line** — dropped the `-fork` suffix (`0.7.1-fork.4` → `0.8.0`); publishes go to `latest` from now on.

### 新功能 Feature

- **全屏模式** — 头部关闭键旁新增展开/还原按钮(Lucide `maximize` / `minimize` 现成图标),点一下弹窗覆盖整个会话区(看大文件/长 MD),再点恢复原尺寸;`Esc` 先退全屏再关闭;全屏时点外部不自动关、拖拽拉手隐藏 / **Fullscreen mode** — header toggle expands the popup over the whole session area and back; `Esc` exits fullscreen first.
- **全屏只罩会话区** — 全屏范围收敛为会话消息区:左侧顺输入框冒泡找会话列(跟随侧边栏伸缩),上沿顶满视口(盖住 header 工具栏),下沿视口底固定预留 132(稳露输入框,多行输入只收不探);全部只认可见节点,DSH 升级改 DOM 也不怕 / **Scoped fullscreen** — covers the message column only: left follows the conversation column, top flush with viewport, bottom reserves 132px for the composer.

### 修复 Fix

- **提示文案对齐真实图标** — hint 里的 ⏎ 改为 ↙(与行首 Lucide `arrow-down-left` 一致),删掉提示行前多余的 ↩ 装饰 / **Hint matches the real icon** — ↙ instead of ⏎, stray ↩ removed.
- **目录可插入引用** — 目录行也有行首 ↙ 按钮(插入 `@目录/`),`@` / `i` 快捷键不再限文件 / **Folders insertable** — directory rows get the ↙ button (`@dir/`), `@` / `i` works on folders too.

## [0.7.1-fork.3] - 2026-09-12

### 移除 Removal

- **删除动态粘贴版** — 移除 `dynamic/`(host.js + client.js)与 `docs/native-package.md` 过时路线文档;只保留原生单包(`src/` → `lib/`),文档仅保留 `dsh plugin add` 安装方式 / **Drop the dynamic paste variant** — removed `dynamic/` and the obsolete `docs/native-package.md`; native single-package only from now on.

### 交互 Interaction

- **行点击改为预览** — 点击文件行直接在「预览」Tab 打开文件,不再误触插入引用;插入收敛到行首 **⏎ 按钮**(点击插入 `@路径` 引用),拐弯箭头表动作更直观 / **Row click now previews** — clicking a file row opens it in the Preview tab instead of inserting a reference; inserting moves to the leading **⏎ button** (inserts an `@path` reference).
- **分享图标换拐弯箭头** — 行首 @ 先换 ⏎ 形手绘 SVG(走形),改用 Lucide 现成 `corner-down-left`,最终定为左下箭头 `arrow-down-left`(指向左下输入框,方向即表意),tooltip 为"插入到对话" / **Share icon → arrow-down-left** — Lucide off-the-shelf icon pointing at the composer.
- **键盘**:文件行 `Enter` / `空格` 打开预览,`@` / `i` 插入引用 / **Keyboard**: `Enter` / `Space` previews, `@` / `i` inserts a reference on file rows.
- **Markdown 渲染预览** — `.md` / `.mdx` 预览默认渲染视图(标题/列表/代码块/引用/表格/任务列表),头部可一键切回源码;零依赖手写渲染器,React 元素构建无 XSS 风险 / **Markdown rendering** — `.md` / `.mdx` files preview rendered by default with a source toggle; zero-dependency renderer built on React elements, XSS-safe by construction.

## [v0.6.3] - 2026-08-25

### 改进 Improvement

- **Star 提示精简** — 设置页 Star 好评区域去掉开发者名称,改用 CSS Module 类名替代内联样式,更简洁优雅 / **Streamlined Star prompt** — removed developer name from settings star section, switched from inline styles to CSS Module classes for a cleaner look.

## [v0.6.2] - 2026-08-25

### 新功能 Feature

- **Star 好评提示** — README 和插件设置页新增 GitHub Star 好评入口;徽章栏新增 Star 数量徽章;设置页顶部展示 Star 链接 / **Star prompt** — README and plugin settings page now show a GitHub Star call-to-action; badges include a Star count badge; settings page header displays Star link.

## [v0.6.1] - 2026-08-21

### 修复 Fix

- **`@` 触发源自动发现工作区** — `@` 文件菜单不再依赖面板打开;通过 sessions 服务自动获取当前会话的 cwd 作为工作区根目录 / **`@` trigger auto-discovers workspace** — the `@` file menu no longer requires the panel to be open; the current session's cwd is automatically used as the workspace root via the sessions service.
- **输入桥 fallback** — 当 `DockBridge` 组件未挂载时(会话未激活或 dock 槽位未渲染),通过 `conversation.input` 服务自动设置输入桥,确保拖拽和 `@` 选择能正常插入文本 / **Input bridge fallback** — when the `DockBridge` component is not mounted, the input bridge is automatically set via the `conversation.input` service, ensuring drag-and-drop and `@` selection can insert text.
- **文件引用格式统一** — `@` 菜单选择、拖拽文件/文件夹、面板点击、多选批量插入全部统一为 `@` 前缀 + `refStyle` 设置(相对/绝对路径) + 目录追加 `/`;拖拽文件夹从目录树格式改为 `@dir/` 引用 / **Unified file reference format** — `@` menu selection, drag-and-drop, panel click, and multi-select batch insert all use the same format: `@` prefix + `refStyle` setting (relative/absolute) + trailing `/` for directories; dragging a folder now inserts `@dir/` instead of a directory tree.

## [v0.6.0] - 2026-08-21

### 里程碑 M2 — 写路径 Write path

- **Split view 预览面板** — 预览从底部弹窗改为左侧滑出面板(340px),文件树被推向右侧,弹窗宽度自动撑宽并带平滑过渡动画 / **Split view preview panel** — preview moves from bottom popup to a left-side sliding panel (340px), the file tree is pushed right, and the popup width animates smoothly.
- **文件图标可点击** — 文件行新增👁预览按钮(在文件图标前),点击打开左侧预览面板;当前正在预览的文件行显示蓝色圆点指示器 / **Clickable preview icon** — a 👁 preview button appears before the file icon in each file row; clicking opens the left preview panel; the active file shows a blue dot indicator.
- **文件编辑模式** — 预览面板支持编辑:点击「编辑」按钮进入 textarea 编辑态,支持保存/放弃/取消;保存时检测文件外部修改(对比文件大小) / **File editing mode** — the preview panel supports editing: click "Edit" to enter textarea mode with save/discard/cancel; save detects external file changes (size comparison).
- **Host 写入路由** — 新增 `/dsh-we/api/write` 路由,支持文件写入与 change detection / **Host write route** — new `/dsh-we/api/write` route with file writing and change detection.
- **按钮样式统一** — 所有操作按钮(插入引用/插入内容/保存/放弃/编辑)使用统一样式 / **Unified button styles** — all action buttons (insert reference/insert content/save/discard/edit) use consistent styling.

### 开发体验 Developer experience

- **本地调试文档** — 新增 `docs/local-debugging.md`,完整记录 dev profile 搭建、symlink 链接、快捷脚本使用 / **Local debugging guide** — new `docs/local-debugging.md` documenting dev profile setup, symlink linking, and helper scripts.
- **dev profile 快捷脚本** — `~/.dsh/profiles/dev/add-plugin.sh` 和 `rm-plugin.sh` 支持一键添加/移除本地插件 / **Dev profile helper scripts** — one-click add/remove local plugins.

### 修复 Fix

- **按钮高度统一** — 所有 `dshwe-prevbtn` 按钮统一为 height:28px、padding:0 10px / **Unified button height** — all `dshwe-prevbtn` buttons now use height:28px, padding:0 10px.
- **分页按钮圆角统一** — `dshwe-pager-btn` border-radius 从 7px 改为 8px,与其他按钮一致 / **Unified pager border-radius** — `dshwe-pager-btn` border-radius changed from 7px to 8px.

## [v0.5.2] - 2026-08-19

### 单元测试接入 Unit tests

- 引入 **vitest**:新增 `test/format.test.ts`(12 例)与 `test/host.test.ts`(29 例)共 41 例,覆盖路径安全校验、目录列表、分页读取、二进制嗅探、目录树生成与格式化工具;host 内部函数(`resolveRel`/`listDir`/`readLinesPage`/`pageScanLarge`/`sniffBinary`/`buildTreeNodes`/`cfg`)标注 `@internal` 导出供测试断言,不构成公开 API / **vitest** is now wired in: 41 tests across `test/format.test.ts` (12) and `test/host.test.ts` (29) covering path-safety checks, listing, paging, binary sniffing, tree building and formatting; host internals are exported as `@internal` (not public API) for test assertions.
- `npm test` / `npm run test:watch` 脚本与 `vitest.config.ts` 就位 / `test` and `test:watch` scripts plus `vitest.config.ts` in place.

### Host 安全与性能 Security & performance

- **路径安全校验统一化**:新增 `resolveRel(root, rel)` 作为「工作区根目录 + 相对路径」唯一寻址入口,拒绝空根与含 `''/./..` 危险段的 rel,`/dsh-we/api/list|peek|tree` 全部走该校验,杜绝任意路径读取 / **Unified path safety**: new `resolveRel(root, rel)` is the single root+rel resolver rejecting empty roots and dangerous `''/./..` segments; all three `/dsh-we/api/list|peek|tree` routes route through it, closing arbitrary path reads.
- **大文件翻页提速**:新增行起始字节缓存(`lineIndexCache`,最多保留 64 个文件、缓存上限 200 万行),翻页复用已扫描结果而非每页从头重扫 O(n);文件完全扫描后可返回精确行数 / **Faster large-file paging**: a line-start byte-offset cache (`lineIndexCache`, ≤64 files, ≤2M lines) reuses prior scans instead of re-scanning O(n) per page; exact line counts once a file is fully scanned.
- peek 请求体从 `path` 改为 `root` + `rel`(兼容旧 `path` 字段)/ peek now takes `root` + `rel` (legacy `path` still accepted).

### Client

- 格式化工具抽为纯函数模块 `src/client/format.ts`(`fmtSize`/`basename`/`extOf`/`formatTreeBlock`),面板复用并在浏览器端单测 / formatting helpers extracted to pure `src/client/format.ts`, reused by the panel and unit-tested in Node.
- 原生包与动态粘贴版同步重建(`lib/client.js` 等)/ native bundle and paste-in client rebuilt in sync.

## [v0.5.1] - 2026-08-17

### 入口升级 Entry pill

- **会话头部入口改为「功能名称 + 图标」胶囊**,与 DSH 原生 **Session log 下载按钮**同款样式(描边圆角胶囊、名称在左、文件夹图标在右,高亮主题色):会话头部入口从纯图标按钮升级为「工作区文件 / Workspace Files」胶囊,打开面板时胶囊呈激活态 / The session-header entry is now a **feature-name + icon capsule** matching the native **Session log** download button (bordered pill, label left, folder icon right, business-primary active state): the entry reads "工作区文件 / Workspace Files" and lights up while the panel is open.
- 原生包(`src/client/index.tsx` + `lib/client.js`)与动态粘贴版(`dynamic/client.js`)同步更新;新增 `drawer.label` 词典键(zh/en) / Both the native bundle and the dynamic paste-in client were updated in sync; a new `drawer.label` locale key (zh/en) drives the button text.
- 演示页与 GIF 重录:`demo/index.html` 重构为与当前产品一致的模拟(会话头部胶囊入口 + Tab 栏 + 多选操作条 + 目录拖拽目录树 + 分页预览 + 设置页),`demo/preview.gif` 重新录制展示新入口与 M1 特性 / The interactive demo and GIF were rebuilt: `demo/index.html` now mirrors the current product (header pill entry, tabs, selection bar, folder-drag tree text, paginated preview, settings), and `demo/preview.gif` was re-recorded to show the new entry and the M1 read-path features.

## [v0.5.0] - 2026-08-17

### 里程碑 M1 — 读路径体验 Read-path UX

- **多选批量插入** — Shift 点击扩展选择区间、⌘/Ctrl 点击切换选择,选中后底部操作条一键插入:文件 → `[file: 路径]` 引用,目录 → 目录树文本 / **Multi-select & batch insert** — Shift extends the selection range, ⌘/Ctrl toggles; a bottom action bar batch-inserts files as references and folders as compact tree listings.
- **目录拖拽** — 目录行现在也可拖拽:落点处异步生成**限层数(默认 3 层)的紧凑目录树文本**(`name/` + `├──` 树形,噪声目录过滤、200 条上限),拖入输入框内同样拦截替换为树文本 / **Folder drag & drop** — folders are draggable; on drop the client fetches a depth-limited compact tree listing and inserts it, including drops inside the composer.
- **分页全量预览** — 预览不再截断在 60 行 / 200KB:上一页 / 下一页按行翻页(每页行数跟随「预览行数」设置),显示总行数与当前页;「插入内容」对小文件(≤32KB)改为整文件取回 / **Paginated full preview** — prev/next paging through the whole file (page size follows the "preview lines" setting) replaces the 60-line / 200 KB cap; "insert content" fetches the entire ≤32 KB file.

### Host

- `/dsh-we/api/peek` 支持 `offset` / `limit` / `whole`:小文件(≤4MB)整读、行数精确;大文件块扫描定位行区间(行数未知);二进制前 8KB 嗅探 / peek now takes offset/limit/whole; ≤4 MB files read whole for exact line counts, larger files page-scanned in chunks, binary sniffed on the first 8 KB.
- 新增 `/dsh-we/api/tree`:递归收集目录树节点(深度 ≤6、条目预算 ≤200 默认,噪声目录过滤)/ New `/dsh-we/api/tree` route: recursive tree nodes with depth/entry budgets.
- 动态版同步:新增 `ws-tree.tree` RPC;`ws-tree.peek` 支持 offset/limit/whole(动态备用路径无 offset 读取,>8MB 文件走 tooLarge 优雅降级)/ Dynamic host synced: new `ws-tree.tree` RPC; peek supports paging (the paste-in backup path pages within 8 MB, degrades gracefully beyond).

### 修复 Fix

- **构建顺序修复**:`npm run build` 改为 `tsdown && tsc -p tsconfig.build.json`——此前 tsc 先输出 `lib/types` 再被 tsdown 的 clean 清掉,导致包里 `exports.types` 悬空(TS 用户装包后类型引用报错)/ **Build-order fix**: build now runs `tsdown && tsc -p tsconfig.build.json` — previously tsc emitted `lib/types` and tsdown's clean then wiped it, leaving dangling `exports.types` for TS consumers.
- 动态 host:`fs.readText` 返回 string,去掉多余的 TextDecoder 解码(此前抛 "The list argument must be …")/ Dynamic host no longer TextDecoder-decodes `fs.readText` strings (it previously threw).
- 全链路公开链接统一为小写规范域名 `jiyr0119.github.io`(与 GitHub Pages canonical `html_url` 一致)/ All public links normalized to the lowercase canonical `jiyr0119.github.io`.
- **交互式预览已隐藏**:README 移除在线预览链接与 Pages 徽章,Pages 工作流改为仅手动触发;npm homepage 改指 GitHub 仓库 / **Interactive preview hidden**: the online preview link and the Pages badge were removed from the READMEs, the Pages workflow now runs manually only, and the npm homepage points at the GitHub repo.

## [v0.4.0] - 2026-08-17

### 交互重构 Interaction overhaul (popup + file-tree entry)

- 面板从「details 列抽屉」改为**浮动弹窗**:由会话头部(与 session log 同排)的**文件树图标**打开,带淡入/缩放展开动画 / Panel is now a **floating popup** opened by a **file-tree icon** in the session header (beside the session log), with a fade/scale-in animation.
- **弹窗位置实时测量**:位于会话头部底部与输入框(composer)顶部之间,绝不遮挡输入框;窗口缩放、header/composer 布局变化时自动跟随 / **Live-measured position** between the session header and the composer; follows window & layout changes automatically.
- 移除 `sidebar.footer.action` 侧边栏按钮(以空占位注册顶掉旧版原生包残留按钮),唯一入口为会话头部图标 / The sidebar footer button was removed (placeholder registration supersedes the legacy native bundle's button); the session-header icon is the single entry.
- 不再依赖壳的 `layout.openDetails/closeDetails` 与 details 列,避免抢占壳的「工具调用详情」功能 / No longer drives the shell's details column (`layout.openDetails/closeDetails`), so the shell's tool-details panel stays untouched.

### 修复 Fix

- 保留 v0.3.2 的 `webServer.register` 逐条注册修复与 v0.3.1 的 `cordis.patch.yml` 引号修复(原生安装路径) / Kept the v0.3.2 per-route `webServer.register` fix and the v0.3.1 quoted `cordis.patch.yml` fix (native install path).
- `DockBridge` 对 `useInput` 空值守卫,避免输入桥崩溃 / `DockBridge` guards a missing `useInput` prop.
- 弹窗动画尊重 `prefers-reduced-motion` / Popup animation respects `prefers-reduced-motion`.

## [v0.3.2] - 2026-08-17

### 修复 Fix

- **`webServer.register` 传数组导致路由全部静默失效**:真实 `register()` 只接受单个 route,数组被塞进前缀表(key=undefined),`/dsh-we/api/list|peek|config` 全部未注册 → 浏览器 `fetch().json()` 报 `Unexpected end of JSON input`。改为逐条注册(用真实 WebServer 服务验证:三路由全部注册 + list/config/peek 正常)/ `register()` was called with an array, which silently no-oped (routes never registered → empty responses). Now registered one by one and verified against the real WebServer service.

### 交互 Interaction

- 面板改为**右上角 dock 式侧边面板**(对标 dsh-web-ui 右侧面板):贴顶吸边、左边框 + 左阴影、左下圆角;左边缘 6px 拖把可拖宽(280–640px)/ Panel is now a **top-right docked side panel** (dsh-web-ui style): flush to the top-right corner, left edge + shadow, drag handle to resize (280–640px).

## [v0.3.1] - 2026-08-17

### 修复 Fix

- **`cordis.patch.yml` YAML 语法错误**:`name` 的作用域包名未加引号(`@` 不能作为 YAML 裸标量起始字符),导致 `dsh web` 启动解析补丁时报 `bad indentation of a mapping entry` 崩溃。已加引号并对齐官方格式 / Unquoted `@`-scoped package name in `cordis.patch.yml` broke `dsh web` boot; value is now quoted to match the official bundle patches.

## [v0.3.0] - 2026-08-17

### 交互改造 Interaction overhaul (dsh-better-sidebar style)

- 面板**顶部 Tab 栏**(文件 / 设置),点击顶部切换页面 / Top **tab bar** (Files / Settings) at the top of the panel.
- **设置页**逐项开关/下拉,实时生效:隐藏噪声目录、显示文件大小、引用格式(相对/绝对)、预览行数、面板宽度 / **Settings page** with live toggles & selects: hide noise dirs, show sizes, reference format, preview lines, panel width.
- 设置同步进 DSH 设置壳(`设置 → 工作区文件`)/ Settings also mirrored into the DSH Settings shell (Settings → Workspace Explorer).
- Host 新增 `ws-tree.config` RPC(动态版)与 `/dsh-we/api/config` 路由(原生版):噪声目录 / 预览行数可调 / New `ws-tree.config` RPC (dynamic) and `/dsh-we/api/config` route (native): noise dirs / preview lines tunable.
- **原生包同步新交互**:`src/client/index.tsx` 重写为顶部 Tab + 设置页,`lib/index.js` + `lib/client.js` 重建(56KB)/ Native bundle rebuilt with the new interaction.

## [v0.2.0] - 2026-08-17

### 原生化 Native package

- 重构为**原生单包**(仿 dsh-better-sidebar 模板):Host `src/index.ts`(webServer JSON 路由 `/dsh-we/api/list` + `/peek`)+ 浏览器 bundle `src/client/index.tsx`(`dsh.plugin.json` client.main,`__ModuleLoader__` 格式)
- 构建产物:`lib/index.js`(ESM host)+ `lib/client.js`(CJS browser,42KB)+ `lib/types`
- 动态版保留至 `dynamic/host.js` + `dynamic/client.js`(零构建粘贴路径)
- `dsh plugin --profile web add @jiyr0119/dsh-workspace-explorer@latest` 后浏览器面板可挂载(真实 DSH 挂载验证待完成)

## [v0.1.1] - 2026-08-17

### 新增 Added

- GitHub Pages 交互式预览 `demo/index.html`(面板打开时聊天区自动让位)/ Interactive GitHub Pages preview (`demo/index.html`; the chat area yields to the panel when opened).
- 演示 GIF `demo/preview.gif`,内嵌于两份 README / Demo GIF embedded in both READMEs.
- npm 可发布源码包 `@jiyr0119/dsh-workspace-explorer` / npm-publishable source package.
- 原生 DSH 包路线文档 `docs/native-package.md` / Native-package roadmap doc.
- 市场截图素材 `assets/screenshots/` / Storefront screenshot assets.
- 文件名搜索过滤(平铺结果 + 匹配计数)/ Filename search & filter (flat results + match count).
- 文件预览(前 60 行)与小文件内联插入(≤32KB)/ Inline preview (first 60 lines) + content insertion for small files (≤ 32 KB).
- 国际化:zh/en 词典,面板跟随 DSH 界面语言 / i18n: zh/en dictionaries via the DSH locale service, follows the DSH UI language.
- 预览/插入图标 hover 小手光标;面板顶部锚定限高,不遮挡底部输入框 / Pointer cursor on preview/insert icons; panel top-anchored with bounded height so the composer stays visible.
- 演示页支持中英切换 / Demo page language toggle (zh/en).
- `dsh.bundle` 可安装契约(`cordis.patch.yml` + `index.js`)/ `dsh.bundle` installability contract.

### 变更 Changed

- README 改为英文默认 + 中英切换(`README.md` / `README.zh.md`)/ READMEs restructured: English default with a language switch.
- 仓库迁移至 `~/workspaceforme` 根目录 / Repo moved to `~/workspaceforme`.

## [v0.1.0] - 2025-08-14

首个正式版本 / First official release。

### 功能 Features

- 右侧浮层面板展示工作区目录文件树,顶部可切换/添加工作区
  Right-side panel with the workspace file tree; switch or add workspaces from the top bar.
- 目录懒加载展开,自动隐藏 `node_modules` / `.git` / `dist` 等噪声目录
  Lazy-loading directories; noise dirs (`node_modules`, `.git`, `dist`, …) hidden automatically.
- 按扩展名着色的实心文件类型图标(TS / JS / Python / JSON / Markdown / 图片 / 配置 / 脚本等)
  Filled, color-coded file-type icons per extension (TS / JS / Python / JSON / Markdown / image / config / shell, …).
- 点击或拖拽文件,把 `[file: 路径]` 引用插入聊天输入框(拖入输入框内走原生光标插入)
  Click or drag a file to insert a `[file: path]` reference into the composer (native caret insert when dropped inside the textarea).
- 侧边栏底部「文件」开关按钮
  Sidebar footer "Files" toggle button.
- 视觉对齐 DSH 原生 UI:全部使用 `--dsw-alias-*` 设计 token,浅/深色自适应,24px 圆角 + lv3 阴影 + l3 头部分隔线
  Visuals aligned with DSH native UI: built on `--dsw-alias-*` design tokens, light/dark adaptive, 24px radius + lv3 shadow + l3 header rule.

### 修复与边界 Fixes & Edge Cases

- 根目录列表(`rel=''`)不再误报 `bad-rel`
  Root listings (`rel=''`) no longer trip the `bad-rel` validation.
- RPC 参数全部为纯字符串,规避 `host.call` 对非 JSON 值的拒绝
  RPC args are plain strings, avoiding `host.call` rejection of non-JSON values.
- 拖放:输入框内原生插入(光标精确),其他位置追加;拖拽提示尊重 `prefers-reduced-motion`
  Drag & drop: native caret insert inside the composer, append elsewhere; the drag hint respects `prefers-reduced-motion`.
