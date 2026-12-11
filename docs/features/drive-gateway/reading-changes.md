# Reading changes across devices

Owner direction, 11 December 2026. Page positions and annotation creates, edits and deletes become available from the Gateway as soon as it accepts them. Drive receives a daily checkpoint. The schema, routes and default values below are proposed for M0 review. This design covers PDF and EPUB. Existing book-transfer authorization is a separate decision.

## Follow one change

1. Save locally in IndexedDB together with a durable pending operation. A page turn restarts the settle timer for that book. Swiping through ten pages sends the final stable locator. Preserve the exact PDF page or EPUB locator. Debounce note and highlight edits by record ID, so editing a second note cannot delay the first. Undo during the grace period cancels an unsent create or restores the previous pending value. After dispatch, undo emits a newer inverse operation. Closing the app keeps the pending operation and its due time on disk.
2. The authenticated device submits due operations with stable operation IDs. The reader ledger commits each accepted change before acknowledgement. On a lost response the device resends the same operation. Only an acknowledged operation leaves its local outbox.
3. Another device asks for changes after its last applied revision. Apply a page of results and persist the cursor in one local transaction, merging with local pending edits. An older offline edit cannot win merely by arriving later. Use the current SyncMeta ordering by updatedAt and deviceId, retain tombstones, and preserve independent annotation IDs. The latest deliberate backward page turn can win. A received position updates the resume point; moving an open reader requires user action.
4. At the end of the day a durable alarm checkpoints a fixed high-water revision. Changes arriving during backup remain available immediately and belong to a later checkpoint. Failure leaves the previous checkpoint and pending journal readable. Retry without requiring an open device.

## Storage contract

Each reader has an isolated SQLite Durable Object. Existing ledger tables cover sessions, entitlements, quota reservations and Drive pointers. Proposed additions below describe logical columns. Index and row-write costs need measurement at E8.

| Table | Columns and purpose |
| --- | --- |
| sync_state (singleton) | head is the latest committed change revision. floor is the oldest cursor the retained journal can serve. checkpoint_rev and manifest_id identify the last completely published Drive generation. next_due_at schedules durable work. generation identifies the sync epoch across bootstrap and restore. |
| change_log | rev orders accepted operations within this reader. op_id is unique for safe retries. device_id identifies the originating install. kind, book_id and record_id identify the target. modified_at and writer_id preserve SyncMeta ordering. deleted represents a tombstone. payload_enc holds the versioned, encrypted locator or annotation. key_version selects its decryption key. |
| sync_records | (kind, book_id, record_id) identifies the record. winner_rev, modified_at, writer_id and deleted select the winning version. payload_enc and key_version retain the current value for bootstrap and conflict resolution after journal pruning. |
| checkpoint_job | target_rev fixes the cutoff. job_id identifies the immutable generation. progress records completed shard IDs and retries. previous_manifest protects the last good backup. next_retry_at and attempts schedule backoff. |
| Device pending operations and cursor | op_id, record key, payload, due_at and dispatch state survive restart. Each account stores its generation and last locally applied revision. Clear account-scoped caches when the user requests a device wipe. |

Keep content encrypted at rest, with reader-scoped authorization on every path. Exclude payloads from logs, analytics, admin screens and ordinary ledger support exports. Account deletion cancels backup work and removes records, journal and keys through the deletion workflow. Drive deletion follows the reader's existing wipe choice. Revisit backup retention and the privacy disclosure before launch. An accepted position or annotation is reader data held by Iqra.

## HTTP contract and validation

| Operation | Checks | Result and side effects |
| --- | --- | --- |
| POST /v1/sync/changes | Authenticate, authorize reader/session, validate server limits, size, schema version, record kind, locator/anchor, timestamps, tombstone shape and IDs. Derive account and install from session. | Atomically deduplicate and order a bounded batch, merge winners, advance head and schedule checkpoint. Return accepted IDs and revision after commit. A duplicate with identical content is acknowledged; conflicting reuse is 409. Invalid batches are rejected before mutation. |
| GET /v1/sync/changes?after=cursor | Validate epoch, range, page size and session. Bind opaque cursors to the reader and a fixed upper bound during pagination. | Return ordered changes, next cursor and hasMore. Advance the device cursor only after applying the page. Expired or incompatible cursors receive 410 reset_required. |
| GET /v1/sync/bootstrap | Authorize device, limit response size and paginate a consistent snapshot pinned to revision R. Restart an expired snapshot. | Return current records and tombstones, then continue changes after R. Reapply the device's pending operations. A fresh install can bootstrap while Drive is unavailable once initial adoption is complete. |
| Any authenticated reader Gateway response | Device includes its applied cursor. Compare it with account head and generation. | Return X-Iqra-Need-Sync and X-Iqra-Sync-Revision response headers, including on bodyless and streaming responses. Expose these headers via CORS. A missing/stale cursor requests a check. Public assets and third-party requests cannot carry this account-specific hint. A hint schedules one pull, never advances the applied cursor. |

Return 401 for expired sessions, 403 for disabled writes or suspended readers, 413 for oversized batches, 429 with Retry-After for budget limits. Keep local pending edits through recoverable failures. Give mutations a Gateway budget independent of the Drive checkpoint budget. Lost hints are recovered by polling. Cancel parallel polls, fetch on foreground/reconnect, and stop timers in the background. A caught-up response can postpone the next poll within the configured maximum interval. A flag for changes from this same device is safe.

## Configurable defaults for review

| Setting | Default | Allowed range and owner |
| --- | --- | --- |
| pageSettleMs / annotationUndoMs | 1000 each | 250–5000 ms, app remote config; independent timers |
| activePollSec / idlePollSec | 300 / 900 | 30–3600 s, app; idle must be at least active |
| checkpointHourUtc / jitterMinutes | 0 / 30 | 0–23 UTC and 0–120 minutes, server; one dirty-reader run per UTC day, deterministic jitter |
| maxBatchOps / maxBatchBytes | 50 / 262144 | 1–200 and 4096–1048576, server advertised to client |
| journalDays / retryMaxSec | 30 / 3600 | 7–90 days and 60–86400 seconds, server |

Validate config on publication and consumption, use bounded defaults on invalid values and test offline cached config. Page and annotation timers start on the local edit. The one-second target measures dispatch eligibility while online; the acknowledgement additionally depends on network and server latency.

## Daily checkpoint and recovery

Adopt existing Drive shards into the ledger before enabling the new writer for an account. Fence legacy writers at cutover. Other record classes can share a book shard: route all publication for a shared shard through one coordinator, preserving unrelated records and tombstones. Use immutable staged files and publish a manifest only after every changed shard at the cutoff is complete. Build from the previous generation plus ordered changes through target_rev, never from mutable current rows beyond the cutoff. Keep the journal until both checkpoint coverage and retention permit pruning. Retain deduplication through the supported replay window; after expiry require bootstrap and reconcile local pending records by stable ID/version before reissuing. If Drive is unavailable beyond retention, preserve uncheckpointed operations and alert on backlog. Repair and retry an interrupted run by job_id. Re-read the committed manifest before collecting unreferenced files. Restore drills must verify an acknowledged change can survive a ledger failure before the nightly backup; define recovery objectives and test independent recovery before production.

## Acceptance scenarios

- Rapid page flips, then one steady second, yield one remote position. Undo at 0.8 s emits no create. Undo after acknowledgement converges to a tombstone on both devices.
- An offline edit survives process death. Replaying after a lost acknowledgement produces one logical change. Concurrent edits to different notes both survive; same-record races converge regardless of delivery order.
- A tablet gets a hint on an unrelated authenticated request, fetches only missing revisions and sees the highlight before Drive changes. Without other traffic the configured fallback poll discovers it.
- A new device and a device with an expired cursor both recover via bootstrap; neither loses pending local edits. Pagination remains consistent while another device writes.
- An idle reader causes no Drive write. A dirty reader gets one daily batch. Inject failure before manifest publication and a racing edit after cutoff; verify both devices can still pull and the next successful checkpoint includes the racing edit.
- Exercise invalid input, revoked sessions, cross-account cursor reuse, configurable thresholds, quota exhaustion, deletion during backup, mixed old/new clients and restoration using synthetic data.

## Worked API example

Phone A has applied revision 120. Its authenticated POST carries a batch such as the example below. The session supplies the reader identity. The numeric values illustrate the proposed wire contract.

```json
{"operations":[{"opId":"018fd313-0654-7562-b346-dc1d9548601f","kind":"position","bookId":"86c50533-bef0-4312-83ef-dac359268003","recordId":"86c50533-bef0-4312-83ef-dac359268003","modifiedAt":1796994000000,"deleted":false,"payload":{"format":"pdf","page":41}}]}
```

The ledger commits revision 121 and returns the accepted opId and head 121. Tablet B includes its applied cursor for 120 on an account request. The response carries `X-Iqra-Need-Sync: true`. Its change pull returns revision 121 and the page locator. B commits the locator and cursor together. Seeing 121 on the POST response alone would be insufficient to advance A's pull cursor because another device may have written revision 119 or 120 while A was offline.

At M0 define versioned schemas per record kind, maximum locator/text size, clock-skew tolerance, replay horizon and deterministic tie-breaking for equal versions. Review the content encryption, independent recovery, checkpoint manifest compatibility with existing backups, and any direct-download authorization change with the owner before implementation.
