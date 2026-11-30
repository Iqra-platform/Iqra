# Reader onboarding

- Assignee and branch — Codex, `codex/reader-onboarding`
- Worktree — `G:/Projects/Iqra-reader-onboarding`
- [Issue #12](https://github.com/Iqra-platform/Iqra/issues/12) and [PR #20](https://github.com/Iqra-platform/Iqra/pull/20)
- Snapshot — `a773017`, implementation on the task branch. The PR conflicts with `develop`.

## Requirements and decisions

Use four optional steps to introduce reading settings and progress tracking, Contents and the fallback for books without Contents, text and PDF area selection with the sideways-scroll tip for Undo and Redo, and summaries. Allow skip, completion, and replay from Reading settings without losing the reading position. Use format-specific wording for PDF and EPUB.

## Progress and verification

- [x] Implement the guide, replay, and focused reader test. Entry points are `app/src/app/reader/reader-guide.component.ts`, `reading-settings.sheet.ts` alongside it, and `app/e2e/reader.spec.ts`.
- [x] Update the feature index. The focused browser scenario, Angular template compilation, and the branch CI unit test and production build passed at the recorded commit.
- [ ] Resolve conflicts against current `develop`, rerun affected checks, and identify what to retest after integration.
- [ ] Record the integrated Dev version and owner acceptance. Test PDF with and without Contents, EPUB, Arabic/RTL, toolbar scroll on mobile, skip, and replay.
