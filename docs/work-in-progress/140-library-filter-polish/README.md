# Library filter and genre picker polish

[Issue #140](https://github.com/Iqra-platform/Iqra/issues/140) · Codex · `codex/library-filter-polish` · Enhancement · Estimate 2/10

## Plan and acceptance

- Remove the Authors control and its filter state. An author selection saved by the previous build must not affect the Library.
- Place Favorites only after Downloaded only. Apply, Reset, and existing favorite behavior continue to work.
- Reuse the Filter sheet's genre layout in Edit book info. The two rows scroll together horizontally on narrow screens and in RTL, with the same chip order and selection behavior.

Verify saved-state compatibility in unit tests and exercise selection and scrolling on phone and desktop with the Library browser tests.

## Verification log

Implemented. 59 focused unit tests passed. The three focused browser scenarios passed at phone and desktop widths and confirmed that the Arabic genre rail scrolls right to left. Full PR CI and integrated Dev verification follow.
