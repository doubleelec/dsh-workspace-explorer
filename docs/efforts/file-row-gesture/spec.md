# Spec: Unified File-Row Press and Drag Gesture

## Problem Statement

Mobile users have no right-click. A long-press on a file row previously opened the operation menu but also emitted a workspace-file drag payload into the composer, so the gesture both opened a menu and inserted an `@` reference. Desktop drag only supports composer insertion and cannot move files by dropping them onto folders. The two platforms need one predictable gesture contract.

## Solution

Introduce a time-gated, shared gesture state machine for file and folder rows. A press arms for drag after 400ms with short vibration and visual lift; a static press until 1200ms opens the existing file-operation menu and never emits drag data; significant movement before the menu threshold performs a drag. A directory drop target moves the source via the existing host `move` route; the composer target inserts an `@` reference; all other targets, including files and self/subtree, are ignored. The target folder is highlighted during drag.

## User Stories

1. As a mobile user, I want a light tap to keep opening previews and expanding folders, so that browsing is unchanged.
2. As a mobile user, I want a 400ms hold to give short vibration and visual feedback, so that I know a drag is armed.
3. As a mobile user, I want a static hold to open the file menu at 1200ms, so that I can copy/cut/paste/rename/delete without inserting a reference.
4. As a mobile user, I want small finger movement during a static hold to be tolerated, so that I do not accidentally drag an adjacent folder.
5. As a mobile user, I want an armed hold followed by clear movement to drag the row directly, so that I can move files without a menu.
6. As a desktop user, I want mouse drag to behave like touch drag, so that the two platforms share one mental model.
7. As a user, I want dropping onto a highlighted folder to move the file directly, so that no confirmation dialog slows me down.
8. As a user, I want dropping onto the composer to insert an `@` reference, so that existing reference behavior is preserved.
9. As a user, I want drops onto files, blank areas, the source itself, and its own subtrees to do nothing, so that I cannot corrupt the tree.
10. As a user, I want files and folders to behave consistently as drag sources, so that only native operation limits differ.
11. As a user, I want multi-select copy/cut/paste to keep working, so that the new gesture does not remove existing batch operations.
12. As a maintainer, I want the gesture state machine tested from external behavior, so that timing regressions are caught without relying on phone-only verification.

## Implementation Decisions

- The authoritative design is `docs/gesture-drag-menu-design.md`; no new requirements are introduced by this spec.
- Timing constants: 400ms arm; 1200ms static context menu.
- Movement tolerance: isotropic, approximately one third of the file row height.
- The touch gesture state machine decides menu vs drag before any drag payload is written.
- Vibration is best-effort `navigator.vibrate`; unsupported or failed vibration is ignored.
- Drop routing: directory target uses existing host `move`; composer target uses existing reference insertion; invalid targets are ignored; self/subtree drops are ignored client-side and remain rejected host-side.
- Drag target folders are visually highlighted.
- Multi-select drag is out of scope.

## Testing Decisions

- Good tests drive observable row and drag/drop behavior, not internal refs or timers' private state.
- Prior art: existing Vitest `test/Panel.test.tsx` and `test/DrawerRoot.test.tsx` component behavior tests plus client helper unit tests.
- Full unit suite is the ticket gate; spec integration test uses the same Vitest suite plus typecheck/build and manual 3080 phone verification.

## Out of Scope

- Multi-select drag and batch move.
- New confirmation dialogs for moves.
- Host `move` API changes.
- Redesigning the existing context menu actions.

## Further Notes

Wave 5 in `docs/action-plan.md` tracks delivery.