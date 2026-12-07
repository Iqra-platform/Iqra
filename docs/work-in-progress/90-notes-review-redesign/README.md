# Notes and Review redesign

- Issues:
  - #90: Notes views, sort, cards, swipe and tips. Merged in #94.
  - #91: Review list, optional question, both directions. This is the current PR.
  - #92: Review log and the Review card on Stats.
  - #93: Tags and the desktop detail pane.
- Assignee: Claude Code.
- Branch: `claude/review-redesign`. Worktree: `G:/Projects/Iqra-review`. #90 used `claude/notes-views`.
- Status: #90 is merged. #91 is in progress, and #92 and #93 are in Backlog. Next action: merge the #91 PR, then start #92.

## Requirements

The decisions, acceptance criteria and verification are in [plan.md](plan.md). The owner approved them on 2026-12-07. The mockups are in [notes-review-v2.html](../../design/mockups/notes-review/notes-review-v2.html).

The owner chose these points:
- Two views behind one View and sort button.
- Notes and Review stay separate tabs.
- Swipe actions, with Undo only for delete.
- A Review log for the recall rate.

## Plan and progress

- [x] #90 Notes:
  - `notes-view.ts` holds the views and sort orders, saved per device.
  - `ui/view-sort.sheet.ts` and `ui/swipe-actions.directive.ts` are shared.
  - New cards with the ⋯ menu, Add to Review, the in-Review mark, and the ? tips that open once by themselves.
- [x] #91 Review:
  - `review-view.ts` holds the views, the five sorts and the question and direction helpers.
  - Cards get a ⋯ menu: edit, open in book, show in Notes and delete. Due now and Later headers appear when sorted by due date.
  - `ReviewItem.question` (optional, in backups) is asked first for highlights and notes.
  - Words and sentences alternate direction on each successful review.
  - The ? help sheet opens once by itself.
- [ ] #92 Review log and the Stats card.
- [ ] #93 Tag management and the desktop detail pane.

Swipe direction follows the iOS convention:
- Moving the finger toward the line's start deletes the note.
- Moving it toward the line's end adds the note to Review.

In Arabic that means swipe right to delete and left to add. The tips name the physical side.

## Verification and release

- #90 checks run:
  - Notes unit tests: 23 passed.
  - Full unit run: 1717 passed. The 2 `stats/heatmap.spec.ts` failures also happen on unchanged `develop` on this machine.
  - `e2e/notes.spec.ts`: 3 passed.
  - Notes scenarios in the reader, review and reading-import e2e suites passed.
  - Arabic and English phone screenshots and the desktop layout were checked.
- #91 checks run:
  - Review, notes and data unit tests: 154 passed.
  - Full unit run: 1724 passed. The same 2 `stats/heatmap.spec.ts` failures as on `develop`.
  - `e2e/review.spec.ts`, `e2e/notes.spec.ts` and `e2e/reading-import.spec.ts`: 13 passed.
  - Arabic and English phone screenshots and the desktop grid were checked.
