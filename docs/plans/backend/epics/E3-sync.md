# E3 Sync (Lane C)

**After M0.** Build against `FakeLedger` and `FakeDrive` until E2.1 and E2.2 land. [Master plan](../README.md)

Main specs: [Sync API](../../../features/drive-gateway/sync-api.md) (especially the [write protocol](../../../features/drive-gateway/sync-api.md#write-protocol)), [Reader ledger › shards](../../../features/drive-gateway/reader-ledger.md#schema), [Gateway API › sync](../../../features/drive-gateway/api.md#sync), [Sync policy](../../../features/sync/sync-policy.md).

---

## E3.1 Sync state, shard reads and adoption

**Effort** 5 · **Type** feature · **Depends on** E0.3 (E2.2 for real budgets)

**Purpose.** Answer "did anything change?" without Drive, and serve shards.

**Scope:**

- **`GET /v1/sync/state`:** `304` when `If-None-Match` equals the revision (`SUM(rev)`); otherwise `{revision, shards}`. Counted as a free request in memory.
- **`GET /v1/sync/shards/{name}`:**
  - reserve 200 units;
  - stream the committed file (`ETag: "<rev>"`, `Cache-Control: private, no-store`);
  - on a Drive `404`, re-read the shard row once.
- **Adoption** on the first state call when `shards` is empty and `adopted_at` is null:
  - one `files.list` of `appDataFolder` (100 units, reserved), creating rows with `rev = 1`;
  - if several files share a name, the newest `modifiedTime` wins and the others are queued for orphan deletion after 1 hour;
  - unknown non-shard files are ignored.

**Touches:** `src/http/sync/state.ts`, `src/http/sync/read.ts`, `core/sync/state.ts`, `core/sync/adopt.ts`, `adapters/cloudflare/ledger/shards.repo.ts` (read and adopt functions), `adapters/google/drive.ts` (list, download).

**Errors:** `404 not_found` (no such shard), `429`, `403`, `502 google_error`.

**Tests:**

- Sync scenarios 1 and 5.
- Adoption with duplicate names.
- A download retried once after a `404`.
- Streaming never buffers whole files (assert that memory stays flat for a 6 MB shard in workerd).

**Manual review:** with a test account that has old-style shards in Drive (created by the current app), call `/v1/sync/state`. It lists every shard with `rev 1`, and Drive's activity shows no file changed.

---

## E3.2 Copy-on-write writes, lease, commit, batch, orphans

**Effort** 7 · **Type** feature · **Depends on** E3.1

**Purpose.** Make shard writes safe against every race and crash ([write protocol](../../../features/drive-gateway/sync-api.md#write-protocol)).

**Scope:**

- **`PUT /v1/sync/shards/{name}`:**
  - validation per [G1](../../../features/drive-gateway/sync-api.md#decision-g1-who-merges-approved);
  - `shardLease`: the in-memory lease plus a durable reservation of 2 Drive writes;
  - create a new file in `appDataFolder` (multipart, streamed, cut at `sync.shard.maxBytes`, `sync.drive.timeoutSec`);
  - `shardCommit` CAS;
  - on success, delete the old file after the response (`ctx.waitUntil`); on failure, set `orphan_check`;
  - on a lost CAS, delete the new file and return `409 conflict {rev}`.
- **Create** with `If-Match: "0"`.
- **`409 shard_locked`** while a live lease exists.
- **`POST /v1/sync/batch`:** up to 10 shards, 8 MB in total; each item runs the same protocol independently.

**Touches:** `src/http/sync/write.ts`, `src/http/sync/batch.ts`, `core/sync/write.ts`, `adapters/cloudflare/ledger/shards.repo.ts` (lease and commit functions only), `adapters/google/drive.ts` (create, delete).

**Edge cases:** every row of the write-protocol failure table, plus:

- a body over the limit: the stream is aborted, `413`, and the new file is deleted;
- the Drive create succeeds but returns no ID (timeout): treat it as an orphan and let adoption clean up;
- a batch with a mix of conflicts and successes.

**Tests:** sync scenarios 2, 3, 4, 6 and 7, with `FakeDrive` latency and failure injection:

- kill after create;
- a slow create past the lease;
- concurrent writers;
- a failed delete;
- a commit lost to a racer.

Property test: after random interleavings of two writers, the committed file always holds a complete content that one writer sent, and no committed content is ever overwritten.

**Manual review:**

1. Two browsers with the Dev app build on the Gateway, both offline.
2. Edit different notes in the same book on each.
3. Bring both online.
4. Both notes exist on both, and Drive's `appDataFolder` (inspected through the internal export) holds one file per shard.

**Done when:** the property test runs 10,000 interleavings green in CI.
