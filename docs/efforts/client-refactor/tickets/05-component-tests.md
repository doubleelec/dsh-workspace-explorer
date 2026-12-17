# Ticket 05: Add Component-Level Tests

## Status: pending

## Spec
docs/efforts/client-refactor/spec.md

## Description
Switch vitest to jsdom environment, add @testing-library/react, write session-switch integration tests that would have caught the carry-over bug.

## Acceptance Criteria
- vitest config supports jsdom for component tests
- @testing-library/react installed
- At least 5 session-switch scenario tests in test/Panel.test.tsx
- Tests cover: session A preview -> switch to B -> no bleed; pending request consumption; external preview preservation within session; browse state restore per session
- All existing tests still pass

## Dependencies
Ticket 02 (reducer must exist for pure-function tests), Ticket 04 (component extraction)

## Notes
May need separate vitest config for jsdom vs node environments.
