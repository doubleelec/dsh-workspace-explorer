# Architecture Assessment — dsh-file-pop

## Overall: Governance layer is healthy, code-level architecture has accumulated debt

The Architecture Kit governance (`arch_engine.py check`) reports **ALL CLEAR** — manifests, boundaries, vendored tests, and test index are all consistent. The problem is not structural governance; it is **code-level decomposition and state management** inside `src/client/index.tsx`.

## Quantified Symptoms

| Metric | Value | Concern |
|---|---|---|
| `src/client/index.tsx` lines | 3,205 | Single file holds i18n, config, session registries, geometry, markdown rendering, and Panel |
| Functions/components in index.tsx | 99 | Too many responsibilities in one module |
| Panel component lines | 1,091 | God component |
| Hooks inside Panel | 68 (24 useState, 20 useRef, 19 useEffect, 5 useCallback) | State explosion |
| `eslint-disable exhaustive-deps` | 14 | Dependency arrays manually suppressed — classic stale-closure smell |
| Module-level mutable singletons | 7 (cfg, sessionCwds, open, bridge, activeWorkspaceRoot, sessionsCwdRoot, activeCwd, activeSessionId, fileCache) | Hidden global state, HMR-unsafe, cross-session leakage risk |
| Test environment | Node (no DOM) | Panel/session-switch logic has zero automated coverage |
| Vitest tests | 159 (all pure functions) | No component integration tests |

## Root Cause: Three Architectural Patterns

### 1. Module-level mutable state acting as a global store

Seven separate "variable + listeners Set" pub/sub implementations exist at module scope:

- `cfg` + `cfgListeners` (settings)
- `sessionCwds` + `sessionCwdListeners` (per-session cwd)
- `open` + `openListeners` (drawer open state)
- `bridge` (composer insert bridge)
- `activeWorkspaceRoot` + `rootListeners` (workspace root)
- `sessionsCwdRoot` (fallback root)
- `activeCwd` + `cwdListeners` (current cwd)
- `activeSessionId` + `sessionIdListeners` (current session)
- `fileCache` + `fileCacheRoot` + `fileCachePromise` (file search cache)

**Consequences:**
- Values survive component unmount/remount (HMR, session switch) without cleanup
- React state and module variables are dual sources of truth — event handlers read `activeCwd` directly instead of from props/state
- `apply()` must manually reset all of these on re-compose; any missed reset = stale state
- The cross-session preview carry-over bug (0.15.4→0.15.5) was caused by `previewRef` being a render-time mirror of `preview` state, with `lastEffectSessionIdRef` tracking session identity — three separate representations of "which session is active"

### 2. God component with ref-mirroring-state pattern

`Panel` (1,091 lines, 68 hooks) uses `useRef` to mirror `useState` values:

```tsx
const [preview, setPreview] = useState<...>(null)
const previewRef = useRef(preview)
previewRef.current = preview  // synced on every render
```

This pattern appears 20 times in Panel. The problem: refs are updated during render, so they reflect the *previous* render's state during the current render's effect execution. This is the root cause of the `prevPreview` persistence bug — `prevPreview` was captured at effect start (previous session's preview) but persisted during the next session's cleanup.

**Other ref mirrors:** `tabRef`, `expandedRef`, `filterRef`, `treeScrollRef`, `previewScrollRef`, `sessionIdRef`, `followSessionRootRef`, `lastSessionIdRef`, `lastEffectSessionIdRef`, `expandedRef`, `handledOpenSeqRef`.

### 3. No component-level testing

- Vitest runs in Node environment (no DOM, no React Testing Library)
- 159 tests are pure functions only
- Panel's session-switch restore logic, pending request consumption, and preview persistence have zero automated coverage
- Every regression requires manual verification on 3090/3080/desktop

## Specific Debt Inventory

### Critical (caused recent bugs)
1. **`bucketKey` returns root-based key for null sessionId** — fixed in 0.15.5, but the fallback existed because `getActiveSessionId()` can be null during early load
2. **`tabRef.current` used as session-identity proxy** — fixed in 0.15.5 for two call sites, but `tabRef.current = 'preview'` / `tabRef.current = 'files'` still scattered at 6 call sites (lines 1930, 2076, 2472, 2550)
3. **`persistSessionState` closure captures stale preview** — fixed with `persistPreviewRef`, but the pattern of "capture in effect, persist in cleanup" is fragile

### High (latent risk)
4. **14 `eslint-disable exhaustive-deps`** — each is a potential stale-closure bug waiting for the right trigger
5. **`activeCwd`/`activeSessionId` are module globals read directly in event handlers** — `refPath`, `insertMarker`, `refAt` all read `activeCwd` from module scope instead of from React state/props
6. **`apply()` does not reset module-level state on re-compose** — if DSH re-composes the plugin, `fileCache`, `open`, `bridge` etc. retain stale values
7. **`handleOpenSeqRef` initialized to 0 on every Panel mount** — if Panel unmounts and remounts, the handled sequence resets, causing duplicate preview opens

### Medium (maintainability)
8. **i18n DICTS (160 lines) embedded in index.tsx** — should be `i18n.ts`
9. **SVG icon components (FolderSvg, FileSvg, etc.) in index.tsx** — should be `icons.tsx`
10. **Markdown rendering helpers (renderMdInline, renderMdBlocks, etc.) in index.tsx** — should be `mdRender.tsx`
11. **Host DOM scraping functions (measurePopup, measureFullscreen, pickVisible, etc.)** — should be `hostDom.ts` with a clear contract
12. **`DrawerRoot`, `HeaderAction`, `DockBridge`, `SettingsView` all in index.tsx** — should be separate component files

## Recommended Refactoring Plan

### Phase 1: Extract state into a single store (highest ROI)

Create `src/client/store.ts` consolidating all 7 module-level singletons into one observable store:

```typescript
interface ExplorerStore {
  cfg: WsCfg
  sessionCwds: Map<string, string>
  open: boolean
  bridge: WsBridge | null
  activeWorkspaceRoot: string | null
  sessionsCwdRoot: string | null
  activeCwd: string | null
  activeSessionId: string | null
  fileCache: { root: string | null; files: FlatFile[]; promise: Promise<FlatFile[]> | null }
}
```

Use a simple observable (getSnapshot/subscribe) or React's `useSyncExternalStore`. This eliminates:
- Dual source of truth (React state vs module vars)
- Manual listener management
- HMR state leakage (store resets on module reload)
- The need for `useActiveSessionId`/`useActiveCwd`/`useEffectiveRoot` hooks (they become `useStore(s => s.activeSessionId)`)

**Impact:** Removes ~200 lines of boilerplate, eliminates the entire class of "stale module global" bugs.

### Phase 2: Extract Panel into a state machine

The Panel's 68 hooks manage a complex state machine (file tree + preview + tab + session). Extract the state transitions into a pure reducer:

```typescript
type PanelAction =
  | { type: 'SESSION_CHANGED'; sessionId: string | null }
  | { type: 'ROOT_CHANGED'; root: string }
  | { type: 'OPEN_PREVIEW'; entry: WsEntry }
  | { type: 'CLEAR_PREVIEW' }
  | { type: 'SET_TAB'; tab: PreviewTab }
  | { type: 'PERSIST_STATE' }
  // ...

function panelReducer(state: PanelState, action: PanelAction): PanelState
```

Benefits:
- Session-switch logic becomes a pure function testable without React
- `tabRef`, `previewRef`, `sessionIdRef` etc. become derived from state (no manual sync)
- `persistSessionState` becomes a side effect of the reducer, not a scattered concern

### Phase 3: Eliminate ref-mirroring-state

Replace all `useRef` mirrors with `useSyncExternalStore` or derive from state:
- `tabRef` → derive from `state.tab`
- `previewRef` → derive from `state.preview`
- `expandedRef` → derive from `state.expanded`
- `filterRef` → derive from `state.filter`
- `sessionIdRef` → derive from `state.sessionId`

This eliminates the entire class of "ref is stale during effect" bugs.

### Phase 4: Extract components and helpers

Split `index.tsx` (3,205 lines) into:

```
src/client/
├── index.tsx          (~200 lines: apply() + slot registration)
├── store.ts           (~150 lines: observable store)
├── panelReducer.ts    (~200 lines: pure state machine)
├── Panel.tsx          (~300 lines: component using store + reducer)
├── DrawerRoot.tsx     (~100 lines)
├── HeaderAction.tsx   (~30 lines)
├── DockBridge.tsx     (~40 lines)
├── SettingsView.tsx   (~120 lines)
├── i18n.ts            (~160 lines: DICTS + tr)
├── icons.tsx          (~60 lines: SVG components)
├── mdRender.tsx       (~120 lines: renderMdInline/Blocks)
├── hostDom.ts         (~200 lines: measure*, pickVisible)
├── format.ts          (existing, 385 lines)
├── markdown.ts        (existing, 227 lines)
├── mermaid.ts         (existing, 132 lines)
├── popupLayout.ts     (existing, 152 lines)
├── previewState.ts    (existing, 148 lines)
└── reviewDiff.tsx     (existing, 36 lines)
```

### Phase 5: Add component-level tests

- Switch vitest to jsdom environment (or add a separate config)
- Add `@testing-library/react`
- Write session-switch integration tests (the 3 scenarios that would have caught the carry-over bug)
- Write popup geometry tests with real DOM

### Phase 6: Unify release path

- Delete local `.bat` publish scripts
- Rely solely on GitHub Release → `publish.yml` (OIDC trusted publishing)
- Add a version-bump script that updates package.json, manifest.json, dsh.plugin.json, and lib/client.js version in one command
- Add `npm run publish:alpha` / `npm run publish:latest` scripts that wrap the CI flow

## Migration Strategy

Each phase is independently shippable and testable:

1. **Phase 1 (store)** can be done incrementally — replace one module-level singleton at a time, run tests between each
2. **Phase 2 (reducer)** should be done in one PR — the state machine is tightly coupled
3. **Phase 3 (eliminate refs)** depends on Phase 2
4. **Phase 4 (file split)** is mechanical — can be done file by file
5. **Phase 5 (tests)** should accompany Phase 2-3 to lock in the new behavior
6. **Phase 6 (release)** is independent

## What NOT to change

- Host side (`src/index.ts`) — 517 lines, well-structured, 49 tests, no ref-mirroring
- `format.ts`, `markdown.ts`, `mermaid.ts`, `popupLayout.ts`, `previewState.ts` — already well-extracted
- Governance architecture (architecture.toml, module.toml, tests/governance) — ALL CLEAR
- DSH slot registration pattern (ctx.effect + slots.inject) — correct, just needs tests

## Estimated Impact

- **Bug reduction:** Eliminates the entire class of "stale module global" and "ref-mirroring-state" bugs (responsible for ~6 of the last 10 bugs)
- **Test coverage:** From 0 component tests to ~20 session-switch/preview-restore scenarios
- **File size:** index.tsx from 3,205 → ~200 lines, Panel from 1,091 → ~300 lines
- **eslint-disable count:** 14 → 0 (with proper dependency arrays)
- **Release reliability:** Single path via CI, no local auth issues