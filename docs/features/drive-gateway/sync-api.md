# Sync through the Gateway

**Status:** Live on `develop`; S1 optimistic CAS client writes, conditional state reads and batch pushes implemented; S3 PDF/EPUB position shards implemented; `ReadingPilot` retirement Approved on 20 December 2026 ([Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md)) · **Mega feature:** [Drive Gateway](README.md), [Sync](../sync/README.md) · **Last reviewed:** 20 December 2026

## Summary

The app keeps its local-first model, shards, merge and [sync policy](../sync/sync-policy.md). Only the transport changes: instead of calling Drive with a Google token, it calls the Gateway. Change checks are answered from the ledger at no Drive cost, and writes use compare-and-swap on a per-shard revision, so two devices can never overwrite each other.

## Decision G1: who merges (Approved 20 December 2026, `DR-01` & `DR-05`)

| | Device merges, Gateway compares and swaps (**approved**) | Gateway merges |
| --- | --- | --- |
| Worker CPU | Streams bytes only; within the 10 ms free limit | Parses and merges JSON; large shards exceed 10 ms |
| Code | Reuses the tested `merge.ts` and `shards.ts` unchanged | Ports the merge to the Worker and keeps two copies in step |
| Conflicts | `409`; the device pulls, merges and retries | None returned to the device |
| Requests | One more round trip on a conflict, which is rare | Fewer |

## Flows

**Check, then pull only what changed**

```mermaid
sequenceDiagram
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    App->>Worker: GET /sync/state (If-None-Match: 64)
    Worker->>Ledger: current revision?
    alt nothing changed
        Ledger-->>Worker: 64
        Worker-->>App: 304 (no Drive call)
    else another device wrote
        Ledger-->>Worker: 65, library.json rev 43
        Worker-->>App: 200 {revision 65, shards}
        App->>Worker: GET /sync/shards/library.json
        Worker->>Drive: download file (200 units)
        Drive-->>Worker: JSON
        Worker-->>App: JSON (ETag 43)
        App->>App: merge into the local database
    end
```

**Push a change, and what happens on a conflict**

```mermaid
sequenceDiagram
    participant App as Phone
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    App->>App: merge local changes onto library.json rev 43
    App->>Worker: PUT /sync/shards/library.json (If-Match: 43)
    Worker->>Ledger: lease library.json, based on 43?
    alt still 43
        Ledger-->>Worker: lease granted (30 s)
        Worker->>Drive: update file (50 units)
        Drive-->>Worker: ok
        Worker->>Ledger: commit: rev 44, revision 66
        Worker-->>App: 200 {rev 44}
        App->>App: now clear the dirty flags
    else the laptop already wrote 44
        Ledger-->>Worker: conflict, current rev 44
        Worker-->>App: 409 {rev 44}
        App->>Worker: GET /sync/shards/library.json
        App->>App: merge again on top of 44
        App->>Worker: PUT … (If-Match: 44)
    end
```

**First Gateway sync of an existing reader:** the ledger has no shard rows yet, so the Gateway lists `appDataFolder` once (100 units) and records each file with `rev = 1`. No file is changed.

## Rules and edge cases

- **Optimistic CAS without pre-PUT download (`DR-05`).** When the device already holds the current `rev` for a shard (from `GET /sync/state` or its last `200` response), it serializes its locally merged shard tables and sends `PUT` (or `POST /sync/batch`) directly with `If-Match: "<rev>"`—making **no** preceding `GET /sync/shards/{name}` call (`200` Drive units saved per write). It downloads and re-merges a shard before writing **only** when `GET /sync/state` showed a newer remote `rev` or when `PUT` returns `409`.
- **Never lose a write.** On Gateway, durable `dirtyVersion` increments when the shard is marked dirty. The app takes a snapshot with that version, and clears the dirty flag only after `200` for the same version. A concurrent local edit keeps the shard dirty. A timed-out or unacknowledged write is retried from the next state check. If the Worker dies between the Drive write and the commit, the lease expires after 30 seconds and the revision does not move. The device still sees its records as dirty, so its retry lands on the next revision and merges again.
- **Old clients writing to Drive directly** would bypass the revisions. Before launch, readers are moved to Gateway builds and direct Drive access is removed. Every Gateway write also records Drive's `version` for the file, and the Gateway re-adopts a shard whose Drive `version` changed without it.
- **Shard size:** 8 MB per shard. Over that, `413`; the app splits shards as it already does by book and by month.
- **Budgets:** a `PUT` counts as a sync write; `GET /sync/state` counts as a check and costs no Drive quota. Limits are in [limits and abuse](limits-and-abuse.md).
- **Batch:** `POST /sync/batch` sends several due shards in one request to save Worker requests. The client limits each request to 10 shards and 7.5 MB UTF-8 including its envelope. An individually larger legal shard uses a standalone PUT. A returned `200` result acknowledges only that shard. A `409` carrying a revision triggers one GET/merge/PUT retry; a lease lock or second conflict uses backoff. Other failures retain the shard's dirty flag. A request-level `429` or connection failure can hide earlier successes, so unacknowledged shards remain dirty and the next state check discovers their current revisions.
- **Revision binding:** The client uses the exact ETag of a successfully merged GET or a known unchanged listing; a failed pull cannot authorize a CAS push. The complete state cache stays at its own revision even after a successful shard write, since unrelated shards may have changed. Clear it on account changes and sign-out.
- **Compatibility:** Existing sync bookkeeping without the new `requiresMergeRead` marker pulls once to establish the merged revision. Files with legacy out-of-shard records or active pilot exclusions still read and merge before writing to preserve those records. Normal Gateway shards then require no redundant pre-write download. Direct Drive retains its original read-before-write path.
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
