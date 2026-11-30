# Navigate past PDF pages without selectable text

- [Issue #10](https://github.com/Iqra-platform/Iqra/issues/10)
- Assignee and branch — Codex, `codex/reading-mode-empty-page`
- Worktree — `G:/Projects/Iqra-reading-mode-empty-page`

## Scope and acceptance

Open a PDF with a scanned cover or blank page and enable Reading Mode. The empty-page message currently replaces the page navigation controls. Reuse Previous page and Next page in both the text and empty states. Readers can continue and go back in Reading Mode, with the normal first and last page boundaries. Show page still opens the original PDF page. Keyboard direction remains correct for LTR and RTL books.

## Verification

- [x] Reproduced the missing Next page button using a synthetic PDF with an image-only cover, text pages, an interior blank page, and a blank last page.
- [x] Verified button navigation, keyboard direction, first/last boundaries, and Show page in Playwright at phone width. The two onboarding scenarios also passed.
- [ ] Record the integrated Dev version and owner verification.
