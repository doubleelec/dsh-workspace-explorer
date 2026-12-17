# Ticket 01: Extract Observable Store

## Status: resolved

## Answer
Implemented in commit pending (this change). Commands: `npx tsc --noEmit` (clean), `npx vitest run` (175 passed), `npm run build` (clean), `arch_engine.py check` (ALL CLEAR).

## Spec
docs/efforts/client-refactor/spec.md

## Description
Create `src/client/store.ts` consolidating the 7 module-level singletons (cfg, sessionCwds, open, bridge, activeWorkspaceRoot, sessionsCwdRoot, activeCwd, activeSessionId, fileCache) into a single observable store using `useSyncExternalStore`.

## Acceptance Criteria
- Store exposes `getState()`, `setState()`, `subscribe()`, `useStore(selector)`
- `apply()` resets store on re-compose
- Event handlers read from store via `getStore()` instead of module globals
- All 159 existing tests still pass
- Typecheck and build clean
- New `test/store.test.ts` with at least 5 tests covering subscribe/notify/state updates

## Dependencies
None

## Notes
Migrate one singleton at a time. Run tests between each migration.
