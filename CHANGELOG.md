# Changelog

## [Unreleased]

## [0.16.0] - 2026-12-19

- **右键文件操作** — 文件树新增右键菜单：复制/剪切/粘贴/改名（行内编辑）/删除（确认后执行，支持多选与目录递归）；粘贴落到右键所在目录（空白处落当前根目录），支持多选与跨目录移动。宿主新增 `rename`/`copy`/`move`/`delete` 路由，统一根约束、同名拒绝、拒绝目录自嵌套，操作前全量预检。/ Right-click file operations: copy/cut/paste/rename (inline editing)/delete (confirmed, multi-select and recursive) from the tree context menu; paste into the right-clicked folder (or current root on empty space), with multi-select and cross-folder moves. New host `rename`/`copy`/`move`/`delete` routes share root confinement, refuse existing names and self-nesting, and preflight every source before any write.

## [0.15.5] - 2026-12-17

- **跨会话预览 carry-over 修复** — 根因有二:① `bucketKey` 在会话 id 为空时退回到根目录键,导致不同会话共用同一个桶,预览状态(页签/文件/浏览位置)被 carry-over;改为未知会话 id 直接返回 null,所有 get/save 函数在 sessionId 为空时返回默认值/空操作,不落桶。② 会话切换时 `persistSessionState` 持久化的是上一会话的预览(0.15.4 的 `prevPreview` 在 effect 启动时捕获,此时状态尚未更新);改为 `persistPreviewRef` 仅在同会话渲染时更新,会话切换那次渲染保留旧预览供 cleanup 持久化。③ 根目录 effect 的 pending/restore 分支 guard 从 `tabRef.current` 改为 `getSavedTab(sessionId, root)`,避免异步 ref 导致 pending 被错误消费。/ Cross-session preview carry-over fix: bucketKey returns null for unknown session ids (no shared root bucket); persistPreviewRef tracks the current session's preview for correct persistence on session switch; pending/restore guards use the target session's saved tab instead of the async tabRef.

## [0.15.4] - 2026-12-16

- **新会话胶囊 + 预览残留修复** — 在空白/新会话 hero 阶段右侧额外注册一枚「工作区文件」胶囊，解决新会话里 utilities 被隐藏导致胶囊不显示的问题；会话切换时丢弃内存中的上一会话预览，回到新会话自己的记忆或清空，避免旧预览残留。/ New-session pill + preview-stale fix: add a workspace-file pill on the hero (blank/new session) utility slot so it shows even when utilities are hidden; on session switch, drop the previous session's in-memory preview so stale previews no longer bleed into the new session.

## [0.15.3] - 2026-12-16

- **md 内嵌图自动加载 + 裸 SVG + Mermaid 视口渲染** — 相对路径图片与裸 `<svg>` 块、Mermaid 图表挂载/滚入视口即自动渲染，裸 SVG 清洗后注入（剥 script/foreignObject、on*、javascript:）；失败仍留重试。移除“隐藏图片”按钮 / Auto-load embedded images, render bare inline SVG blocks (sanitized), and auto-render Mermaid on viewport entry; drop the Hide-image button.

## [0.15.2] - 2026-12-16

- **按桌面宿主契约让位系统标题栏** — 桌面根元素带 `data-windows-titlebar` 与 `--dsh-windows-titlebar-height`（与 dockkit 浮窗同款契约）。普通弹窗与全屏的顶部现在都以该标题栏高度为下限（全屏此前写死 `top=0` 必然压住系统按钮），测不到才回落 header 顶 / 0；Web 无此属性行为不变 / Follows the desktop titlebar contract (`data-windows-titlebar` + `--dsh-windows-titlebar-height`, same as dockkit floats): both ordinary and fullscreen tops now yield to the titlebar height instead of covering the system window buttons; unreadable properties fall back as before.

## [0.15.1] - 2026-12-16

- **小窗顶部统一公式（Web 与桌面同享）** — 固定视口顶锚点在桌面宿主上压住了系统窗口按钮（最小化 / 最大化 / 关闭同行）。改为顶部取会话 header 顶边 `max(8, header.top)`：Web 上 header 本就在顶附近行为不变，桌面上自动让到系统标题栏下沿，不再特判宿主 / Unified popup top for web and desktop: instead of a fixed viewport-top anchor (which collided with the desktop system window buttons), the top is now `max(8, header.top)` — unchanged on web, automatically below the system titlebar on desktop, with no host detection.

## [0.15.0] - 2026-12-16

- **同步桌面端已验证接管修复** — 桌面 profile 实测通过的 7 处修复回灌仓库源码：Host 路由中途失败回滚已注册路由；接管改走插件私有 kind（`dshwe-file`/`dshwe-changes-review`）+ extension 档，不再与内置 `text` 抢同名 kind（桌面宿主 fallback 档拒绝共存）；侧栏隐藏改按 tab 身份（providerId/ownerId）判断且非自己时恢复整列；工作区外文件（absolute 地址、`../` 出圈）拆父目录转交弹窗预览；Panel 根目录跟随开关（显式打开停跟随、切会话重置）；转交消费先切页签、真打开才标已处理；根比较归一化 + 剥 `/C:/` 前导斜杠防双盘符 / Backported seven desktop-verified takeover fixes: host-route rollback on midway failure; plugin-private takeover kinds (`dshwe-file`/`dshwe-changes-review`) at extension band instead of grabbing builtin `text`; sidebar hiding by tab identity with restore; out-of-workspace handoff via absolute addresses and `../` normalization; panel root follow-switch (explicit opens stop following, session switch resets); consume ordering (preview tab first, mark handled only on real open); normalized root comparison and leading-slash drive stripping.

## [0.14.1] - 2026-12-15

- **修复插件重载时路由残留致启用失败** — 宿主端 `webServer.register()` 返回的 disposer 原先被丢弃、也没用 `ctx.effect` 包起来，插件重组/重载时旧路由还留在表里，新一次 `apply()` 注册第一条 `/dsh-we/api/config` 即撞 `duplicate exact route`、整个插件启用失败。改为 `ctx.effect` 持有全部 disposer，重组先删旧路由再注册；回归测试锁「清理后可再次 apply」 / Fixed stale-route collision on reload: host route disposers from `webServer.register()` were dropped instead of being held in `ctx.effect`, so after a reload/recompose the old routes lingered and the next `apply()` died on `duplicate exact route` for `/dsh-we/api/config`. Registration is now wrapped in `ctx.effect` and releases every disposer on unload.

## [0.14.0] - 2026-12-15

- **改名 File Pop（`@doubleelec/dsh-file-pop`）** — 原名与上游同名插件在市场搜索里撞车、默认排不上；查重后 npm/GitHub 均空缺的 `dsh-file-pop` 上位（deck/lock 系均已被占用）。包名与展示名切换，插件 id 保持 `elec-workspace-explorer` 不变，已装用户原地升级；setup 脚本同步改名并带旧目录迁移清理。README 与市场介绍同步重写为真实优势，截图换成当前界面 / Renamed to File Pop (`@doubleelec/dsh-file-pop`): the old name collided with the upstream plugin in store search. Name was checked free on npm and GitHub (deck/lock variants are taken). Package and display names switch; plugin id stays `elec-workspace-explorer` so existing installs upgrade in place. Store listing and README rewritten around current strengths with fresh screenshots.

## [0.13.17] - 2026-12-15

- **接管改走自有 kind 直注册** — 不再抢注内置 `text`/`changes-review` kind：桌面宿主把 `text` 注册为 fallback 档（与任何档都不共存），抢注无论先后必有一方抛错、插件跟着挂。改为直接以插件自有 kind（`dshwe-text`/`dshwe-changes-review`）+ extension 档注册，选型照样压过内置，注册失败只降级不拖垮主体 / Takeover now registers plugin-owned kinds directly instead of grabbing the builtin `text`/`changes-review` kinds, whose band varies by host (fallback on desktop, coexisting with nothing — grabbing it threw whichever side registered second). Extension-band ranking still wins selection; residual failures degrade instead of aborting the plugin.

## [0.13.16] - 2026-12-15

- **修复桌面版接管注册抛错拖死插件** — 桌面宿主把 `text` 注册为 fallback 档时与任何档都不共存，插件抢注原 kind 直接抛错、整个 apply 中断（设置页和气泡一起消失）。改为注册容错：先试原 kind，撞墙退自有 kind（`dshwe-text`/`dshwe-changes-review`，pattern/canOpen 不变）继续接管；再失败只降级为无接管，插件主体不受牵连 / Desktop takeover registration no longer kills the plugin: where the desktop host holds `text` as a fallback (coexists with nothing), registration now falls back to plugin-owned kinds and any residual failure degrades to no-takeover instead of aborting the whole apply — settings page and header pill stay alive.

## [0.13.15] - 2026-12-14

- **修复文档滚动恢复写错容器** — 0.13.14 把恢复滚动写到了外层预览页签（`overflow:hidden`，不可滚），内层 md/pre 才是真正的滚动容器；改为对内层容器定位，手动打开新文件时清零待恢复值避免串扰 / Preview scroll restore targeted the non-scrollable outer tab (`overflow:hidden`) instead of the inner md/pre scroll hosts; it now scrolls the inner container, and manually opening a file clears any pending restore so positions never leak across files.

## [0.13.14] - 2026-12-14

- **记住文件浏览位置（按会话）** — 目录展开状态、文件树滚动位置、预览正文滚动位置、搜索词跟预览记忆同桶按会话保存：切走会话再切回，文件夹树展开到哪、滚到哪、搜索框里有什么都原样恢复；没记忆的会话仍默认文件夹页 / Browse position is remembered per session alongside the preview memory: expanded folders, file-tree and preview scroll positions, and the search text all restore when you return to that session.

## [0.13.13] - 2026-12-14

- **预览记忆按会话隔离** — 页签与预览文件改为按会话分桶保存（会话未知退根目录桶）：同会话再切回来恢复其预览；没记忆的会话默认落在文件夹页；恢复文件已不存在时清记忆并回文件夹页，不再串会话显空预览 / Preview memory is now per-session (falling back to a root-keyed bucket when the session id is unknown): returning to a session restores its preview, sessions without memory land on the Files tab, and a vanished restored file clears the entry and falls back to Files instead of surfacing an empty preview.

## [0.13.12] - 2026-12-11

- **修复 Mermaid 放大乱套** — 0.13.11 克隆时用正则删掉 SVG 内部全部内联 `style=`，而 mermaid 节点定位与 label 排版全靠内联样式，放大后图当场错乱。改为整段 outerHTML 原样克隆（样式与根宽高全保留），放大层只以 CSS `max-width:100%` 与预览区同一套规则限宽，不碰图内部结构；回归测试锁定「克隆后 style 计数不变」 / Fixed scrambled Mermaid zoom: 0.13.11 stripped every inline `style=` from the cloned SVG, but Mermaid's node placement and label layout live in those inline styles. The zoom now clones the full outerHTML untouched (styles and root size preserved) and the overlay only caps width via the same CSS fit rule as the inline preview; a regression test locks in style preservation.

## [0.13.11] - 2026-12-11

- **修复单图与 Mermaid 放大尺寸** — 独立图片单击直接进按屏宽放大的覆盖层（新标签页改 Ctrl/中键点击，单击/双击不再互相抢触发）、覆盖层图片容器改为撑满可用宽度；Mermaid 克隆剥掉固定宽高属性只留 viewBox 按屏宽放大（原先画布变大、图按原始像素反而显小），图面补放大光标并可直接点图进放大层 / Fixed standalone-image and Mermaid zoom sizing: a single click now opens the viewport-width overlay (new tab moves to Ctrl/middle click, so single/double clicks no longer race) and the overlay image wrapper fills the available width; Mermaid clones drop their fixed width/height (viewBox only) so they scale to screen width instead of staying tiny on a bigger canvas, and the diagram surface gains a zoom-in cursor and click-to-zoom.

## [0.13.10] - 2026-12-11

- **放大行为统一到按屏宽** — 独立图片文件双击不再按原图自然尺寸溢出滚动，改走与 md 内嵌图、Mermaid 共用的全屏放大层（按视口宽度铺满、超高纵向滚动、点/Esc 关闭）；md 放大去掉 1200px 宽度上限 / Zoom sizing unified to viewport width: standalone images no longer overflow at native size on double-click — they open the shared fullscreen overlay (viewport-width, vertical scroll, click/Esc to close) used by embedded images and Mermaid; the embedded-image 1200px width cap is removed.

## [0.13.9] - 2026-12-11

- **修复放大层点不动** — 0.13.8 的窗口级 click 捕获拦截会吞掉 React 委托到根容器的点击，本层自己的关闭回调收不到（光标是放大镜但点击无效）。去掉 click 拦截，只保留 pointerdown/Esc 拦截：关弹窗的逻辑只听 pointerdown，放行 click 不会重新关窗 / The zoom overlay's window-level click trap swallowed React's root-delegated clicks, so its own close handler never fired (zoom-out cursor, dead clicks). The click trap is gone; pointerdown/Esc traps remain, which is all the drawer-close logic listens to.

## [0.13.8] - 2026-12-11

- **修复放大关闭连带关窗** — 放大层在捕获阶段拦下 pointerdown/click 与 Esc,关闭放大不再触发弹窗的「点外部关闭」;放大图片改为按宽度限制(与图片文件预览一致,超高滚动查看);放大前恢复记忆钉在当前 md 上 / Closing the zoom overlay no longer closes the explorer popup (pointerdown/click/Esc are trapped in the capture phase); zoomed images are width-limited like the file preview, and the restore memory stays pinned to the md being viewed.

## [0.13.7] - 2026-12-11

- **内嵌图路径与一键放大** — 图片占位框直接显示解析后的原图路径（替代文本收进悬停提示）；内嵌图片（点图或「放大图片」）与 Mermaid 图表（「放大」）均可全屏放大查看,Esc 或点任意处关闭,SVG 矢量放大不糊 / Embedded-image frames now show the resolved source path (alt text moves to the hover title); embedded images and Mermaid diagrams open a fullscreen zoom view (Esc or click to close), with SVG staying crisp.

## [0.13.6] - 2026-12-11

- **Markdown 内嵌图片** — `![alt](path)` 在渲染视图中显示为边框占位条（同 Mermaid 块样式）,点「渲染图片」才经媒体路由加载（相对路径以 md 所在目录为基）;越界/不支持类型回退纯文本 alt,可隐藏/重试 / Embedded Markdown images render as framed placeholders (like Mermaid blocks); “Render image” loads them via the media route (relative paths resolve against the md file's directory); unresolvable refs fall back to plain alt text, with hide/retry.

## [0.13.5] - 2026-12-11

- **图片可放大看原图** — 双击在「适应宽度」与「原图尺寸」之间切换（原尺寸由外层滚动条承接），单击在新标签页打开原图；不引任何缩放库 / Images can be inspected at native size: double-click toggles fit/original (original size scrolls in the wrapper), single-click opens the original in a new tab; no zoom library added.

## [0.13.4] - 2026-12-11

- **预览页头显示相对路径** — 页头从文件名改为相对工作区根目录的路径,悬停提示显示绝对路径;右侧栏正文、Review 对比页、弹窗预览页三处同步 / Preview headers now show the workspace-relative path with the absolute path on hover, across the sidebar body, review comparison, and popup preview.

## [0.13.3] - 2026-12-11

- **大视频流式播放** — media 路由去掉 64MB 硬上限,改为流式分块传输(整文件与每个 Range 段都不再整份进内存),大文件也能读时长、seek、播放 / Media route now streams in chunks instead of buffering whole files, and the 64MB hard cap is gone — large videos can read duration, seek, and play.

## [0.13.2] - 2026-12-11

- **视频支持 Range** — 媒体路由支持 HTTP Range(206)与 `Accept-Ranges: bytes`,音视频控件可读时长、seek、播放在 moov 在尾部的文件上 / Media route supports HTTP Range (206) and `Accept-Ranges: bytes`, so audio/video controls can read duration, seek, and play files whose moov atom is at the end.

## [0.13.1] - 2026-12-11

- **媒体文件预览** — 接管后图片/PDF/音频/视频在弹窗预览页用浏览器原生元素直接渲染（宿主新增受限 `api/media` 路由：根目录约束 + 扩展名白名单 + 64MB 上限），其余二进制仍只提示引用 / Images, PDFs, audio and video now render natively in the popup preview via a restricted host media route; other binaries stay reference-only.

## [0.13.0] - 2026-12-11

- **接管内置 kind** — 以 extension 档接管内置 `text` / `changes-review` kind，正文首帧零渲染，转交关标签并收起整列；开关关闭时内置定义自动恢复 / Extension-band takeover of the built-in `text`/`changes-review` kinds with zero-render first frames; the built-ins resume when the toggle is off.

## [0.12.x] - 2026-12-11

- **文件接管** — 点击文件（含已修改文件）经宿主选型后直达弹窗「预览」页，关掉侧边栏标签并收起整列；转交时整列先隐藏、展开瞬间由 Observer 拦截，接管时不弹悬停对比；转交不可达时保留侧边栏正文兜底 / File takeover lands in the popup Preview tab, closes the sidebar tab, and suppresses the hover comparison.
- **已修改文件** — 点具体文件（`params.index`）或单文件轮次直达文件本身，多文件点标题仍看对比 / Changed files open the file directly.
- **全屏覆盖输入框** — 最大化盖到视口底（留 8px），全屏期间不可打字 / Fullscreen covers the composer.
- **分支胶囊** — 头部显示「当前分支：xxx」（游离 HEAD 显示短 SHA，无仓库回退原标题），3 秒轮询跟随切换，纯读 `.git/HEAD` / Capsule shows the current git branch.

## [0.11.0] - 2026-12-11

- 接管默认文件打开（可关）；行号跳转定位；文件外部变更自动重载（编辑未保存只提醒）/ Takeover, line navigation, auto-reload on external change.

## [0.10.x] - 2026-10

- DSH 0.2.0-rc.2 兼容（空 props 改走 sessions 服务）、光标插入引用、HTML 沙箱预览、全屏拖拽退出 / DSH 0.2 compat, caret insert, sandboxed HTML preview.
- Mermaid 原位渲染与尺寸修复、默认看全貌；保存后预览即时刷新；拒绝反斜杠路径穿越 / Mermaid fixes; backslash traversal rejected.

## [0.9.x] - 2026-09

- Mermaid 按需渲染、预览状态恢复、设置页版本号、字体缩放、前端噪声过滤、确定性构建 / Mermaid on demand, preview restore, font zoom, deterministic builds.
- 安装脚本加固（删旧装新 + 校验 + 回滚）；文档合一。

## [0.8.0] - 2026-09-15

- 独立版本线（去 `-fork`）；全屏模式（罩会话区）/ Independent version line; fullscreen over the message column.

## [0.7.1-fork.3] - 2026-09-12

- 删除动态粘贴版，只留原生单包；行点击预览、Markdown 渲染、键盘快捷键 / Native package only; row-click preview, Markdown rendering.

## [0.6.x] - 2026-08

- 写路径：预览面板、文件编辑、`/dsh-we/api/write` 路由；`@` 自动发现工作区、统一引用格式 / Write path: editing + write route; unified `@` references.

## [0.5.x] - 2026-08

- 读路径：分页全量预览、多选批量插入、目录拖拽成树文本、`/dsh-we/api/tree` 路由。
- 路径安全校验统一（`resolveRel`）、大文件行缓存提速、vitest 接入、头部胶囊入口。

## [0.4.0–0.3.x] - 2026-08

- 浮动弹窗 + 实时测量定位；顶部 Tab 栏 + 设置页；`webServer.register` 逐条注册与 `cordis.patch.yml` 引号修复。

## [0.2.0–0.1.x] - 2025-08–2026-08

- 原生单包（host 路由 + 浏览器 bundle）；文件树、预览/插入、搜索、i18n、演示页与 GIF。
