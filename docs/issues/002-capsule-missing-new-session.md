# 002 — Header capsule missing in new/blank sessions

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

The file-drawer capsule button could be absent in new/blank sessions because those session-header utilities are hidden by `hideChrome`, and slot injections registered without a retained disposer were lost on Cordis re-compose.

## Evidence

- Fix landed in `87031c2 fix(client): hold slot disposers in ctx.effect (pill missing in new sessions)`.
- Follow-up `4401e80 feat(client): show workspace pill on new/blank sessions and fix stale preview on session switch` added `conversation.hero.options` as a second registration point.
- `DEV.md` and `AGENTS.md` both call out the new-session case as a known verification gate.

## Comments

- Browser simulation now covers the startup hero screen: it creates a session when no capsule exists, waits for `[data-dshwe-toggle]`, and asserts it appears (`scripts/test-dev-3090.mjs`).
