# Add an optional subject (genre) to books

- Issue: [#39](https://github.com/Iqra-platform/Iqra/issues/39), sub-issue of [#14 Badges](https://github.com/Iqra-platform/Iqra/issues/14)
- Assignee: Claude Code. Branch: `claude/book-subject`
- Worktree: `G:/Projects/Iqra-book-subject`
- Status: In progress. Next action: owner review of the subject list and the finish prompt on the preview.

## Requirements

Approved by the project owner on 2026-12-02 as part of the badges plan.

- A book has at most one optional primary subject, picked from a fixed list of 15 subjects plus Other, in Arabic and English. The data field is `Book.subject`.
- Subject is separate from the reader's own categories. Adding a book never requires it.
- Book details shows the subject as chips. Tapping the chosen subject again clears it.
- When a book is finished in the PDF or EPUB reader and has no subject, a one-tap sheet offers the list once the reader closes. It never covers the page. Skip closes it and the app does not ask again for that book in the same run.
- The field syncs and is kept in backups. Unknown values from newer versions are ignored by the UI and kept in backups.
- Other never counts toward subject-based badges (#40).

Out of scope for now: a one-time mapping from categories to subjects, and the badges page prompt for finished books without a subject (part of #40).

## Plan and progress

- [x] `BookSubject` type and `Book.subject` in `core/models.ts`
- [x] Subject list and labels in `books/subject/subjects.ts`
- [x] Subject chips in Book details
- [x] Finish prompt sheet (`books/subject/subject-prompt.*`), opened from `reader/reader.page.ts` and `epub/epub-reader.page.ts`
- [x] Backup schema (`data/backup.ts`), feature index and changelog
- [ ] Owner review on the preview

## Verification and release

- Unit tests: `books/subject/subjects.spec.ts`, `books/subject/subject-prompt.service.spec.ts`, and the existing `books/` specs pass locally. App and spec type checks pass.
- Manual: open Book details and set or clear a subject. Finish a short PDF or EPUB and check that the prompt appears once, that Skip works and that a choice is saved.
