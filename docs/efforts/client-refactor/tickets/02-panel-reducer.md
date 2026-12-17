# Ticket 02: Extract Panel State Machine

## Status: resolved

## Answer
Implemented in commit 5b2ec3d. Commands: `npx tsc --noEmit` (clean), `npx vitest run` (191 passed), `npm run build` (clean), `arch_engine.py check` (ALL CLEAR).

## Spec
docs/efforts/client-refactor/spec.md

## Description
Extract Panel's 68 hooks into a pure reducer in `src/client/panelReducer.ts`. Session-switch restore logic, preview persistence, and browse state restoration become pure functions.

## Acceptance Criteria
- `panelReducer(state, action)` is a pure function with no React dependencies
- All `tabRef`, `previewRef`, `sessionIdRef` mirrors eliminated (derived from state)
- Session-switch logic (SESSION_CHANGED action) correctly clears preview and restores from saved state
- `persistSessionState` called as side effect of reducer, not scattered
- New `test/panelReducer.test.ts` with at least 10 scenario tests
- All existing tests still pass

## Dependencies
Ticket 01 (store must exist first)

## Notes
This is the core fix for the carry-over bug class. Do in one PR.
