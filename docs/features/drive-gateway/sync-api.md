# Sync through the Gateway

**Protocol scope.** For positions and annotations the following amendment supersedes client shard PUT, revision polling and adoption details below. Keep the immutable file protocol for checkpoint publication and compatibility. [Reading-change contract](reading-changes.md).


**Status:** Approved design (G1 approved 10 December 2026); not built · **Mega feature:** [Drive Gateway](README.md), [Sync](../sync/README.md) · **Last reviewed:** 10 December 2026

## Summary

The app keeps its local-first model, shards, merge and [sync policy](../sync/sync-policy.md). Only the transport changes: instead of calling Drive with a Google token, it calls the Gateway. Change checks are answered from the ledger at no Drive cost, and writes use compare-and-swap on a per-shard revision, so two devices can never overwrite each other.

## Decision G1: who merges (approved)

The device merges, using the tested `merge.ts`. The Gateway validates the request and does compare-and-swap on the shard's revision. It never parses or merges reader data, so Worker CPU stays within the free plan's 10 ms.

Server-side validation of a shard write, before any Drive call:

- the name matches `^(library|review|book-[0-9a-f-]{8,64}|sessions-\d{4}-\d{2})\.json$`;
- `Content-Type: application/json`;
- `Content-Length` ≤ `sync.shard.maxBytes`, and the stream is cut at that size;
- `If-Match` is present;
- the session, state and switches allow it;
- the budget is reserved.

The body is not parsed. A malformed shard harms only its own reader, and the device that reads it rejects it and keeps its local copy.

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

## Write protocol

Every committed shard is an **immutable Drive file**. A write never changes the committed file. It uploads a new file, and the ledger switches to it only through compare-and-swap. A slow, retried or dead writer can therefore never overwrite data another device has committed. Drive cannot do a conditional update, and old binary revisions can be downloaded only if they were kept forever ([Drive revisions](https://developers.google.com/workspace/drive/api/guides/manage-revisions)), so the copy is the only safe option.

```mermaid
sequenceDiagram
    participant App as Phone
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    App->>App: merge local changes onto library.json rev 43
    App->>Worker: PUT /sync/shards/library.json (If-Match: 43)
    Worker->>Ledger: shardLease(library.json, 43)
    alt rev is still 43 and no live lease
        Ledger-->>Worker: leaseId, reservation (durable)
        Worker->>Drive: create a NEW file in appDataFolder (body streamed)
        Drive-->>Worker: newFileId
        Worker->>Ledger: shardCommit(library.json, leaseId, 43, newFileId, size)
        Ledger->>Ledger: UPDATE … SET rev = 44, drive_file_id = newFileId WHERE rev = 43
        Ledger-->>Worker: rev 44, revision 66, oldFileId
        Worker-->>App: 200 {rev 44, revision 66}
        Worker->>Drive: delete oldFileId (after the response)
        App->>App: now clear the dirty flags
    else the laptop already committed 44
        Ledger-->>Worker: 409 conflict {rev 44}
        Worker-->>App: 409 {rev 44}
        App->>Worker: GET /sync/shards/library.json
        App->>App: merge again on top of 44, then PUT with If-Match: 44
    end
```

| Failure | What happens | Why nothing is lost |
| --- | --- | --- |
| The Worker dies after creating the new file, before commit | The ledger still points at the rev 43 file. The new file is an orphan | The device saw no `200`, so its records stay dirty and it retries. Orphans are found by the next adoption listing and deleted |
| Commit loses the race (`rev` moved) | `409`; the Worker deletes its new file | The other writer's file is the committed one and is untouched |
| The lease expires while Drive is slow, and a second device leases | Both may create files; only the first commit wins | Commit is a compare-and-swap on `rev`; the lease only avoids wasted uploads |
| The ledger restarts and loses in-memory leases | As above | Same |
| The delete of the old file fails | `orphan_check = 1`; the alarm retries | A reader holding the old file ID gets `404`, re-reads `/sync/state` and retries once |
| A reader downloads while a commit replaces the file | Download of the old ID may `404` | The app re-reads state and retries once |

**Drive cost:** a create and a delete per write, about 100 units, where an in-place update cost 50. With the sync policy's 3 writes per active reader per day, that's the 6 Drive writes the [ADR capacity table](../../system/decisions/adr-drive-gateway.md#capacity-and-cost-by-scale) already assumed.

**First Gateway sync of an existing reader:** the ledger has no shard rows yet, so the Gateway lists `appDataFolder` once (100 units) and records each file with `rev = 1`. No file is changed.

## Rules and edge cases

- **Never lose a write.** The app clears a shard's dirty flag only after `200`. Every failure path is covered in the [write protocol](#write-protocol) table.
- **Old clients writing to Drive directly** would bypass the revisions. Before launch, readers are moved to Gateway builds and direct Drive access is removed. Every adoption listing also finds files the ledger does not know: orphans older than 1 hour are deleted, and unknown shard names are adopted.
- **Shard size:** 8 MB per shard. Over that, `413`; the app splits shards as it already does by book and by month.
- **Budgets:** a `PUT` counts as a sync write; `GET /sync/state` counts as a check and costs no Drive quota. Limits are in [limits and abuse](limits-and-abuse.md).
- **Batch:** `POST /sync/batch` sends several due shards in one request to save Worker requests. Each shard succeeds or conflicts on its own; Drive has no multi-file transaction.
- **Kill switch:** with `sync.enabled` off on the server, every sync endpoint answers `403 feature_disabled`; the app shows *held* and keeps saving locally.
- **Offline device returning after weeks:** it pulls every changed shard first, then pushes its dirty ones. Merge rules (newer `updatedAt` wins, tombstones are kept) are unchanged.

## Scenarios (acceptance)

1. Given no changes elsewhere, when the app polls, then the Gateway answers `304` and makes no Drive call.
2. Given devices A and B both editing offline, when both come online, then one write gets `409`, merges and succeeds, and both devices end with both edits.
3. Given the Worker fails after creating the new file but before committing, then no edit is lost, the committed file is unchanged, and the next pass converges.
4. Given a modified client sending 100 writes a minute, then the Gateway rejects the writes above the budget with `429` and makes no Drive call for them.
5. Given an existing reader moving to a Gateway build, then the first sync adopts their shards without changing any file.
6. Given device A's upload stalls for 40 seconds while device B leases and commits, when A's upload finishes, then A's commit gets `409`, B's committed content is unchanged in Drive, and A's new file is deleted.
7. Given a lease held by a live write, when a second write to the same shard arrives, then it gets `409 shard_locked` with `retryAfterSec` and makes no Drive call.

## Configuration

Server: `sync.writes.perMinute` 10, `sync.writes.perDay` 120, `sync.checks.perMinute` 30, `sync.shard.maxBytes` 8 MB, `sync.lease.sec` 30, `sync.drive.timeoutSec` 20. App: the existing [sync policy](../sync/sync-policy.md) keys.
