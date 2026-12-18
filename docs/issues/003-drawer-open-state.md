# 003 — Drawer capsule toggles but drawer does not open

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

In the dev profile, clicking the header capsule changed `aria-expanded` from `false` to `true`, but the drawer popup never rendered. The header button and DrawerRoot were reading different representations of the open state.

## Evidence

- Reproduced by the automated 3090 browser probe: after selecting a workspace and creating a session, `[data-dshwe-toggle]` existed; clicking it changed `aria-expanded` to true while `[data-dshwe-popup]` count stayed 0 and no page/console error appeared.
- `HeaderAction` calls `store.setOpen(...)`; `DrawerRoot` used `useState(getOpen())` once on mount, so it never re-rendered when the store changed.

## Comments

- Fixed in `19860b1`: `DrawerRoot` now uses `store.useOpen()` and removed the stale `getOpen` import.
- Browser simulation asserts both the `aria-expanded` transition and the visible `[data-dshwe-popup]`.
