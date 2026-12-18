# 005 — Files tab sticks, wrong header path, and stale tabRef

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

Clicking the Files tab once could leave the preview page active; the popup header showed the wrong path; and `tabRef` was synced during render, which could mask the current state.

## Evidence

- Fix series: `331bbd6 fix(client): Files-tab header shows the tree root`, `42e563f fix(client): Files tab sticks on the first click`, `e33b9b2 fix(client): header path follows the active tab`, `613be81 fix(client): sync tabRef in effect, not during render`.
- The Files tab now pins `files` before switching root so the restore branch does not steal back `preview`.

## Comments

- Browser simulation opens the Files tab and asserts the preview tab is not selected when starting from a fresh session.
