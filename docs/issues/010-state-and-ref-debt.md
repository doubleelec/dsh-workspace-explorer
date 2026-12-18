# 010 — Hidden singleton state, ref mirrors, and untestable Panel logic

**Type:** task
**Status:** fixed
**Created:** 2026-12-18

## Description

The client accumulated seven module-level mutable singletons, a 1,091-line Panel with 68 hooks and 20 ref mirrors, 14 `eslint-disable exhaustive-deps` comments, and no component-level tests. This made stale-closure and cross-session bugs recurring and hard to verify.

## Evidence

- Documented in `docs/architecture-assessment.md` and `docs/efforts/client-refactor/spec.md`.
- Fixed through Tickets 01–05 in commits `78b9fb7` (observable store), `5b2ec3d` (pure `panelReducer`), `479a730` / `4e965f4` (Panel migration), `05dccdd` (honest deps), `ed55330` (jsdom + RTL component tests), and the component decomposition commits through `262cc0a`.

## Comments

- Final state: `index.tsx` contains only `apply` + slot registration; Panel/DrawerRoot/FileTabBody/ReviewTabBody are separate modules; 198 tests pass including 7 Panel component tests; 3090 browser simulation covers the real dev profile.
