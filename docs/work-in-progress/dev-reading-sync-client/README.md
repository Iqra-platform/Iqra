# Dev reading sync client

Codex is working on `codex/dev-reading-sync-client`. The [reading changes design](https://github.com/Iqra-platform/Iqra/blob/152481b/docs/features/drive-gateway/reading-changes.md) and [Gateway implementation](https://github.com/Iqra-platform/iqra-backend/pull/47) define the existing API. Use two isolated Dev browser profiles with a disposable reader account and synthetic book.

## Dev acceptance

1. Sign into the protected Dev Gateway check using the designated Google test account. Use its copy button to transfer the Dev reader reference to the pilot binding through the project owner's approved configuration path. The check shows response revisions and counts.
2. Use the reader's actual page, note and highlight actions. Verify the settle and undo windows independently and preserve pending writes across an offline restart.
3. Apply each response page and its cursor in IndexedDB together. Check that a second browser receives the updates and that a retry cannot duplicate them. Resume position changes should take effect when reopening the book.
4. Limit hosted writes to the selected Dev account. Keep existing Drive data out of this test and test the daily checkpoint separately.

The sign-in page's read-only check uses a separate in-memory cursor. Reader actions, the durable outbox and the IndexedDB merge are pending.
