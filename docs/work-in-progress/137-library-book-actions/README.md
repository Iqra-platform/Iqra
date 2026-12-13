# Library book actions and filters

[Issue #137](https://github.com/Iqra-platform/Iqra/issues/137) · Codex · `codex/library-book-actions` · Enhancement · Estimate 5/10

## Status

Owner approved the Library changes with Favorites in the Filter sheet. Implementation is complete and PR verification is in progress.

## Requirements and plan

- Route the book card’s action button, long press, and right-click to the same action sheet. Use the existing sheet styles, icons, focus behavior, and removal confirmation. Give book information, rating and review, and reading stats separate views.
- Store the optional favorite flag through the existing offline book update path and include it in backup validation. Favorite toggles leave categories untouched.
- Extend the existing Filter sheet draft, save, reset, and query with Favorites only and searchable multi-select Authors. Use author values already present on live books. Keep the category bar’s current behavior.
- Use Genre in reader-facing English and Arabic copy. Preserve stored subject IDs and existing saved filters.

## Acceptance and verification

- A saved rating or nonempty review changes Add review to Edit review. Book information and review saves update their own fields. Stats opens directly. Removal takes confirmation.
- Favorite and unfavorite offline. Verify backup round-trip and sync merge with legacy books. Combine Favorites only with an author and another filter.
- Select two authors and get books by either. Verify live options, search, reset, persistence, and dismissing an unapplied change.
- Verify A11y and RTL on narrow and wide layouts with synthetic data. Run focused unit tests and use PR CI for the broader build and Playwright coverage.

## Verification log

96 focused tests passed across the book action sheet, Library page, query, backups, and sync merge. PR CI covers the full suite, production build, and browser scenarios. Deployed Dev acceptance remains pending.
