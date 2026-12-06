# Interactive page turning

[Issue #54](https://github.com/Iqra-platform/Iqra/issues/54) · Codex · `codex/54-page-curl` · Estimate 7/10

## Status

In progress. The owner approved PDF and genuine page-by-page EPUB pagination.

## Requirements and verification

- Offer a per-book Realistic page turning choice in Reading settings. Existing reading modes and books retain their current behavior until the option is selected.
- Follow the drag, mirror the page turn for the effective book direction, commit on a valid release, and return to the same page on cancellation. Respect the reader's direction override and reduced-motion preference. Exercise forward and backward navigation with English and Arabic sample books.
- Reuse PDF pager navigation and preserve page edges, pinch zoom, text selection, highlights, and reading position. Verify swipe threshold, cancellation, book boundaries, button and keyboard navigation, and next/previous direction in focused tests.
- Paginate each EPUB chapter to the viewport and anchor reading position by text offset across pagination and resize. Verify navigation and saved position on an EPUB with both short and long chapters and a right-to-left publication.
- Record changes in the feature index and Unreleased. Check PR CI, merge to develop, and verify the web preview and signed Android Dev APK before asking for device acceptance.
