# 011 — Takeover preview request replays into the next session

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

After the first carry-over fix (0.15.5) the problem still reproduced in real use: open a file from the right-side workspace-file tab (takeover handoff), close the drawer, switch to another session, reopen the drawer — the previous session's file is previewed in the new session. The Panel-unit carry-over tests all passed because they drove session switches through `store.setActiveSessionId` with a Panel that stayed mounted, never exercising the takeover request path.

## Evidence

- Reproduced in a real dev-profile (3090) browser run via Playwright: right sidebar → 工作区文件 → click `AGENTS.md` → drawer opens on preview → Escape closes (Panel unmounts) → switch session in the sidebar → click the header capsule → drawer reopens on `AGENTS.md`, preview tab selected in the new session.
- Root cause: `previewState.ts` keeps `latestOpenRequest` at module level so a request raised before Panel mounts is not lost. `FileTabBody`/`ReviewTabBody` called `requestPreviewOpen(root, rel, name)` without a session id. `consumeOpenRequest` marked the seq handled but never cleared `latestOpenRequest`, and Panel's remount effect (`getLatestPreviewOpenRequest()` → `consumeOpenRequest(latest)`) replayed it for the next session (new `handledOpenSeqRef` starts at 0). `decideRootRestore`'s pending branch had the same problem.
- Instrumented render logs confirmed: a fresh Panel mounted for the new session received the old `latestOpenRequest` and re-entered `open-pending`.

## Comments

- Fixed in `dc451b6`: `PreviewOpenRequest` now carries `sessionId`; `requestPreviewOpen(root, rel, name, sessionId = null)`; `previewOpenRequestForSession()` gates both `consumeOpenRequest` (Panel) and `decideRootRestore`/`TAKEOVER_REQUEST` (panelReducer); `clearPreviewOpenRequest(seq)` drops the module-level request once its owning session consumes it. `FileTabBody` sends the session parsed from the resource address (fallback to the host `sessionId` prop); `ReviewTabBody` sends `activeSessionId`.
- Regression tests added: `test/Panel.test.tsx` (consumed request not replayed after remount in another session; foreign-session request ignored), `test/panelReducer.test.ts` (pending from another session cannot override target restore), `test/previewState.test.ts` (ownership + single-use clear). 244 tests pass.
- Verified in a real 3090 browser run: takeover → close drawer → switch session → reopen drawer lands on Files; drawer no longer replays the old file. `npm run test:dev3090` 22/22 pass.
