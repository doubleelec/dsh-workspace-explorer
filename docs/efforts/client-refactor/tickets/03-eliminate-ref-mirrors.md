# Ticket 03: Eliminate Ref-Mirroring-State

## Status: pending

## Spec
docs/efforts/client-refactor/spec.md

## Description
Replace all remaining `useRef` mirrors of `useState` values with derived state or `useSyncExternalStore`. Eliminate all 14 `eslint-disable exhaustive-deps` comments by fixing dependency arrays honestly.

## Acceptance Criteria
- Zero `eslint-disable exhaustive-deps` in src/client/index.tsx
- All ref mirrors (expandedRef, filterRef, treeScrollRef, previewScrollRef, sessionIdRef, followSessionRootRef, handledOpenSeqRef) replaced
- Dependency arrays are honest (no missing deps)
- All tests pass, typecheck and build clean

## Dependencies
Ticket 02 (reducer must exist first)

## Notes
This is mechanical but requires careful attention to effect timing.
