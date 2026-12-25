# Review

**Status:** Live · **Repo:** app · **Related:** [Notes](../notes/README.md), [reminders](../settings/README.md)

## Purpose and scope

Remembering what was read: saving words, phrases and sentences with a translation, adding highlights and notes, and practising them on a spaced-repetition schedule.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Saving items from the reader | Live | Page pending | `review/`, `reader/selection-toolbar.component.ts` | `review/*.spec.ts` |
| Review list: Overdue, Due now, Later; swipe delete with Undo; card menu; optional question | Live | Page pending | `review/review.page.ts`, `review/review-view.ts` | [review.spec.ts](../../../app/src/app/../../e2e/review.spec.ts) |
| Practice and SM-2 scheduling, both directions for words | Live | Page pending | `review/practice.component.ts` | `review/*.spec.ts` |
| Daily practice limit | In development | [Daily Review limit](../../work-in-progress/review-daily-due-cap/README.md) | `review/review.service.ts`, `review/review.page.ts` | `review.service.spec.ts` |

## Data owned

`review` (`review.json`, `epub-review.json`): text, translation, kind, context, optional question, SM-2 state (`due`, `intervalDays`, `ease`, `reps`, `lapses`) and `reviewDays`.

## Cross-cutting rules

- Grades sync on the review class (2-minute debounce, 10-minute max wait), and leaving Review flushes them.
- By default (`Settings.deleteReviewWithNote`, default `true`), deleting a highlight, note, or area highlight atomically soft-deletes its linked Review card(s) via `Repo.transact`, with atomic Undo/Redo that preserves SRS state and never resurrects previously deleted cards. Users can disable this in **Settings → Review preferences**.
