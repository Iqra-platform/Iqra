# Smooth PDF zooming and strict default Page view (Track 1A)

- Branch: `feat/smooth-pdf-zoom` (from `origin/develop`)
- Assignee: Antigravity
- Status: In review (PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh)

## Root causes

1. Every pinch frame mutated `cssWidth`/`cssHeight` directly, forcing continuous DOM layout reflows during gestures.
2. `ZOOM_DEBOUNCE_MS = 60` ms aborted and restarted full `pdf.js` canvas redraws and tore down/rebuilt 1,500+ text-layer `<span>`s mid-gesture.
3. Crossing `1.05x` in `PagerComponent` switched between the unzoomed and zoomed templates mid-pinch, causing a remount flash.
4. Zoom did not anchor scroll coordinates to the pinch midpoint or cursor focal point.
5. `PositionService.restore` used `settings?.defaultView ?? 'page'` without validating against invalid/unexpected values.

## Requirements and acceptance criteria

- GPU-composited `transform: scale()` preview anchored to the pinch midpoint or cursor during active touch pinch and `Ctrl+wheel` / trackpad pinch gestures (zero layout reflows, zero mid-gesture canvas redraws or text-layer teardown, zero `PagerComponent` remount at `1.05x`).
- Commit final zoom once the gesture settles (`pointerup`/`pointercancel` for touch pinch, `140` ms settle timer for `Ctrl+wheel`), adjust scroll offset to keep the focal point stationary, and keep the previous canvas visible until the new crisp bitmap completes.
- Update `--total-scale-factor` on zoom-only changes in `PageViewComponent` without aborting, clearing, or recreating existing text-layer spans; rebuild text only on page or text-direction changes.
- `double-tap` preserves focal point under the tapped point; keyboard `Ctrl+=`/`-`/`0` commits immediately.
- Defensive fallback in `PositionService.restore`: `settings?.defaultView === 'reflow' ? 'reflow' : 'page'`.
- Preserve `SelectionService.active()`, `suspended()` (area tool), and `PagerComponent` zoomed-in edge-swipe / curl handoff.

## Verification checklist

- [x] Unit tests (199/199 passed locally): `zoom.spec.ts` (11), `zoom-gestures.directive.spec.ts` (9), `page-view.component.spec.ts` (21), `pager.component.spec.ts` (29), `scroller.component.spec.ts` (13), `reader.page.spec.ts` (98), `position.service.spec.ts` (18)
- [x] Production build: `npm run build -- --configuration production` from `app/` passed
- [ ] PR CI: unit tests, production build, admin, and Playwright browser shards
- [ ] Owner Dev verification: pinch in/out in Swipe & Scroll modes (100% -> 200% -> 50%), double-tap, desktop trackpad pinch / `Ctrl+wheel`
