# Smooth PDF zooming and strict default Page view (Track 1A)

- Branch: `feat/smooth-pdf-zoom` (merged in PR #219, `5efa2e8`), follow-up `fix/zoom-scrollbar-and-flash` (from `origin/develop`)
- Assignee: Antigravity
- Status: In review (follow-up PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh)

## Root causes

1. Every pinch frame mutated `cssWidth`/`cssHeight` directly, forcing continuous DOM layout reflows during gestures.
2. `ZOOM_DEBOUNCE_MS = 60` ms aborted and restarted full `pdf.js` canvas redraws and tore down/rebuilt 1,500+ text-layer `<span>`s mid-gesture.
3. Crossing `1.05x` in `PagerComponent` switched between the unzoomed and zoomed templates mid-pinch, causing a remount flash.
4. Zoom did not anchor scroll coordinates to the pinch midpoint or cursor focal point.
5. `PositionService.restore` used `settings?.defaultView ?? 'page'` without validating against invalid/unexpected values.
6. **Follow-up (real-device Dev test):** CSS `transform: scale(...)` inside `overflow: auto` containers (`.viewport`, `.pan`, `.slot`) expanded scrollable overflow during zoom, spawning temporary horizontal/vertical scrollbars and shaking the page when zoom ended.
7. **Follow-up (real-device Dev test):** On zoom commit, `ScrollerComponent` recomputed `visibleRange` from the stale pre-zoom `scrollTop` against the new `tops[]` (evicting and remounting the visible page for one frame), and `PagerComponent` remounting across `1.05x` showed a blank `.shimmer` canvas until `pdf.js` finished redrawing.

## Requirements and acceptance criteria

- GPU-composited `transform: scale()` preview anchored to the pinch midpoint or cursor during active touch pinch and `Ctrl+wheel` / trackpad pinch gestures (zero layout reflows, zero mid-gesture canvas redraws or text-layer teardown, zero `PagerComponent` remount at `1.05x`).
- Clip transformed previews inside non-scrolling `overflow: hidden` wrappers (`.stage` in `ScrollerComponent`, `.slot-clip` and `.pan-clip` in `PagerComponent`) so no temporary scrollbar appears during zoom.
- Commit final zoom once the gesture settles (`pointerup`/`pointercancel` for touch pinch, `140` ms settle timer for `Ctrl+wheel`), adjust scroll offset to keep the focal point stationary, and keep the previous canvas visible until the new crisp bitmap completes.
- Prevent the 1-frame eviction/shimmer flash on commit by computing `ScrollerComponent` ranges from the target post-zoom `scrollTop` immediately (ignoring stale `onScroll()` events until `restoreAnchor()` runs), caching the last rendered page bitmap in `PdfSession` to paint synchronously on remount in `PageViewComponent`, and tightening `ZOOM_DEBOUNCE_MS` to `80` ms.
- Update `--total-scale-factor` on zoom-only changes in `PageViewComponent` without aborting, clearing, or recreating existing text-layer spans; rebuild text only on page or text-direction changes.
- `double-tap` preserves focal point under the tapped point; keyboard `Ctrl+=`/`-`/`0` commits immediately.
- Defensive fallback in `PositionService.restore`: `settings?.defaultView === 'reflow' ? 'reflow' : 'page'`.
- Preserve `SelectionService.active()`, `suspended()` (area tool), and `PagerComponent` zoomed-in edge-swipe / curl handoff.

## Verification checklist

- [x] PR #219 unit tests (199/199 passed locally) & production build passed; merged to `develop` (`5efa2e8`)
- [x] Follow-up unit tests (207/207 passed locally across 7 files) & production build passed
- [ ] Follow-up PR CI: unit tests, production build, admin, and Playwright browser shards
- [ ] Owner Dev verification: confirm no temporary horizontal scrollbar / shake during zoom, and no momentary refresh/flash when zooming finishes in Swipe & Scroll modes
