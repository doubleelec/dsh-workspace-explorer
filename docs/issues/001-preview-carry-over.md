# 001 — Cross-session preview carry-over

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

Switching from session A (with an open file preview) to session B showed A's preview in B, or showed an empty preview tab instead of B's saved Files state. The same bug needed two rounds of fixes in 0.15.4→0.15.5.

## Evidence

- Fixed initially in `8ec5e67`/`84eb922` (bucket isolation + `persistPreviewRef` + tab guards).
- Root cause per `docs/architecture-assessment.md`: module-level singleton state, `previewRef` as a render-time mirror of `preview` state, and `tabRef` / `lastEffectSessionIdRef` acting as competing session-identity sources.
- Fresh regression found in the 3090 browser simulation: switching sessions left `getSavedPreview('B', '/ws2')` populated with A's `a.md`; `openPreview` only changed the tab via `setTab` and never updated the state-machine `previewRef`, so effect cleanup persisted stale data.
- Rendering `savePreviewRef(sessionId, previewRootRender, ...)` inside the MD render path wrote A's preview into B's bucket during the transition render.
- Cross-session restore also read the preview bucket using the render-time `root`, which can still be the previous session's root during transition; A's external preview was restored into B.

## Comments

- Fixed by `ed55330` with jsdom component tests (`test/Panel.test.tsx`) and Panel restore changes: sync `OPEN_PREVIEW` into the reducer, remove render-time `savePreviewRef`, read buckets by target `workspaceRoot`, and use the saved preview's own root when loading.
- Browser regression coverage added in `19860b1` (`scripts/test-dev-3090.mjs`): starts a session, checks the drawer, verifies the Files tab does not carry preview state, and reloads the app.
