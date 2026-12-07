# Turning the page while zoomed in

- PR: to be opened from `claude/zoomed-page-turn` (Claude Code), worktree `G:\Projects\Iqra-polish`
- Status: implemented and verified locally; next step is owner acceptance on the Dev APK

## Requirements

Approved by the owner on 2026-12-07, modelled on Play Books.

- Problem: with a PDF page zoomed in, swipe and curl were switched off, so the reader had to zoom fully out to turn.
- Zoomed in, a drag inside the page still pans it.
- Once the page's side edge is on screen, a drag past that edge turns the page:
  - Swipe mode: the neighbouring page is attached beside the current one at the same zoom and follows the finger. On release, both slide on together, diagonally, to the top of the next page (on the side reading starts from) or the bottom of the previous one. The zoom stays. A short pull springs back.
  - Realistic mode: the page zooms out to fit, and the same drag curls the sheet. It stays zoomed out after the turn.
- Unzoomed behaviour, pinch zoom, RTL and LTR are unchanged.

## Plan and progress

- [x] `reader/pager.component.ts`:
  - `panTouch` gives the browser only the pan directions away from an on-screen side edge, so a drag past the edge reaches the pager.
  - `neighbors`, `finishEdge` and `landed`/`landing` handle the attached page and where it lands.
  - `startZoomOut` hands a zoomed-in curl over to the normal curl.
- [x] Keyboard turns while zoomed open the new page on the reading-start side.
- [x] Tests: `pager.component.spec.ts`, plus touch e2e in `e2e/reader.spec.ts` (CDP touch events, so `touch-action` is honoured).

## Verification and release

- Unit tests: `src/app/reader` passed, 577 tests.
- Playwright: `reader.spec.ts`, `arabic.spec.ts` and `epub.spec.ts` passed, 66 tests.
- Still to check on a phone:
  - How it feels, especially a drag that starts as a pan and reaches the edge mid-gesture. The browser owns that drag, so lift and pull again.
  - Curl smoothness while zooming out.
