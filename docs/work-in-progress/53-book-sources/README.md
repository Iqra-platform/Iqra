# Where to find books

[Issue #53](https://github.com/Iqra-platform/Iqra/issues/53) · Claude Code · `claude/53-book-sources` · worktree `G:/Projects/Iqra-book-sources` · Estimate 5/10

## Status

Owner approved the placement, layout and source list from the [mockup](../../design/mockups/book-sources/) on 2026-12-06. Implemented. Next: PR to `develop`, then owner acceptance on Dev.

## Requirements (approved)

- Entry points: a "Need books?" row in Library’s Add sheet, and a text link under the empty library’s main button. No new tab or Home banner.
- Screen `/library/sources`: price filter (All, Free, Paid) and a book-language selector that starts on the app language. Sources are grouped as Free and legal, then Free and paid, then Paid.
- Each source shows a monogram (no third-party logos), name, one-line description, price, formats, and "Opens in Iqra" or "Some books only" for stores with DRM. Links open on the provider’s site.
- Legal sources only. Not listed: sites hosting books without permission (for example Noor Library), and stores whose books open only in their own apps (Kindle, Abjjad).
- Each source has a `countries` field (empty for now) so country-specific sources can be featured later, and a `verified` date.

## Changes

- `books/sources/book-sources.ts`: the list, filters and grouping. `book-sources.page.ts`: the screen. `app.routes.ts`: the route.
- `pages/library/library.page.ts`: Add now always opens a sheet with Device files, Google Drive (web, when available) and Need books?. The empty state’s main button still opens the file picker directly.
- `app.ts`: Android Back on `/library/sources` without history now goes to Library instead of leaving the app.
- `ui/icons.ts`: `external` and `device` icons.

## Open questions

- Reporting broken or questionable links (issue scope): there is no in-app support channel yet. Proposed: add a link once a support address or form exists.

## Verification

- Unit: `ng test --include src/app/books/sources --include src/app/pages/library --include src/app/app.spec.ts --include src/app/ui` — 96 passed.
- Browser: `e2e/book-sources.spec.ts` and `e2e/library.spec.ts` — 12 passed (Edge, local).
- Links (2026-12-06, curl): Wikisource, Standard Ebooks, Gutenberg, Internet Archive, DOAB, Google Play Books and Smashwords returned 200. Hindawi and Kobo answer with a Cloudflare browser challenge (403 to scripts). Arabic Collections Online did not respond to the script; open it in a browser during acceptance.
- Screenshots: `add-sheet-*.png`, `empty-*.png`, `sources-*.png` in this folder.
- Pending for the owner on Dev: open a source in each language on web and Android, download a sample, and import it. Check external-link behavior on Android.
