# Reading

**Status:** Live · **Repo:** app · **Related:** [Library](../library/README.md), [Notes](../notes/README.md), [sync policy](../sync/sync-policy.md)

## Purpose and scope

Opening a book and reading it: PDF and EPUB rendering on the device, page turning, zoom, Reading Mode for PDF, positions and progress, reading sessions and their summary, per-format reading defaults, the first-use guide, and importing reading history from Kindle, Play Books and PDF markup.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| PDF reader and Reading Mode | Live | Page pending | `reader/reader.page.ts`, `reader/page-view.component.ts`, `reader/reflow-view.component.ts` | [reader.spec.ts](../../../app/src/app/../../e2e/reader.spec.ts) |
| EPUB reader | Live | [Format support](../library/format-support.md); page pending | `epub/` | [epub.spec.ts](../../../app/src/app/../../e2e/epub.spec.ts) |
| Page turning: swipe, scroll, realistic curl, zoomed turn | Live | Page pending | `reader/pager.component.ts`, `reader/page-curl.ts`, `epub/epub-pages.ts` | reader and EPUB browser tests |
| Positions and progress (last page / marked) | Live | Page pending | `positions` and `readMarks` through `core/repo.ts` | reader tests |
| Reading sessions and session summary | Live | Page pending | `reader/session.service.ts`, `reader/session-tracker.ts` | `reader/*.spec.ts` |
| Reading preferences and bulk apply | Live | Page pending | `settings/reading.section.ts`, `core/reading-preferences.ts` | [reading-preferences.spec.ts](../../../app/src/app/../../e2e/reading-preferences.spec.ts) |
| First-use reader guide | Live | Page pending | `reader/reader-guide.component.ts` | reader tests |
| Reading history import | Live | [Reading import](reading-import.md) | `data/reading-imports/` | [reading-import.spec.ts](../../../app/src/app/../../e2e/reading-import.spec.ts) |

## Data owned

`positions` (one per book per device), `readMarks`, `sessions` (written once, never edited), `readingImports`. Per-book reading options live on `books`.

## Cross-cutting rules

- PDF page mode zooms from 35% to 400% of fit width. Toolbar, keyboard and pinch share the bound. Reading Mode uses 80% to 200% text scaling.
- Pinch and `Ctrl+wheel` / trackpad pinch zoom preview smoothly with GPU-composited `transform: scale()` anchored to the gesture midpoint or cursor, clamped to post-commit horizontal/vertical bounds so off-center zooming never snaps on settle. Zoom-only updates rescale the existing text layer via `--total-scale-factor` without rebuilding spans.
- Upright PDF text-layer spans are calibrated against PDF item widths (`calibrateTextLayerSpans`) to reduce Arabic RTL margin overshoot.
- `.text-layer` stays `user-select: none` while individual `span[data-item]` nodes stay `user-select: text` (preventing empty-gap clicks from anchoring Chromium selection to the bottom of the page); `MouseSelectionDirective` snaps mouse/pen drags starting within `16×14` px of a span to the nearest span, and taps preceded by a `selectionchange` do not clear an active selection.
- Optional `Settings.oneTapParagraphSelect` (default off) shows a highlighter pen icon beside paragraphs (`>= 12` chars) on hover (desktop) or for the last-touched paragraph (mobile) to select the full paragraph in one tap in PDF Page Mode, PDF Reading Mode, and EPUB without mutating paragraph/chapter DOM offsets.
- Live PDF Page Mode text selections render through an isolated `.sel-group` overlay using merged same-line rects (`measureSelectionRange`) with `--sel-fill` and `--sel-alpha`, keeping native `::selection` as fallback when empty.
- New PDFs without a saved position default strictly to Page view (`'page'`) unless the reader explicitly chose Reading Mode in Reading preferences.
- Optional per-book **Margin crop** (`Book.marginCrop`: Off, Auto, or Manual with odd/even split) detects blank margins locally from sampled odd/even pages (`margin-crop.ts`, `PdfSession.detectPageCrop`) and clips via a `.crop-frame` wrapper around the full-size `.box` so highlights, notes, links, selection, and area tool coordinates stay unchanged.
- Rendering is on the device only; no book content leaves it except to the reader's own Drive.
- Page turns are local writes. They do not start a sync; the position is pushed when the reader closes or at its 15-minute max wait ([sync policy](../sync/sync-policy.md)).
- The active-time clock pauses while the app is in the background.
- EPUB locations are text offsets in the sanitized spine item, so they survive layout changes.

## Open questions

None open.
