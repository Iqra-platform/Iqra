# Dev reading sync client

Codex is working on `codex/dev-reader-sync-outbox`. The [reading changes design](https://github.com/Iqra-platform/Iqra/blob/152481b/docs/features/drive-gateway/reading-changes.md) and [Gateway implementation](https://github.com/Iqra-platform/iqra-backend/pull/47) define the existing API. Use two Dev browsers with the approved pilot account and a fresh synthetic PDF.

## Dev acceptance

1. Sign in to Iqra and the protected Dev Gateway check with the same Google test account. Import one fresh PDF and let the library sync make the same book visible on both devices. Open the Dev Gateway check on each device and select that book under Pilot book before opening it in the reader.
2. Use the reader's actual page jumps, text notes and highlights. Verify the settle and undo windows independently and preserve pending writes across an offline restart. The Dev check can request a sync pass immediately.
3. Apply each response page and its cursor in IndexedDB together. Check that a second browser receives the updates and that a retry cannot duplicate them. Resume position changes should take effect when reopening the book.
4. Limit hosted writes to the selected Dev account. Keep existing Drive data out of this test and test the daily checkpoint separately.

The read-only check uses a separate in-memory cursor. The reader pilot stores a scoped cursor and its pending operations in IndexedDB. A sync pass collects committed local edits from the selected book. The Drive writer preserves existing remote reading rows for that book and excludes the Gateway-managed local rows from its write. Other books and other annotation types continue through the existing Drive sync. Timing comes from the app configuration keys `sync.readingPilot.positionDelayMs`, `sync.readingPilot.annotationUndoMs` and `sync.readingPilot.pollSec`. Hosted two-device acceptance and a timed Drive checkpoint are pending.
