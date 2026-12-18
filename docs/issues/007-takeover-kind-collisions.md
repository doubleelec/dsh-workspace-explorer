# 007 — Right-sidebar takeover collisions on desktop and fallback hosts

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

Registering the takeover tab with built-in kinds could collide with the host's `text` / `changes-review` registrations, disabling takeover or taking down the whole plugin. Desktop hosts could hold `text` as `fallback`, which does not coexist with any other band.

## Evidence

- Fix series: `67997de fix(takeover): survive hosts that hold text as fallback`, `c959bcb fix(takeover): register plugin-owned kinds instead of grabbing builtins`, `24e0566 fix(takeover): sync desktop-verified takeover fixes into source`.
- `previewState.ts` contains `coexistsForTest` mirroring the host coexists rule, with unit coverage in `test/previewState.test.ts`.

## Comments

- Browser simulation asserts the takeover hover-suppression style is injected exactly once and that no console errors occur on startup/reload.
