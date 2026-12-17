# Spec: Client Refactoring — State Management, Component Decomposition, and Test Coverage

## Problem Statement

The browser client (`src/client/index.tsx`, 3,205 lines) has accumulated architectural debt that repeatedly causes bugs:

1. **Seven module-level mutable singletons** (`cfg`, `sessionCwds`, `open`, `bridge`, `activeWorkspaceRoot`, `sessionsCwdRoot`, `activeCwd`, `activeSessionId`, `fileCache`) act as hidden global state. They survive component unmount/remount without cleanup, are read directly in event handlers instead of from React state/props, and are not reset on `apply()` re-compose. This is the root cause of the cross-session preview carry-over bug (0.15.4→0.15.5, two rounds to fix).

2. **The `Panel` component (1,091 lines, 68 hooks) uses `useRef` to mirror `useState` values** (20 ref mirrors). Refs are updated during render but reflect the *previous* render's state during effect execution, causing stale-closure bugs. 14 `eslint-disable exhaustive-deps` comments mark known (but unverified) stale-closure risks.

3. **No component-level testing.** Vitest runs in Node (no DOM, no React Testing Library). All 159 tests are pure functions. Session-switch restore logic, pending request consumption, and preview persistence have zero automated coverage. Every regression requires manual verification on 3090/3080/desktop.

4. **Single-file architecture.** i18n dictionaries, SVG icons, markdown renderers, host DOM scraping, and 6 component definitions all live in `index.tsx`. Normal code review cannot hold 3,200 lines in working memory.

## Solution

Refactor the client into a layered architecture:

1. **Single observable store** (`store.ts`) consolidating all 7 module-level singletons. React components consume via `useSyncExternalStore`. Eliminates dual source of truth and HMR state leakage.

2. **Panel state machine** (`panelReducer.ts`) as a pure reducer. All session-switch, preview-restore, and persistence logic becomes testable pure functions. Eliminates ref-mirroring-state pattern.

3. **Component decomposition** — split `index.tsx` into ~12 focused modules following existing seams (`format.ts`, `markdown.ts`, etc. already prove this pattern works).

4. **Component-level tests** — switch to jsdom, add React Testing Library, write session-switch integration tests that would have caught the carry-over bug.

## User Stories

1. As a maintainer, I want all client state in a single observable store, so that HMR and re-compose don't leave stale values.
2. As a maintainer, I want Panel's session-switch logic as a pure reducer, so that I can test it without rendering React.
3. As a maintainer, I want `index.tsx` under 300 lines, so that code review is feasible.
4. As a maintainer, I want session-switch integration tests, so that carry-over regressions are caught automatically.
5. As a maintainer, I want zero `eslint-disable exhaustive-deps`, so that dependency arrays are honest.
6. As a user, I want switching sessions to never show the previous session's preview, so that I don't accidentally act on stale content.
7. As a user, I want the drawer to open reliably on new/blank sessions, so that I can browse files immediately.
8. As a maintainer, I want a single release path (CI only), so that local auth issues don't block releases.

## Implementation Decisions

### Phase 1: Observable Store (`src/client/store.ts`)

Consolidate 7 module-level singletons into one store:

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

- Use `useSyncExternalStore` for React consumption
- `apply()` resets store on re-compose (fixes HMR leakage)
- Event handlers read from store via `getStore()` instead of module globals
- Migrate one singleton at a time, run tests between each
- `useActiveSessionId`, `useActiveCwd`, `useEffectiveRoot` become `useStore(s => s.activeSessionId)` etc.

### Phase 2: Panel State Machine (`src/client/panelReducer.ts`)

Extract Panel's 68 hooks into a pure reducer:

```typescript
type PanelState = {
  sessionId: string | null
  root: string | null
  dirs: Record<string, DirState>
  expanded: Record<string, boolean>
  filter: string
  preview: PreviewState | null
  selected: Set<string>
  selAnchor: string | null
  tab: PreviewTab
  browse: SavedBrowseState
  // ...
}

type PanelAction =
  | { type: 'SESSION_CHANGED'; sessionId: string | null }
  | { type: 'ROOT_CHANGED'; root: string }
  | { type: 'OPEN_PREVIEW'; entry: WsEntry }
  | { type: 'CLEAR_PREVIEW' }
  | { type: 'SET_TAB'; tab: PreviewTab }
  | { type: 'PERSIST_STATE' }
  // ...
```

- Session-switch restore logic becomes a pure function
- `persistSessionState` becomes a side effect triggered by the reducer
- `tabRef`, `previewRef`, `sessionIdRef` etc. become derived from state (no manual sync)
- `handledOpenSeqRef` moves into state

### Phase 3: Eliminate Ref-Mirroring

Replace all `useRef` mirrors with derived state or `useSyncExternalStore`:
- `tabRef` → derive from `state.tab`
- `previewRef` → derive from `state.preview`
- `expandedRef` → derive from `state.expanded`
- `filterRef` → derive from `state.filter`
- `sessionIdRef` → derive from `state.sessionId`
- `followSessionRootRef` → derive from `state.followSessionRoot`

### Phase 4: Component Decomposition

Split `index.tsx` (3,205 lines) into focused modules:

| New File | Content | Est. Lines |
|---|---|---|
| `store.ts` | Observable store (Phase 1) | ~150 |
| `panelReducer.ts` | Panel state machine (Phase 2) | ~250 |
| `Panel.tsx` | Panel component (uses store + reducer) | ~300 |
| `DrawerRoot.tsx` | Drawer overlay + animation | ~100 |
| `HeaderAction.tsx` | Header pill button | ~30 |
| `DockBridge.tsx` | Composer bridge | ~40 |
| `SettingsView.tsx` | Settings tab content | ~120 |
| `i18n.ts` | DICTS + tr function | ~160 |
| `icons.tsx` | SVG icon components | ~60 |
| `mdRender.tsx` | Markdown rendering helpers | ~120 |
| `hostDom.ts` | measurePopup, measureFullscreen, pickVisible | ~200 |
| `index.tsx` | apply() + slot registration only | ~200 |

### Phase 5: Component-Level Tests

- Switch vitest to jsdom environment (or add separate config)
- Add `@testing-library/react`
- Write session-switch integration tests:
  1. Session A preview → switch to B → B shows no preview (or B's saved preview)
  2. Pending open request consumed only when target session has saved tab
  3. External file preview preserved within same session, cleared on session switch
  4. Browse state (expanded dirs, scroll, filter) restored per session
- Write popup geometry tests with real DOM

### Phase 6: Unify Release Path

- Delete local `.bat` publish scripts
- Rely solely on GitHub Release → `publish.yml` (OIDC trusted publishing)
- Add version-bump script (updates package.json, manifest.json, dsh.plugin.json, lib/client.js version)
- Add `npm run publish:alpha` / `npm run publish:latest` scripts

## Seams at Which Tests Will Run

1. **Store seam** (`store.ts`): `getStore()`, `setStore()`, `subscribe()` — tested via unit tests on the observable
2. **Reducer seam** (`panelReducer.ts`): `panelReducer(state, action)` — pure function, tested via unit tests with state fixtures
3. **Component seam** (`Panel.tsx`): rendered with `@testing-library/react` in jsdom, session-switch scenarios
4. **Persistence seam** (`previewState.ts`): already tested (10 tests), will add session-isolation assertions

## Testing Decisions

- **Good tests test external behavior, not implementation details.** The reducer tests should verify state transitions (input → output), not internal function calls.
- **Prior art:** `test/previewState.test.ts` (10 tests) demonstrates the pattern — pure function tests with `__resetPreviewStateForTest()`.
- **New tests:** `test/panelReducer.test.ts` (reducer scenarios), `test/store.test.ts` (observable behavior), `test/Panel.test.tsx` (component integration, requires jsdom).
- **Governance:** `arch_engine.py check` must remain ALL CLEAR after all changes. Update `architecture.toml` if new modules are added.

## Out of Scope

- Host side (`src/index.ts`) — already well-structured, 49 tests, no ref-mirroring
- `format.ts`, `markdown.ts`, `mermaid.ts`, `popupLayout.ts`, `previewState.ts` — already well-extracted
- Governance architecture (architecture.toml, module.toml) — ALL CLEAR, only minor updates needed
- DSH slot registration pattern — correct, just needs tests
- New features or UI changes — this is purely a refactoring effort

## Further Notes

- Each phase is independently shippable and testable
- Phase 1 can be done incrementally (one singleton at a time)
- Phase 2 should be done in one PR (state machine is tightly coupled)
- Phase 5 (tests) should accompany Phase 2-3 to lock in new behavior
- The `docs/architecture-assessment.md` document provides detailed analysis and rationale
- Total estimated: ~6 phases, each a separate PR/ticket
