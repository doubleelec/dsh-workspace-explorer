# DEV — dsh-file-pop maintainer guide

For users: see [README.md](./README.md) (install from npm, usage, features).
This file is for maintainers: dev loop, local prod install, publishing, internals.

## Environments

Two isolated profiles — edit once, verify in dev, then ship to prod:

|  | Dev | Prod |
|---|---|---|
| Profile | `dev` | `web` |
| URL | http://127.0.0.1:3090 | http://127.0.0.1:3080 |
| Plugin source | symlink → this repo | real copy (decoupled from source) |

The dev profile works **because of the symlink, not because of any script**:
`$env:USERPROFILE\.dsh\profiles\dev\node_modules\@doubleelec\dsh-workspace-explorer`
points at this repo, so `npm run build` + refresh 3090 is the whole dev loop —
no install step, no elevation after the link exists.

## Daily loop

```powershell
# 1) edit src/, then build (lib/ is what DSH actually loads)
npm run build

# 2) refresh 3090 — changes appear instantly (symlink, no reinstall, no restart)

# optional: automated 3090 smoke test (build, start dev profile, open page with
# Edge/Playwright, check the drawer/tabs, capture screenshots, stop dev profile)
npm run test:dev3090

# 3) after testing on 3090, ship to prod (one elevation, no npm publish needed;
#    the script's preflight gate runs first and refuses on dependency/profile
#    version mismatches — see "One-elevation prod install" step 0)
powershell -ExecutionPolicy Bypass -File scripts/setup.ps1

# 4) refresh 3080 — done (restart `dsh web` only if the panel is missing)
```

**Rule of thumb:** 3090 follows the source automatically; 3080 only eats what you
manually install into it — half-baked edits never leak into prod.

## One-elevation prod install

`scripts/setup.ps1` exists for exactly one job: put this repo into the prod
web profile (3080). Run it in an elevated PowerShell; everything needing
elevation happens inside that single session:

0. **Preflight gate** (runs first, fail-closed): every `@deepseek-ai/*` range
   declared in `package.json` must be satisfied by the installed runtime,
   and the web profile root must hold no hoisted `@deepseek-ai/*` copy at a
   differing version. A mismatch (e.g. a hoisted `dsh-tools` 0.1.1 shadowing
   the runtime's 0.2.2) makes DSH refuse startup, so the script aborts
   before touching 3080. `-PreflightOnly` runs just this gate. It also warns
   when the 3090 dev copy differs from the repo (stale test) — but it cannot
   prove you tested on 3090; that step stays yours.
1. `npm run build` (skip with `-SkipBuild`)
2. `dsh plugin --profile web add -w "file://<repo>"` + `dsh plugin --profile web install`
   (a real copy, not a symlink — dev churn stays out of prod)

The script deliberately does **not** touch the dev profile: creating or
repairing the dev symlink is a one-time manual act (see below), not part of
every prod install. Mixing the two is what made the old script pointless —
it re-did dev setup on every prod ship, as if the dev profile's existence
depended on the install script rather than the other way round.

### One-time dev symlink (only when the link is missing/broken)

```powershell
$p = "$env:USERPROFILE\.dsh\profiles\dev\node_modules\@doubleelec\dsh-workspace-explorer"
Remove-Item -Recurse -Force $p   # link/copy only, never the source tree
cmd /c mklink /D "$p" "<repo>"   # needs one admin approval
```

Check it with `(Get-Item $p -Force).Target` — it should print the repo path.
Never run `dsh web --port 3090` for dev: `dsh web` is pinned to the web
profile; dev must use `dsh --profile dev --port 3090`.

### Troubleshooting

- No panel after refresh → check the symlink target (dev) or re-run the setup script (prod).
- Edits not showing → you forgot `npm run build` (the symlink links the directory, it doesn't build).
- Port 3090 busy → `netstat -ano | Select-String ':3090 '` then `taskkill /PID <PID> /F`.
- Starting 3090: `dsh --profile dev --port 3090 --no-open` (flag form; `dsh --profile dev web --port 3090` errors with `too many arguments ... web`, and omitting `--port` does not bind 3090). The dev copy is a symlink to this repo, so a fresh build is served on the next page load — no reinstall needed.
- Automated 3090 smoke test: `npm run test:dev3090`. It captures the signed startup URL from the dev-profile log, opens it with the installed Edge via Playwright, creates a session if needed, opens the drawer, checks the three panel tabs, and writes screenshots/report to `.tmp/dev-3090-e2e/`. It stops the dev server it started, but leaves an already-running 3090 untouched.

## Publishing to npm

**Default dist-tag is `alpha`, not `latest`.** Release verification is a
four-step gate, in order — no step may be skipped or reordered:

1. Verified on the dev profile (3090).
2. Verified on this machine's web profile (3080).
3. Published to the `alpha` dist-tag (`npm publish --tag alpha`).
4. Installed and verified in a remote real environment.

Only after all four pass may the release be promoted to `latest` with
`npm dist-tag add @doubleelec/dsh-file-pop@<version> latest` (explicit
user instruction required). Publishing straight to `latest` exposed every
user to the 0.14.0 reload bug (`duplicate exact route
/dsh-we/api/config`, fixed in 0.14.1) before anyone could catch it.

### Test routing (which profile gate applies)

- **Host-affecting changes** (anything in `src/index.ts`, route/config
  handling, host lifecycle) **must go through 3090 first, then 3080.**
  3090 serves the repo symlink, so a build alone exercises the new host;
  3080 needs `scripts/setup.ps1` + a `dsh web` restart. Never skip 3090
  for these — the host bug class (duplicate routes, takeover kind
  collisions) only surfaces on a real reload.
- **Client-only changes** (no host change: client UI/layout/state,
  `src/client/*`) **may skip 3090** and verify directly on 3080: install
  via `scripts/setup.ps1`, hard-refresh the page (`Ctrl+Shift+R`), done.
  Restarting `dsh web` gains nothing for client-only bundles and only
  interrupts live sessions — do not restart for client-only changes.
- Either way, "verified" means a human saw it work in the page, not
  merely that the bundle hash matches. Installing a bundle is never
  verification, and publishing before that verification defeats the gate.

Daily installs use a local mirror, but **publishing must go to the official
registry** (mirrors are read-only). Never write the official registry as the
default `registry` into `.npmrc` — instead route this scope explicitly: with
`npm config set '@doubleelec:registry' https://registry.npmjs.org/` (user-level,
one time), every `@doubleelec/*` lookup — `view`, `whoami`, `publish` — goes to
the official registry while all other packages keep using the mirror. Verify
with `npm config get '@doubleelec:registry'`; without it, downstream `npm view`
silently reads the stale mirror. Keep passing `--registry` explicitly on
publish anyway as belt-and-suspenders.

**Never ask the user for an OTP / 2FA code.** When the stored token has
expired (`npm whoami` returns 401), the smooth path is a visible
interactive terminal running `npm login` (web auth): the browser opens,
the user signs in / authorizes there, and the new token is written back
to `~/.npmrc` — no OTP is ever typed or collected. If that still fails,
say so and stop; never ask for a code, never run `npm login` from inside
the sandbox (its auth URL is masked and the flow always fails there).
When publishing from inside the DSH sandbox, point the cache at the
repo's `.tmp` (`$env:npm_config_cache = "$PWD/.tmp/npm-cache"` in that
pwsh call) or the user-level cache write is refused by the sandbox.

Reflecting on the two consecutive releases going out, the smoothest path
is to run publish from a **user-visible interactive terminal window**
(second 0.13.3 and 0.13.15 both went this way): `npm publish` prints
npm's web-auth URL, the browser completes authorization, and the same
process continues and publishes. From inside the sandboxed shell the
identical step fails with `EOTP` and the auth URL renders as `***`
(log redaction) — the user cannot open it, and retrying from the
sandbox never succeeds. So: sandbox `npm publish` is not a publish
channel at all; launch the visible window (a one-shot script that
`cd`s to the repo, sets the cache env var, publishes, prints the exit
code, and waits for Enter), tell the user to authorize in the browser,
then poll the registry from the agent side. Propagation observed
(2026-12-14, 0.13.15): the new version appears in `versions` within
minutes, but `dist-tags.latest` lagged several minutes behind; confirm
on the version list first, then the dist-tag, and only then report
done. Do not re-publish while waiting — a duplicate publish attempt
errors on version conflict and tells you nothing new.

```powershell
cd <repo>

# 1) verify identity (stored login; on 401 use the visible npm login
#    window above — never collect an OTP)
npm whoami --registry=https://registry.npmjs.org/

# 2) sync versions (package.json / dsh.plugin.json / manifest.json),
#    finalize CHANGELOG, verify
npm run build
npm run typecheck

# 3) VERIFY first, routed by change kind (see Test routing above):
#    host changes: :3090 then :3080 (install + restart) — both must pass
#    client-only changes: :3080 only (install + hard-refresh, no restart)
#    "verified" = seen working in the page, never just bundle-installed

# 4) publish to `alpha` (default dist-tag), never straight to `latest`
npm publish --tag alpha --registry=https://registry.npmjs.org/
#    ... install + verify in a remote real environment, then promote:
# npm dist-tag add @doubleelec/dsh-file-pop@<version> latest --registry=https://registry.npmjs.org/

# 5) verify propagation, then tag the source
#    (versions list first, then dist-tags.latest; allow several minutes)
npm view @doubleelec/dsh-workspace-explorer versions --json --registry=https://registry.npmjs.org/ --prefer-online
npm view @doubleelec/dsh-workspace-explorer dist-tags.latest --registry=https://registry.npmjs.org/ --prefer-online
git tag v0.13.15
git push origin v0.13.15
```

Notes: version numbers stay in sync across `package.json` / `dsh.plugin.json` /
`manifest.json` (+ CHANGELOG). Package contents: `lib/` + `dsh.plugin.json` +
`manifest.json` + scripts/docs (see `files` in `package.json`). A bad publish
can be undone within 72h:
`npm unpublish @doubleelec/dsh-workspace-explorer@<version> --registry=https://registry.npmjs.org/`.

## Project structure

```
dsh-workspace-explorer/
├── README.md             # User docs (install from npm, usage, features)
├── DEV.md                # This file — maintainer guide
├── LICENSE               # MIT
├── CHANGELOG.md          # Release notes
├── manifest.json         # Plugin metadata
├── package.json          # npm package (@doubleelec/dsh-workspace-explorer)
├── scripts/
│   └── setup.ps1         # One-elevation prod install (3080 only)
├── demo/
│   ├── index.html        # Interactive mock preview (GitHub Pages)
│   └── preview.gif       # Demo animation (README)
├── .github/
│   └── workflows/
│       └── pages.yml     # Deploy demo/ to GitHub Pages (manual; preview hidden)
├── src/
│   ├── index.ts          # Native host half: webServer JSON routes (/dsh-we/api/*)
│   └── client/
│       ├── index.tsx     # Native client half: popup + tree + preview + drag & drop
│       ├── markdown.ts   # Zero-dep Markdown parser/renderer (XSS-safe)
│       ├── html.ts       # HTML file detection (sandboxed iframe render)
│       ├── mermaid.ts    # Mermaid CDN lazy-loader
│       ├── previewState.ts # Preview restore state (tab + file + MD/HTML view)
│       ├── format.ts     # Pure formatting helpers
│       └── popupLayout.ts# Popup geometry math (unit-tested)
├── test/                 # vitest suites (format / host / popupLayout / markdown / mermaid / previewState)
└── lib/                  # Built artifacts (lib/index.js + lib/client.js)
```

## Implementation notes

| Capability | Mechanism |
|---|---|
| Directory listing | Host `fs` via `resolveRel`-guarded root+rel (`/dsh-we/api/list`), directories first, 400-entry cap |
| File peek | Whole read ≤ 512 KB, paged scan with line-offset cache beyond (`/dsh-we/api/peek`); binary sniffed, ≤ 32 KB inlinable |
| Tree / search index | Depth/budget-limited recursion (`/dsh-we/api/tree`, up to 10 levels / 5000 entries) |
| File write | `/dsh-we/api/write` with size-based external-change detection |
| Host→Client RPC | Same-origin `fetch POST /dsh-we/api/*` (path-confined, no arbitrary-path reads) |
| Popup | `shell.overlay` slot (`useWorkspaces` / `useSessions`), position measured between session header & composer; corner resize with localStorage memory (stays visible in fullscreen — first real drag exits fullscreen); double-click resets |
| Toggle button | `conversation.session.header.utilities` slot (“Workspace Files” pill: name + icon) |
| Composer write | `conversation.input.dock` → `inputActions.setDraft`, with `conversation.input` service fallback |
| `@` mention | `inputTriggers.registerSource` (fuzzy candidates + lexicon highlight), root auto-discovered from sessions cwd |
| Drag & drop | HTML5 DnD; native caret insert in the textarea, append elsewhere |
| Markdown | Hand-written parser → React elements (no `innerHTML`); source toggle; paged fallback |
| HTML | `isHtmlFile` (ext check) → `<iframe sandbox="" srcDoc>` static render, no sanitizer dep; source toggle with module-level view memory; paged fallback |
| Mermaid | CDN lazy-load (jsDelivr + unpkg fallback), `securityLevel: strict`, click-to-render per block |
| Preview restore | Module-level memory (tab + file ref + MD/HTML view), same-root only; mermaid stays unrendered |
| Theming / i18n | `--dsw-alias-*` CSS variables (light/dark); zh/en via the DSH locale service |

### Hard-won lessons (native packaging)

- **Quoted scoped names in YAML** — `cordis.patch.yml` must quote `'@doubleelec/dsh-workspace-explorer'`; a bare `@` crashes `dsh web` boot (`bad indentation of a mapping entry`).
- **One route per `register()` call** — passing an array silently registers nothing (routes end up under key `undefined`); call `webServer.register` once per route.
- **Supersede stale entries** — when an entry point moves (e.g. sidebar button → header pill), register an empty placeholder on the old slot so the legacy button disappears.
- **Bundle id = npm name** — the client bundle `id` must equal the package name including scope, or the panel never mounts (platform keys modules by name).
- **Toolchain: tsdown ^0.22 + lightningcss** — tsdown 0.6.x is incompatible with rolldown (`transformPlugin` FATAL). Platform modules (`react`, `react-dom`, `@deepseek-ai/cordis`, `dsh-client-*`) stay external; CSS Modules inline via lightningcss.
- **rc version families matter** — `dsh-client-*` / `dsh-host-webserver` / `dsh-invariants` must be a mutually compatible rc family; mixing rc.1 with rc.6 breaks installs (`dsh-paths` E404).
