# Storage, sync and backups

**Status:** Live (direct Drive) · Gateway path Approved · **Repo:** app (+ Gateway) · **Related:** [data model](../../system/data-model.md), [Gateway sync API](../drive-gateway/sync-api.md)

## Purpose and scope

Keeping a reader's data safe on the device and the same on every device: local storage, sharding, merge, when to sync, limits, retries, and file backups. Out of scope: book bytes ([book transfers](../drive-gateway/book-transfers.md)).

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Local storage and repository | Live | [App architecture](../../system/app-architecture.md) | `core/db.ts`, `core/repo.ts` | `core/*.spec.ts` |
| Shards and merge | Live | Page pending | `sync/shards.ts`, `sync/merge.ts` | `sync/merge.spec.ts`, `sync/shards.spec.ts` |
| Sync policy: per-class timing, flush events, budgets, retries | Live | [Sync policy](sync-policy.md) | `sync/sync-policy.ts`, `sync/sync-engine.ts`, `sync/sync-scheduler.ts` | `sync-policy.spec.ts`, `sync-engine.spec.ts` |
| Manual sync limits | Live | [Sync policy › limits](sync-policy.md#limits-that-never-lose-data) | `sync/manual-sync.ts`, `settings/account.section.ts` | `account.section.spec.ts` |
| Sync status and errors | Live | Page pending | `sync/sync-status.component.ts`, `sync/sync-error.ts` | sync tests |
| Backups (export and import files) | Live | Page pending | `data/backup.ts` | `data/backup.spec.ts` |
| Sync through the Gateway | Live on `develop` | [Gateway sync API](../drive-gateway/sync-api.md), [Dev pilot](../../work-in-progress/dev-reading-sync-client/README.md) | `sync/gateway-drive.ts`, `sync/reading-pilot-model.ts`, `sync/reading-pilot.service.ts` | `sync/gateway-drive.spec.ts`, `sync/reading-pilot.service.spec.ts` |

## Cross-cutting rules

- **Never lose data.** Every limit delays sync; none drops a local change. Local writes always succeed offline.
- Newer `updatedAt` wins; tombstones are kept; IDs are stable.
- Shard names and JSON stay readable by older app versions (strict after launch).
