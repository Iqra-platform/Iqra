# Notes

**Status:** Live · **Repo:** app · **Related:** [Reading](../reading/README.md), [Review](../review/README.md)

## Purpose and scope

Marking up books and finding those marks again: highlights, notes, area highlights, side notes, summaries and bookmarks in the readers, and the Notes hub that lists them by book.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Annotations in the readers (selection toolbar, highlight layer) | Live | Page pending | `annotations/`, `reader/highlight-layer.component.ts`, `reader/selection-toolbar.component.ts` | `annotations/*.spec.ts` |
| Notes hub: by book, filters, swipe actions | Live | Page pending | `notes/notes.page.ts`, `notes/notes-view.ts`, `ui/swipe-actions.directive.ts` | [notes.spec.ts](../../../app/src/app/../../e2e/notes.spec.ts) |

## Data owned

`annotations` in the per-book shard. PDF anchors use pdf.js text items and page rectangles; EPUB anchors use text offsets with quote, prefix and suffix.

## Cross-cutting rules

- Annotations sync on the annotations class: 2-minute debounce, 10-minute max wait, and at once when the reader closes.
- Imported PDF markup is marked `embeddedPdf` so it is not painted twice.
- PDF highlight fills of each annotation are grouped inside an isolated `.hl-group` with group opacity (`--hl-*-alpha`) and opaque `--hl-*-fill` rects, merging adjacent/overlapping same-line spans (`mergeLineRects`) so overlapping words, lines, and bidi runs render in one uniform tone. Active PDF selections use the same isolated single-tone approach (`.sel-group`) before a color is chosen. Note markers remain outside `.hl-group` at full opacity.
- Deleting a highlight, note, or area highlight soft-deletes any live linked Review cards in the same transaction when `Settings.deleteReviewWithNote` is enabled (default `true`); merging overlapping highlights via `addHighlight` does not delete linked Review cards.
