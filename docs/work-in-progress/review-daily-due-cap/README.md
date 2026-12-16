# Daily Review limit

Status proposed. Approval of the requirements and acceptance scenarios is pending. Baseline is develop at a149cd6, verified against origin on 16 December 2026. Type feature. Estimated effort 5 of 10.

## Current behavior

- Review groups every due card by its stored SRS timestamp. Start Practice queues all due cards matching the filters. If no matches are due, it queues all matching cards.
- The desktop 50-row limit is list pagination. There is no daily practice quota.
- ReviewService.gradeItem already records a distinct local YYYY-MM-DD on each card in reviewDays and preserves the existing score and schedule through Repo. Review items and their schedules sync through the review shards.

## Proposed behavior for owner approval

- Default 30 distinct graded cards per local calendar day. Allow 1–100 in Review settings. The existing estimate of 20 seconds per card makes 30 approximately a 10-minute session.
- The first grade successfully saved for a card consumes one slot. Opening and exiting practice, failed saves, and the same card's Again attempts consume no additional slots. Include early Practice All and Practice Filtered in the same daily quota. This keeps the fallback useful on days without due matches.
- Select matching due cards oldest first, with card ID as a stable tie-breaker. Apply the remaining quota across all filters and sessions. A filtered practice with no due matches may offer early practice when slots remain. When the quota is exhausted, show the reset and deferred count. An admitted card requeued by Again can finish the current session.
- The cap controls admission only. The full list still shows all cards and their original due dates. Forecast and calendar reminders continue to derive from the schedule. The Practice CTA and navigation badge show the number available within the quota. Show any deferred count separately so readers can distinguish remaining work from the active batch.
- Reset at local calendar midnight using the app clock and dayKey. Refresh on the clock tick and app foreground. An open session crossing midnight checks the new date at its next grade.
- Work offline. Use existing reviewDays as saved evidence of distinct grades. Count current-day tombstones so deleting or restoring a graded card cannot recover its slot. Use the Review store's existing transaction boundary for the budget check plus grade and emit the normal sync change after commit. Apply any local receipts needed to prevent later imported records from clearing confirmed local consumption only if a targeted sync regression shows that grade history alone is insufficient.
- Grades pulled from another device contribute on the next refresh when they carry the same local day key. Simultaneous offline devices can each use the locally available quota. Sync retains existing SRS conflict resolution. A strict cross-device quota would require a shared authority and would constrain offline practice.

## Acceptance and verification

1. With N+2 due cards, the first batch offers N. After grading two, closing and reopening Review, including after app restart, only N−2 new cards can enter practice. No SRS fields change on either overflow card.
2. Filters, keyboard double presses, multiple tabs, and due-empty early practice share a single quota. Repeat grades for an admitted card do not consume a second slot. A failed grade does not reduce the remaining budget or advance the queue.
3. At local midnight, including a daylight-saving boundary, the cap resets and the earliest untouched due cards are offered. Reducing today's setting below consumed slots stops new practice immediately. Increasing it makes the added slots available.
4. Delete and restore a card already graded today. Its slot remains consumed. Sync in an already-graded card from another device and verify it contributes once. Compare original and new backup records and check that deferred cards emit no sync writes.
5. Verify English and Arabic labels, compact and wide layouts, keyboard practice controls, the deferred count, and navigation badge. Keep due sorting, forecasts, reminders, grade scheduling, and standalone early practice behavior covered by focused Review and sync tests.

Entry points are review.service.ts, review.page.ts, practice.component.ts, review-view.ts, core/repo.ts, stats/week.ts and app.ts. Cover policy and date boundaries in unit tests, the multi-tab transaction and review shard regression in service or sync tests, and the settings and deferred count in the existing Review browser scenario.
