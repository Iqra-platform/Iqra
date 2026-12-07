# Reading preferences

[Issue #52](https://github.com/Iqra-platform/Iqra/issues/52) · Codex · `codex/52-reading-preferences` · Estimate 7/10

## Status

Owner approved Settings-only placement and confirmed bulk application. Implementation uses per-format defaults and a single transaction for existing books.

## Scope

- Add a searchable Reading preferences section under Settings. Show per-format page behavior, including Realistic turn where available, and progress tracking where supported.
- Reuse existing global defaults and persist format-specific choices for new books. Apply them to fresh book imports. Preserve the choices on duplicate imports, restores and records received through sync.
- Add a confirmed Apply to all books action. Update supported preferences only. Keep positions, annotations and progress history. Keep reader and book-details overrides available.

## Verification

- Import PDF and EPUB before and after changing defaults. Verify independent per-book overrides, duplicate imports, restored books and sync.
- Verify confirmation, cancellation, and bulk application across both formats, including books with existing overrides and saved positions.
- Check Arabic, RTL, offline operation and legacy backup compatibility. Open a PR to develop and verify the integrated Dev build.
