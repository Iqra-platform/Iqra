# Notes and Review redesign: plan

Status: requirements and acceptance criteria approved by the owner on 2026-12-07. Sort placement approved too: one View and sort button on both pages. Notes and Review stay separate tabs (owner agreed).
Mockups: [notes-review-v2.html](../../design/mockups/notes-review/notes-review-v2.html). The `v2-*.png` files next to it are screenshots.

## Owner decisions

- Notes has two views, chosen in the "View and sort" sheet that opens from the button next to search:
  - **Quote first:** the newest note on top.
  - **By book:** a header for each book, items in page order, and each book can be collapsed.
  - The app remembers the choice on the device.
- **Sorting:** a single button next to search shows the current order (for example "Newest") and opens a sheet.
  - Notes sheet: View (Quote first / By book) and Sort (Newest added, Oldest added, Last edited, Book then page).
  - In By book, items inside a book are always in page order, and the sort orders the books.
  - Review uses the same button and the same "View and sort" sheet. View: List or By book, the same as Notes. Sort: Due date by default with the Due now/Later headers, Newest added, Hardest first, Easiest first, Book then page. In List view, any order other than Due date shows one flat list. In By book, the sort orders the cards inside each book.
  - Notes and Review share the same button, sheet and card components.
  - Hardest first ranks by lapses, then by lowest ease. Each page's choice is stored on the device.
- All current filters stay and work in both views: type chips, books (one or several), tags, search.
- Each card shows the content first and puts its metadata on one small line. A `⋯` menu replaces the three buttons.
- Swiping a card toward the start adds it to Review. Swiping toward the end deletes it. Only delete shows Undo. Swiping works in both views.
- A `?` sits right next to the page title on Notes and Review.
  - It opens a short tip that explains the gestures and the grade buttons.
  - The tip shows by itself once, the first time cards exist.
- Review:
  - The "Due now" and "Later" group headers also show on mobile, so no card needs its own due label.
  - The word and its translation are the most prominent text on the card.
- Optional question: a review card made from a highlight or note can have a question.
  - In practice, the question shows first and flipping shows the text.
  - With no question, the card behaves as it does today.
- Stats: one **Review** card at the end of the existing Stats page, with no tabs. It is hidden when there are no review cards. It shows:
  - Due today, which opens practice.
  - Recall rate over the last 30 days.
  - Learned out of total cards.
  - Due per day for the next 7 days.
- Review log: approved. The app records each grade and syncs and backs it up like reading sessions.
- Agreed earlier and in scope:
  - "Add to Review" from Notes.
  - Tag management: rename, merge, and multi-tag filter.
  - Bidirectional review.
  - The desktop Notes detail pane.
- Out of scope:
  - Per-book export.
  - Undo after a grade.
  - Daily limits.
  - The practice-screen context change.

## Data changes

1. **`ReviewItem.question?: string`**
   - The field is optional, and old items and backups stay valid.
   - Merge treats it like `note`.
2. **New `reviewLog` store**
   - Each entry: `{ id, itemId, bookId, grade, at }` plus `SyncMeta`. Entries are written once and never edited, like `ReadingSession`.
   - Dexie version 6: `reviewLog: 'id, itemId, at'`.
   - Sync uses monthly shards `review-log-YYYY-MM.json`, with the same epub prefix rule as sessions.
   - The store is included in backup and restore.
   - The app keeps 12 months of log; older local rows and shards are pruned.
   - Recall rate = grades other than `again` ÷ all grades in the last 30 days. When the log is empty, the stat shows "—" with a hint.
3. The view choice and the "tip seen" flag are stored in device prefs and are not synced.

## Delivery: four PRs to `develop`, one worktree each

| # | PR | Effort (1–10) | Type |
|---|----|---------------|------|
| 1 | Notes cards, two views and sort sheet, `⋯` menu, swipe actions, `?` tip, Add to Review from Notes | 7 | feature |
| 2 | Review list polish (sort sheet, group headers on mobile, card layout, `?` next to title), optional question (edit sheet and practice), bidirectional review | 6 | feature |
| 3 | Review log (store, sync shards, backup, prune) and the Stats Review card | 6 | feature |
| 4 | Tag management (rename, merge, multi-tag filter) and the desktop Notes detail pane | 5 | feature |

I'll create a GitHub issue for each one, with an effort score, a type, and labels.

## Acceptance criteria

**Notes**
- [ ] The View and sort sheet switches between Quote first and By book and sets the order. The button shows the current order, and both choices survive a reload.
- [ ] Every Notes sort order gives the expected sequence. In By book, items stay in page order and the sort orders the books.
- [ ] Type, book, tag and search filters give the same set of items in both views. By book shows only the books that have matching items.
- [ ] In By book, items are sorted by page. Collapsing a book hides its items and shows its count.
- [ ] Each card shows the content in the reading font with the highlight colour bar on the text side. The book, page and time share one line, plus tags and `⋯`.
- [ ] The `⋯` menu has Open in book, Edit note and tags, Add to Review (or "In Review" when already added), Copy text, and a separate Delete.
- [ ] Swiping toward the start adds the item to Review and shows a short confirmation. Swiping toward the end deletes it with Undo. Both directions follow RTL and LTR, and a vertical scroll never triggers a swipe.
- [ ] Every swipe action is also reachable from `⋯`, with a keyboard and a screen reader.
- [ ] The `?` sits next to the title. The tip shows once automatically, and again whenever `?` is tapped.

**Review**
- [ ] The Review View and sort sheet offers List and By book, and offers Due date, Newest added, Hardest first, Easiest first, and Book then page. Only Due date shows group headers, and the choice survives a reload.
- [ ] On mobile with Due date order, the list has "Due now · N" and "Later" headers, and no card shows its own due label.
- [ ] The edit sheet has an optional Question field. A card with a question shows the question first in practice and the text after flipping. A card without one is unchanged.
- [ ] Bidirectional review: word and sentence cards can be asked in both directions, and the grade updates the same item.
- [ ] Every grade writes one `reviewLog` entry.

**Stats**
- [ ] The Review card is hidden with zero review items.
- [ ] Due today, the recall rate, learned/total and the 7-day due chart match the seeded data. "Due today" opens practice.
- [ ] With an empty log, the recall rate shows "—" and the hint.

**Data**
- [ ] The review log syncs between two devices through the fake Drive, and a backup round-trip restores it.
- [ ] Older backups and sync data without `reviewLog` or `question` still load.

**General**
- [ ] Arabic RTL and English LTR both look right. Works offline. Phone and desktop layouts both work.

## Verification

- Unit tests:
  - View grouping and every sort order, Notes and Review.
  - Filters in both views.
  - Swipe direction under RTL and LTR.
  - Recall-rate and due-per-day math.
  - Log shard naming, merge and prune.
  - The `question` card front and back.
- Playwright:
  - Toggling the views, filtering, swiping to add and delete with Undo, the tip showing once.
  - Practice with a question.
  - Values on the Stats Review card.
  - The log appearing after a backup round-trip.
- The owner tests on the Dev APK and the web Dev deployment after each merge.
