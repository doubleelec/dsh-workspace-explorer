# Ticket 04: Split index.tsx into Focused Modules

## Status: pending

## Spec
docs/efforts/client-refactor/spec.md

## Description
Split `src/client/index.tsx` (3,205 lines) into focused modules following existing seams. Target: index.tsx under 200 lines, Panel under 300 lines.

## Acceptance Criteria
- New files: DrawerRoot.tsx, HeaderAction.tsx, DockBridge.tsx, SettingsView.tsx, i18n.ts, icons.tsx, mdRender.tsx, hostDom.ts
- index.tsx contains only apply() + slot registration
- All imports resolve correctly
- All tests pass, typecheck and build clean
- Governance arch check still ALL CLEAR (update architecture.toml if needed)

## Dependencies
Ticket 03 (ref elimination should be done first to avoid moving buggy code)

## Notes
Mechanical extraction. Can be done file by file.
