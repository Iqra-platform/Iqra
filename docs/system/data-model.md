# Data model

**Status:** Live for the app (IndexedDB schema version 5, Drive shard schema 1). Server data is Approved in the [Drive Gateway ADR](decisions/adr-drive-gateway.md) and refined in the [Unified Sync ADR](decisions/adr-unified-sync-and-monetization.md) (20 December 2026).

Iqra keeps a reader's data in four places. Each has one owner and one job.

| Where | Holds | Source of truth for | Owner |
| --- | --- | --- | --- |
| **Device** (IndexedDB via Dexie, `core/db.ts`) | Every synced record, book files, covers, sync bookkeeping | Nothing alone: it is a full working copy, editable offline | App |
| **Reader's Google Drive** | `appDataFolder` shards (JSON) and the reader's book files | Synced records and books | The reader; written by the app today, by the Gateway later |
| **Gateway ledger** (one Durable Object per reader) | Encrypted Google refresh token, shard revisions, usage counters, budgets, block state, sessions, ephemeral active-peer presence | Who may call Drive, how much, the latest revision, and whether sibling devices are currently active | [Drive Gateway](../features/drive-gateway/reader-ledger.md) |
| **Control-plane Postgres** (Neon) | Accounts, plans, entitlements, admin actions, audit log, daily usage summaries | Billing and administration | [Control plane](../features/control-plane/README.md) |

Iqra never stores book files or reading data on its own servers. The ledger and Postgres hold only account, usage and security data.

## Synced records

Every synced record carries `SyncMeta`:

| Field | Meaning |
| --- | --- |
| `id` | Stable ID: `crypto.randomUUID()`, or a natural key noted below |
| `updatedAt` | Device clock in ms, set on every local write. The newer `updatedAt` wins a merge |
| `deviceId` | The writing install, stable per install |
| `deleted` | Tombstone. Synced records are never hard-deleted, so a deletion reaches every device |

| Table | Key | One-line purpose | Shard | Owning feature |
| --- | --- | --- | --- | --- |
| `books` | UUID | Book metadata, Drive file ID, hash, status, per-book reading options, rating, review, genre (stored as subject), favorite | `library.json` / `epub-library.json` | [Library](../features/library/README.md) |
| `categories` | UUID | Reader's own categories with order | `library.json` | Library |
| `upNext` | `'up-next'` | Ranked read-next list | `library.json` | Library |
| `goals` | UUID | Time, pages or books target per period, optionally per category | `library.json` | [Progress](../features/progress/README.md) |
| `settings` | `'settings'` | Reading defaults, themes, week start, reminders, intro and badge markers | `library.json` | [Settings](../features/settings/README.md) |
| `annotations` | UUID | Highlight, note, area, side-note, summary, bookmark, with PDF or EPUB anchors | `book-<bookId>.json` / `epub-book-…` | [Notes](../features/notes/README.md) |
| `positions` | `<bookId>:<deviceId>` | Last place in a book, one per device | `positions.json` / `epub-positions.json` (S3, legacy read fallback from book shards) | [Reading](../features/reading/README.md) |
| `readMarks` | `<bookId>:<page>` | Pages marked read (marked-progress mode) | `book-<bookId>.json` | Reading |
| `sessions` | UUID | Reading sessions: start, end, active time, pages read. Written once by one device | `sessions-YYYY-MM.json` (UTC month) | Reading / Progress |
| `review` | UUID | Saved words, phrases, sentences, highlights and notes with SM-2 state and review days | `review.json` / `epub-review.json` | [Review](../features/review/README.md) |
| `readingImports` | UUID | Imported Kindle / Play Books / PDF history, unlinked items and receipts | `reading-imports.json` | Reading |

The `epub-` shard prefix keeps EPUB records away from app versions that predate EPUB. Field-level definitions are in [`core/models.ts`](../../app/src/app/core/models.ts); shard rules are in [`sync/shards.ts`](../../app/src/app/sync/shards.ts).

## Device-only tables

| Table | Purpose |
| --- | --- |
| `bookFiles`, `covers` | Downloaded book bytes and cover images (re-downloadable from Drive) |
| `syncState` | Per shard: Drive file ID, last merged modified time/revision, dirty and error flags; optional `dirtyVersion` for acknowledging exact local snapshots and `requiresMergeRead` for legacy/pilot compatibility (S1), `legacyPositionsChecked` for S3 migration (optional fields; no IndexedDB schema migration required) |
| `pendingUploads` | Book uploads waiting for the network |
| `pendingDriveDeletes` | Drive files to delete when online |

Device preferences that never sync (for example *Sync on mobile data*, remote config last-known-good, manual-sync press history) live in `localStorage` under `core/device-prefs.ts` keys.

## Compatibility rules

- Never remove or repurpose a stored field; add optional fields. Older devices and backups must still load (`data/backup.ts` validates imports).
- Shard file names and JSON shape (`SCHEMA_VERSION = 1`) stay readable by older app versions. Before launch the owner allows breaking old APKs and backups when needed; after launch this rule is strict.
- Server-side data follows [expand → migrate → contract](backend-guidelines.md#expand--migrate--contract).

## Server data (designed)

- **Reader ledger:** see [Drive Gateway › reader ledger](../features/drive-gateway/reader-ledger.md).
- **Postgres:** see [Control plane › data model](../features/control-plane/README.md#data-model).
