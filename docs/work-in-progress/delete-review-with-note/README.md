# Delete linked review card with note or highlight (Track 1C)

- Branch: `feat/delete-review-with-note` (from `origin/develop`)
- Assignee: Antigravity
- Status: In review (PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh), [Review](../../features/review/README.md), [Notes](../../features/notes/README.md), [Settings](../../features/settings/README.md)

## Requirements and acceptance criteria

- Add optional synced setting `Settings.deleteReviewWithNote?: boolean`, defaulting to **`true`** when unset (`SettingsService.deleteReviewWithNote`).
- Expose a switch under **Settings -> Preferences -> Review preferences** (bilingual English/Arabic) to toggle the behavior on or off, reverting with an error alert if saving fails.
- Validate `deleteReviewWithNote` and `oneTapParagraphSelect` as optional booleans in backup import/export (`data/backup.ts`).
- When enabled, deleting a highlight, note, or area highlight via `AnnotationService.remove()` or `removeIfOurs()` atomically soft-deletes both the annotation and any live linked Review cards (`annotationId === annotation.id`) inside one `Repo.transact(['annotations', 'review', 'settings'], ...)` Dexie read-write transaction, emitting `Repo.changes$` only after commit.
- Standalone vocabulary cards (`annotationId === undefined`) and Review cards belonging to other annotations remain untouched.
- Undo (`restore` / `restoreIfOurs`) and redo (`removeIfOurs`) act atomically on both the annotation and the cards soft-deleted with it (preserving SM-2 SRS state, `question`, and `reviewDays`), without resurrecting cards that were already soft-deleted earlier.
- Multi-device safety: `removeIfOurs` and `restoreIfOurs` throw `ChangedElsewhereError` and roll back both stores if another device modified a linked Review card.
- Overlapping highlight merges (`addHighlight`, `undoAddHighlight`, `redoAddHighlight`) soft-delete/restore only annotations so merging highlights never removes linked Review cards.
- When `deleteReviewWithNote` is `false`, deleting an annotation leaves linked Review cards live.

## Verification checklist

- [ ] Focused unit tests pass (`annotation.service`, `edit-undo`, `note-sheet`, `review.service`, `review.section`, `settings.page`, `backup`, `notes.page`)
- [ ] Production build passes (`npm run build -- --configuration production`)
- [ ] PR CI checks pass (`verify`, `admin`, Playwright browser shards, Cloudflare Workers Builds)
- [ ] Owner Dev verification: toggle default (`on`) in Settings -> Review preferences, delete a highlight/note linked to Review and verify Undo restores both, and confirm turning the toggle off preserves Review cards
