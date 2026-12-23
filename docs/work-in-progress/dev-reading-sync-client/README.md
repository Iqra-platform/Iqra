# Dev reading sync client (Retirement approved — Superseded design 20 December 2026)

> **Superseded:** By owner decision `DR-02` ([Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md)), this isolated single-book reading-journal PoC is scheduled for retirement in favor of unified Gateway shard sync (`positions.json` + optimistic CAS + [Presence-Activated Hibernatable WebSockets](../../features/drive-gateway/live-sync.md)). **Do not resume this branch.** Follow the active plan and task tracker in [docs/work-in-progress/unified-sync-architecture/README.md](../unified-sync-architecture/README.md) (`Phase S4` removes the remaining PoC code cleanly).

Codex worked on `codex/dev-reader-sync-outbox`. The [reading changes design](https://github.com/Iqra-platform/Iqra/blob/152481b/docs/features/drive-gateway/reading-changes.md) and [Gateway implementation](https://github.com/Iqra-platform/iqra-backend/pull/47) defined the PoC API.

## Dev acceptance

1. Sign in to Iqra and the protected Dev Gateway check with the same Google test account. Import one fresh PDF and let the library sync make the same book visible on both devices. Open the Dev Gateway check on each device and select that book under Pilot book before opening it in the reader.
2. Use the reader's actual page jumps, text notes and highlights. Verify the settle and undo windows independently and preserve pending writes across an offline restart. The Dev check can request a sync pass immediately.
3. Apply each response page and its cursor in IndexedDB together. Check that a second browser receives the updates and that a retry cannot duplicate them. Resume position changes should take effect when reopening the book.
4. Limit hosted writes to the selected Dev account. Keep existing Drive data out of this test and test the daily checkpoint separately.

The read-only check uses a separate in-memory cursor. The reader pilot stores a scoped cursor and its pending operations in IndexedDB. A sync pass collects committed local edits from the selected book. The Drive writer preserves existing remote reading rows for that book and excludes the Gateway-managed local rows from its write. Other books and other annotation types continue through the existing Drive sync. Timing comes from the app configuration keys `sync.readingPilot.positionDelayMs`, `sync.readingPilot.annotationUndoMs` and `sync.readingPilot.pollSec`. Hosted two-device acceptance and a timed Drive checkpoint are pending.

## S4 migration bridge (prepared, pending S3 integration)

Existing selected pilot books can be migrated through the protected Dev diagnostics action. The bridge reads the journal snapshot and subsequent changes, preserves pending local operations, commits dirty shard state before clearing the pilot preference, then attempts standard sync. The old journal routes remain available until owner verification and client retirement. See [S4 handoff](../188-sync-v2-s4/README.md).

The final client contraction candidate is prepared in codex/sync-v2-s4-client-contract. After owner Dev migration acceptance, old pilot runtime and route calls are removed and the old v6 store remains dormant. The backend route contraction follows only after this client is deployed.
