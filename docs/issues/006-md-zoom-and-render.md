# 006 — Markdown embedded media, SVG, Mermaid, and zoom regressions

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

A cluster of Markdown preview regressions: embedded images did not load, inline SVG blocks were not rendered, Mermaid diagrams did not auto-render when scrolled into view, zoom overlays could close the drawer or fail to receive clicks, and zoomed SVG lost layout when styles were stripped.

## Evidence

- Fix series: `50c49f7`, `315c2c8`, `1dc4ce6`, `bf47080`, `872d93a`, `f26337d`, `37304bd`, `9f4e27f`, `1d70c79`.
- Root causes included event-delegation interference from a capture-phase `stopPropagation`, cloning Mermaid SVG with stripped inline styles, and missing IntersectionObserver-based rendering.

## Comments

- Pure rendering helpers are covered by `test/markdown.test.ts` and `test/mermaid.test.ts` (14 + 8 tests).
- Browser simulation checks for console/page errors after loading and reloading with the plugin panel mounted; deeper image/Mermaid visual checks remain manual because they depend on session content.
