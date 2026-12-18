# 004 — Popup top/height wrong across web, desktop, and keyboard states

**Type:** bug
**Status:** fixed
**Created:** 2026-12-18

## Description

The popup's top anchor and height drifted across hosts: web and desktop disagreed, desktop system buttons could be covered, multi-line composer changes and mobile keyboard resizes did not update the popup, and the top formula was duplicated.

## Evidence

- Fix series: `3cd01c9`, `761a1db`, `683c740`, `7fb6bc8`, `5f3ec54`, `94a5ca3`, `7b52bd0`.
- Geometry math was extracted to `popupLayout.ts` with 16 unit tests; `hostDom.ts` measures the composer/header/titlebar and observes `ResizeObserver`, `MutationObserver`, `visualViewport.resize`, scroll, and window resize.
- Desktop titlebar contract: root `data-windows-titlebar` + `--dsh-windows-titlebar-height`.

## Comments

- Browser simulation checks the popup renders with visible controls after opening and after a page reload; pure geometry is covered by `test/popupLayout.test.ts`.
