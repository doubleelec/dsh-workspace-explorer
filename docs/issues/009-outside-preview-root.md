# 009 — Outside-workspace preview loses its root

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

Previews of files outside the active workspace root could be re-read with the workspace root instead of their own root, producing missing/failed content; returning to Files could also lose the outside preview.

## Evidence

- Fix series: `7ef4300 fix(preview): derive preview root from the entry itself`, `a6eed1c fix(preview): keep outside preview across Files tab, unify separators`, `178ebe7`, `29a7bc1`, `85d1356`.
- Regression in `ed55330`: `loadPreviewPage` used `rootFromEntryPath(entry.path, entry.rel, root)`, so a restored outside entry built from `savedPreview.root` could fall back to the current workspace root. It now uses `null` fallback and reads the root from `entry.path`.

## Comments

- Covered by `test/panelReducer.test.ts` (`same session keeps external preview content when returning to files`) and `test/Panel.test.tsx` (`external preview preserved within session, cleared on switch`).
