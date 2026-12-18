# File Pop — dsh-file-pop

> Self-maintained by [doubleelec](https://github.com/doubleelec) — evolved from
> [Jiyr0119/dsh-workspace-explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) v0.7.1 (MIT).
> npm package: `@doubleelec/dsh-file-pop` (renamed from `@doubleelec/dsh-workspace-explorer` at 0.14.0; plugin id unchanged, existing installs upgrade in place).

[![License](https://img.shields.io/github/license/doubleelec/dsh-file-pop)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/doubleelec/dsh-file-pop)](https://github.com/doubleelec/dsh-file-pop/stargazers)
[![Last commit](https://img.shields.io/github/last-commit/doubleelec/dsh-file-pop)](https://github.com/doubleelec/dsh-file-pop)

<p align="center">
  ⭐ If you find this useful, give it a Star — it makes the maintainer's day &nbsp;·&nbsp; <a href="https://github.com/doubleelec/dsh-file-pop">★ Give a Star</a>
</p>

> **Click a file in the conversation, it pops open right here.** File Pop is a workspace file panel for the DeepSeek Harness Web UI: a “Workspace Files” capsule in the session header opens a floating panel with the current workspace tree — and files you click *anywhere in the session* (including “edited files” cards) land directly in this panel's Preview tab, instead of bouncing you into the right sidebar and back.

DSH's built-in sidebar can open files too — File Pop's edge is that everything happens **without leaving the conversation**: preview, edit, reference-insert and media rendering all live in one popup that remembers where you were, per session.

## Why File Pop

- **Files pop open where you click** — clicking a file (or an “edited files” entry) in the session opens it straight in the popup Preview tab and closes the sidebar tab behind it; no sidebar flash-and-switch, and hovering edited-file cards no longer pops a comparison preview in your face. Turn the takeover off in Settings and the built-in preview resumes untouched.
- **It remembers where you were — per session** — the open tab, the previewed file, expanded folders, tree/preview scroll positions and the search text are all remembered **per session**: switch away and back and you are exactly where you left off; a session with no memory lands on the Files tab, never on an empty preview.
- **Point at anything, in one motion** — click a row to preview, `⏎` (head button) to insert the `@path` reference at the caret, drag files/folders into the composer, Shift/⌘ multi-select batch insert, or just type `@` in the composer to fuzzy-find any file (up to 5000 entries, 10 levels deep) even with the panel closed.
- **Reads like the web** — Markdown renders formatted (headings, tables, task lists…), `mermaid` blocks render on demand with a click, embedded `![images]` load on click behind a framed placeholder, and images/PDF/audio/video preview natively in the browser (streamed through a root-constrained host route, with Range support for big videos). One-click source toggle everywhere; zero-dependency, XSS-safe by construction.
- **Zoom that behaves** — embedded images and Mermaid diagrams zoom to a fullscreen overlay sized to the screen width (click / `Esc` to return); standalone images zoom the same way on click.
- **Edit without leaving** — the preview panel edits in place with external-change detection; writes go straight to disk, and external edits auto-reload the preview (unsaved edits only get a notice).
- **Fullscreen covers the composer** — one click expands over the whole session area (down to 8px above the viewport bottom) for big files and long documents; the branch pill in the header follows your current git branch live.

## 🖥 Screenshots

![Panel](assets/screenshots/panel.png)

![Markdown rendering with embedded images](assets/screenshots/markdown.png)

![Image preview](assets/screenshots/image.png)

![Edit mode](assets/screenshots/edit.png)

## Features

- 📂 **Animated popup** — a **“Workspace Files” capsule button** (feature name + folder icon, same style as the native **Session log** download button) sits in the session header and opens a floating panel with a spring-like fade/scale-in animation; the popup is measured live to sit **between the session header and the composer** (the chat area's right side), so it never covers the input box. **Corner-drag to resize** (width + height, persisted to localStorage, double-click resets)
- 🗂 **Top tab bar** — Files / Preview / Settings; the Settings page tunes behavior live (hide noise dirs, show sizes, reference format) and mirrors into DSH Settings → File Pop
- 🗂 **Lazy-loading tree** — directories load on demand; noise dirs (`node_modules`, `.git`, `dist`, `__pycache__`, …) are hidden automatically
- 🎨 **File-type icons** — filled, color-coded document badges per extension (TS / JS / Python / JSON / Markdown / image / config / shell, …); amber folders that brighten when expanded; the actively previewed file gets a blue dot
- 🖱 **Click to preview** — click a file row (or `Enter` / `Space`) to open it in the Preview tab; the **⏎ button** at the row's head inserts the `@path` reference into the composer (`@` / `i` shortcut works too). The tab, the file and the rendered/source view survive panel close/reopen.
- ⛶ **Fullscreen mode** — the header toggle (next to close) expands the popup over the whole session area for big files / long Markdown; click again to restore, `Esc` exits fullscreen first; the corner handle stays visible — dragging it exits fullscreen and lands back in the normal popup
- 🖱 **Drag & drop** — drop a file into the composer to insert at the caret (fullscreen dashed hint); dropping elsewhere appends to the end. **Folders are draggable too** — dropping a directory inserts a depth-limited compact tree listing
- 🖱 **Multi-select & batch insert** — Shift / ⌘ click to select multiple rows, then insert all of them at once (files → references, folders → tree listings)
- 🗂 **Right-click file operations** — Copy / Cut / Paste / Rename straight from a row's context menu (or `F2`); paste into a folder or the current root, with multi-select support. Conflicting names are refused with a visible message — nothing is overwritten.
- ⌨️ **`@` mention anywhere** — type `@` in the composer to fuzzy-find workspace files (name or path, 50 suggestions, 500-path lexicon highlight) — works even with the panel closed, via sessions-cwd auto-discovery
- 🌓 **Theme-aware** — built entirely on DSH's `--dsw-alias-*` design tokens; adapts to light/dark with a native dialog look (16px radius, lv3 shadow)
- 🔍 **Search & filter** — filter files by name across the whole tree (up to 5000 entries / 10 levels, match count shown)
- 📝 **Markdown rendering** — `.md` / `.mdx` preview rendered by default (headings, bold/italic/strike, code blocks with language tag, quotes, ordered/unordered/task lists, tables, horizontal rules); one-click toggle back to source; oversized paged files fall back to source automatically
- 🌐 **Simple HTML preview** — `.html` / `.htm` / `.xhtml` preview rendered by default in a sandboxed iframe (scripts / same-origin / forms / top navigation all disabled, no extra dependency); one-click toggle back to source; oversized paged files fall back to source automatically
- 📊 **Mermaid diagrams** — `mermaid` code blocks show a Render button; the library (mermaid@10, jsDelivr primary + unpkg fallback) loads on first click only, so the bundle stays +6 KB; `securityLevel: strict`, source fallback on offline/CSP/syntax errors
- ✏️ **Preview tab** — whole-file view (≤ 512 KB in one read, paged beyond that with total lines & current page); insert the reference, or paste the full content for small files (≤ 32 KB)
- 📝 **File editing** — click "Edit" in the preview panel to enter textarea mode; save writes directly to disk with change detection (warns if the file was modified externally)
- 🌐 **i18n** — zh/en dictionaries registered through DSH's locale service; the panel follows the DSH UI language

## Quick Start

### Install from npm

One command installs the full plugin — no build step, no config changes. The npm package ships a native host half (`lib/index.js`, webServer JSON routes `/dsh-we/api/list|peek|tree|config|write`) **and** a browser bundle (`lib/client.js` via `dsh.plugin.json`).

```bash
dsh plugin --profile web add -w @doubleelec/dsh-file-pop@latest
```

(or click the install button in the DSH market). After install, a **“Workspace Files” pill (name + icon)** appears in the session header; restart or hard-refresh the web UI if needed. This is the zero-config, no-build path.

> ℹ️ **pnpm note**: modern pnpm (9/10) refuses to add a dependency at the workspace root (`ERR_PNPM_ADDING_TO_ROOT`), hence the `-w` flag above. Alternative: create `~/.dsh/profiles/web/.npmrc` containing `ignore-workspace-root-check=true`.

> ⚠️ **Common misconception**: a listing alone never auto-installs anything — users still click install. The full UI now appears after install (native bundle — no boot errors).

### Usage

1. Click the **“Workspace Files” pill** (feature name + folder icon) at the top right of the session header, beside the Session log button, to open the popup.
2. Expand directories to browse files; **click a file to preview it**.
3. **Right-click** a file or folder for Copy / Cut / Paste / Rename; right-click empty space to paste into the current folder. Press `F2` on a row to rename it inline.
4. Click the **⏎ button** at a row's head (or drag the file into the composer, or type `@` + filename) to reference it, then send.
5. Use the **Settings** tab at the top of the popup (or DSH Settings → File Pop) to adjust panel behavior.

## Version

Current version **v0.14.0** — renamed to `dsh-file-pop` with takeover-via-own-kind hardening for desktop hosts. See [CHANGELOG.md](./CHANGELOG.md) for release notes.

## Roadmap

Focused on the two lines that actually matter to the product: the **read path** (pointing the model at code) and the **write path** (editing files). Everything else is parked in the backlog below instead of being listed as a peer track.

**Done ✅**

- [x] v0.1 core: right-side file tree, click / drag-to-composer references, DSH native look
- [x] Search & filter across the whole tree; content insertion for small files (≤ 32 KB)
- [x] i18n (zh/en via the DSH locale service, follows the DSH UI language)
- [x] `@` mention source with sessions-cwd auto-discovery + lexicon highlight; unified `@path` reference format
- [x] Demo language toggle, GitHub Pages preview, demo GIF, storefront screenshots
- [x] npm package + `dsh.bundle` contract + awesome-dsh-plugin listing
- [x] Multi-target references: folder drag (compact tree) + multi-select batch insert
- [x] Whole-file preview (≤ 512 KB) with paged fallback for large files
- [x] Preview-first interaction: row click previews, ⏎ shares, `@` / `i` shortcuts
- [x] Markdown rendering (zero-dep, XSS-safe) + source toggle
- [x] In-panel file editing with external-change detection
- [x] Resizable popup with size memory; Preview as a standalone tab
- [x] Mermaid diagrams (CDN lazy-load, click-to-render)
- [x] Preview restore (tab + file + Markdown view)

**Parked backlog** (do when real demand shows up)

- Content search across loaded dirs (host-side grep); recent files / favorites
- Full keyboard navigation; copy path / reveal in the OS file manager
- Virtual scrolling (huge dirs); light/dark theme regression checks; Playwright e2e
- CI (lint + e2e + automated release)

## License

[MIT](./LICENSE)
