# Notes and Review redesign

- Issues:
  - #90: Notes views, sort, cards, swipe and tips. This is the current PR.
  - #91: Review list, optional question, both directions.
  - #92: Review log and the Review card on Stats.
  - #93: Tags and the desktop detail pane.
- Assignee: Claude Code.
- Branch: `claude/notes-views`. Worktree: `G:/Projects/Iqra-notes`.
- Status: #90 is in progress, and #91 to #93 are in Backlog. Next action: open the PR for #90, then start #91.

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
- [ ] #91 Review: reuse the sheet, list polish, optional question, both directions.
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
