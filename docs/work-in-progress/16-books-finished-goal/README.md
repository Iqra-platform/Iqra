# Books-finished goals

- Issue: https://github.com/Iqra-platform/Iqra/issues/16 · PR: to `develop` (see issue)
- Assignee: Claude Code (agent) · Branch: `feature/books-finished-goal`
- Worktree: `../Iqra-books-goal`

## Requirements

Approved by the owner on 2026-11-30; full list and acceptance criteria are on the issue.

- Measure **Books finished**, repeating weekly, monthly or yearly (time and pages keep daily, weekly, monthly).
- Counts books still marked Finished whose finish date is in the period, within the goal's category.
- Goal editor: category chips scroll on one row; the sheet can be pulled down to close.
- Data: `Goal.measure` adds `'books'`, `Goal.period` adds `'year'`. Owner decision: pre-launch, no compatibility work for older app versions.

## Plan and progress

- [x] Model, backup validation, `goalRange('year')`, `periodsFor`.
- [x] `goalProgress` books branch; Stats goal row; Library greeting line.
- [x] Editor: Books measure, period list per measure, chips row, swipe to close.
- [x] Unit tests (goal-period, aggregate, greeting, editor) and e2e scenario.
- [ ] CI green, merge to `develop`, owner test.

## Verification and release

- Local: `ngc` and spec `tsc` pass; goal-period, aggregate and greeting specs pass (34 tests). Editor and page specs and Playwright run in CI (local Node is below the Angular CLI minimum).
