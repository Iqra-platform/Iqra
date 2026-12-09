# Sync through the Gateway

**Status:** Proposed · **Mega feature:** [Drive Gateway](README.md), [Sync](../sync/README.md) · **Last reviewed:** 9 December 2026

## Summary

The app keeps its local-first model, shards, merge and [sync policy](../sync/sync-policy.md). Only the transport changes: instead of calling Drive with a Google token, it calls the Gateway. Change checks are answered from the ledger at no Drive cost, and writes use compare-and-swap on a per-shard revision, so two devices can never overwrite each other.

## Decision G1: who merges

| | Device merges, Gateway compares and swaps (**recommended**) | Gateway merges |
| --- | --- | --- |
| Worker CPU | Streams bytes only; within the 10 ms free limit | Parses and merges JSON; large shards exceed 10 ms |
| Code | Reuses the tested `merge.ts` and `shards.ts` unchanged | Ports the merge to the Worker and keeps two copies in step |
| Conflicts | `409`; the device pulls, merges and retries | None returned to the device |
| Requests | One more round trip on a conflict, which is rare | Fewer |

## Flows

```text
Check (every poll, flush or start)
  app ── GET /sync/state  If-None-Match: "<last revision>" ──▶ ledger
        304 → nothing changed, no Drive call
        200 {revision, shards} → pull only shards whose rev differs from the local copy

Pull
  app ── GET /sync/shards/library.json ──▶ Worker ── files.get alt=media (200 units) ──▶ Drive ──stream──▶ app
  app merges into IndexedDB with merge.ts and records rev as the shard's base

Push (a due or flushed shard)
  app merges local dirty records onto the last pulled content → full shard JSON
  app ── PUT /sync/shards/library.json  If-Match: "<base rev>" ──▶ Worker
  Worker ── shardLease(name, baseRev) ──▶ ledger: rev ≠ baseRev → 409 {rev}
  Worker ── files.update uploadType=media (50 units) ──▶ Drive
  Worker ── shardCommit ──▶ ledger: rev+1, revision+1 ──▶ app 200 {rev}
  app clears dirty flags only now

Conflict
  app ◀── 409 {rev} ── pull that shard, merge local dirty records again, PUT with the new base
  After 3 conflicts in a row on one shard, wait for the next pass

First Gateway sync of an existing reader (adoption)
  ledger has no shards → one files.list on appDataFolder (100 units) → rev = 1 for each shard found
```

## Rules and edge cases

- **Never lose a write.** The app clears a shard's dirty flag only after `200`. If the Worker dies between the Drive write and the commit, the lease expires after 30 seconds and the revision does not move. The device still sees its records as dirty, so its retry lands on the next revision and merges again.
- **Old clients writing to Drive directly** would bypass the revisions. Before launch, readers are moved to Gateway builds and direct Drive access is removed. Every Gateway write also records Drive's `version` for the file, and the Gateway re-adopts a shard whose Drive `version` changed without it.
- **Shard size:** 8 MB per shard. Over that, `413`; the app splits shards as it already does by book and by month.
- **Budgets:** a `PUT` counts as a sync write; `GET /sync/state` counts as a check and costs no Drive quota. Limits are in [limits and abuse](limits-and-abuse.md).
- **Batch:** `POST /sync/batch` sends several due shards in one request to save Worker requests. Each shard succeeds or conflicts on its own; Drive has no multi-file transaction.
- **Kill switch:** with `sync.enabled` off on the server, every sync endpoint answers `403 feature_disabled`; the app shows *held* and keeps saving locally.
- **Offline device returning after weeks:** it pulls every changed shard first, then pushes its dirty ones. Merge rules (newer `updatedAt` wins, tombstones are kept) are unchanged.

## Scenarios (acceptance)

1. Given no changes elsewhere, when the app polls, then the Gateway answers `304` and makes no Drive call.
2. Given devices A and B both editing offline, when both come online, then one write gets `409`, merges and succeeds, and both devices end with both edits.
3. Given the Worker fails after writing Drive but before committing, then no edit is lost and the next pass converges.
4. Given a modified client sending 100 writes a minute, then the Gateway rejects the writes above the budget with `429` and makes no Drive call for them.
5. Given an existing reader moving to a Gateway build, then the first sync adopts their shards without changing any file.

## Configuration

Server: `sync.writes.perMinute` 10, `sync.writes.perDay` 120, `sync.checks.perMinute` 30, `sync.shard.maxBytes` 8 MB, `sync.lease.sec` 30. App: the existing [sync policy](../sync/sync-policy.md) keys.
