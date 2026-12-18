# 008 — Duplicate exact route after reload/recompose

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

On reload/recompose, old host routes remained registered. The second `apply()` then failed on `duplicate exact route /dsh-we/api/config`, disabling the plugin.

## Evidence

- Fix `81b4ea1 fix(host): release route disposers via ctx.effect on unload`.
- Host route registration now collects disposers and rolls back on partial failure.
- Host tests (`test/host.test.ts`, 49 tests) cover route/lifecycle behavior.

## Comments

- Browser simulation reloads the dev page and asserts no page/console errors, which would surface a route duplication regression during boot.
