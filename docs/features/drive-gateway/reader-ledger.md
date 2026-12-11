# Reader ledger

The v1 schema below is the base. The reading-sync amendment adds reader content, journal and checkpoint tables. Its cost must be measured separately from the thin-ledger baseline. [Reading-change contract](reading-changes.md).


**Status:** Approved design (thin ledger, [state store ADR](../../system/decisions/gateway-state-store-options.md), 10 December 2026); not built · **Mega feature:** [Drive Gateway](README.md) · **Contract:** [state store contract](state-store-contract.md) · **Last reviewed:** 10 December 2026

## Summary

One small SQLite database per reader, inside a Cloudflare Durable Object. It holds only the **hot state** the Gateway needs on every request:

- who the reader is;
- which devices are signed in;
- their encrypted Google key;
- the version of each sync file;
- how much they used in the last 40 days;
- whether they are limited or blocked.

Cold data (event history, monthly totals, audit) lives in the control plane's Postgres and arrives there through the outbox and the [usage pipeline](../control-plane/usage-analytics.md#pipeline).

A Durable Object handles one request at a time per reader. Two devices of the same reader can therefore never race on a counter or a sync file, while different readers run fully in parallel.

All values in the examples are invented.

## Addressing: how a request finds the right ledger

Every reader has exactly one ledger. The Gateway must find it on every request without asking a central database, because a central lookup would be a bottleneck and a cost.

1. **Google gives a permanent ID.** At sign-in, Google's `id_token` contains `sub`, a number that never changes for that Google account, for example `109876543210987654321`. Email can change; `sub` cannot.
2. **The Gateway turns it into a routing key (`rk`).** `rk = base64url(HMAC-SHA-256(routing secret, sub))`, cut to 22 characters, for example `k3Jd9xQ2mP8sLw4ZbT1vYa`. The secret is a Worker secret. Without it, nobody can tell which Google account an `rk` belongs to, so `rk` can appear in logs and in the control plane safely.
3. **Cloudflare maps the name to the object.** `READER_LEDGER.idFromName(rk)` always returns the same Durable Object, anywhere in the world. Cloudflare creates it the first time.
4. **Every later request carries `rk`.**
   - The access JWT has a claim `"rk"`.
   - The refresh token starts with it: `k3Jd9xQ2mP8sLw4ZbT1vYa.s_7f3c.Xq9…`. The Worker splits at the first dot.

`accountId` (a UUID) is a separate, friendly ID created on first sign-in. The app, the control plane and the admin console use it; `rk` is only for routing.

## Write rules

These rules decide every design choice below. A Durable Object bills each row written ([prices](../../system/decisions/gateway-state-store-options.md#prices-used)), so writes are kept low. **Accuracy of Drive budgets, security and data integrity come first**, even where that costs a write.

| Rule | Why |
| --- | --- |
| Anything that spends Drive quota or bytes is counted **durably, before** the Drive call (reserve), and corrected after it (commit) | A crash can only over-count, never under-count |
| A reservation that is never committed **stays counted** at its estimate | No crash or timeout lets a reader exceed a budget |
| Shard integrity comes from **compare-and-swap on `rev` plus copy-on-write files**, not from the lease | A slow or dead writer can never overwrite a committed shard ([sync API](sync-api.md#write-protocol)) |
| Only requests that cost no Drive quota (sync checks, `/me`) are counted in memory, and they're flushed in the next durable write | A lost in-memory count cannot cost Drive quota or money |
| Each durable change is **one `UPDATE` of one row** where possible; tables are `WITHOUT ROWID`, with no secondary indexes on hot tables | Each extra row or index entry is billed |
| A state change and its outbox message are written **in the same transaction** | A message can never be lost or sent for a change that didn't happen |
| Exactly **one alarm** is pending whenever there's work: due outbox rows, an unreported day, a state that expires, or the idle-grant deadline | Reports and messages are delivered even if the reader never comes back |

## Schema

SQLite DDL, version 1. `PRAGMA user_version` holds the schema version; each object migrates itself on first access ([contract › migrations](state-store-contract.md#migrations)). Times are epoch milliseconds (`INTEGER`). JSON is `TEXT`. Only types that map 1:1 to Postgres are used.

```sql
CREATE TABLE account (
  id              INTEGER PRIMARY KEY CHECK (id = 1),        -- single row
  account_id      TEXT    NOT NULL,                          -- UUID v4
  rk              TEXT    NOT NULL,
  email           TEXT    NOT NULL,
  created_at      INTEGER NOT NULL,
  plan            TEXT    NOT NULL DEFAULT 'free',           -- plan code from the control plane
  plan_until      INTEGER,                                   -- NULL = no end
  state           TEXT    NOT NULL DEFAULT 'active'
                  CHECK (state IN ('active','throttled','suspended','blocked','deleting')),
  state_until     INTEGER,
  state_reason    TEXT,                                      -- e.g. ladder_step_2, admin
  ladder_hour     INTEGER,                                   -- epoch hour of the counter below
  ladder_events   INTEGER NOT NULL DEFAULT 0,                -- limit hits in that hour
  flagged_at      INTEGER,                                   -- last ladder step 2, for step 3
  books_folder_id TEXT,                                      -- Iqra folder in My Drive
  adopted_at      INTEGER                                    -- first shard adoption
);

CREATE TABLE google_grant (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_enc       BLOB    NOT NULL,                        -- AES-256-GCM(nonce‖ciphertext)
  key_version       INTEGER NOT NULL,
  scopes            TEXT    NOT NULL,                        -- space separated
  access_enc        BLOB,
  access_expires_at INTEGER,
  granted_at        INTEGER NOT NULL,
  last_refresh_at   INTEGER,
  status            TEXT    NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','invalid'))
);

CREATE TABLE sessions (
  sid               TEXT    PRIMARY KEY,                     -- 's_' + 8 base32 chars
  install_id        TEXT    NOT NULL,
  platform          TEXT    NOT NULL CHECK (platform IN ('web','android')),
  app_version       TEXT    NOT NULL,
  refresh_hash      BLOB    NOT NULL,                        -- SHA-256 of the current token
  prev_refresh_hash BLOB,                                    -- the token before the last rotation
  created_at        INTEGER NOT NULL,
  last_used_at      INTEGER NOT NULL,
  expires_at        INTEGER NOT NULL,                        -- last_used_at + session.idleDays
  revoked_at        INTEGER,
  revoke_reason     TEXT CHECK (revoke_reason IN
                    ('signed_out','signed_out_all','device_limit','token_reuse','admin','expired','deleted'))
) WITHOUT ROWID;

CREATE TABLE shards (
  name          TEXT    PRIMARY KEY,                         -- e.g. library.json
  drive_file_id TEXT    NOT NULL,                            -- the committed file
  rev           INTEGER NOT NULL CHECK (rev >= 1),
  size          INTEGER NOT NULL CHECK (size >= 0),
  updated_at    INTEGER NOT NULL,
  orphan_check  INTEGER NOT NULL DEFAULT 0                   -- 1 = a superseded file may remain in Drive
) WITHOUT ROWID;

CREATE TABLE usage_day (
  day            TEXT    PRIMARY KEY,                        -- 'YYYY-MM-DD', UTC
  minute         INTEGER NOT NULL DEFAULT 0,                 -- epoch minute of the two counters below
  minute_writes  INTEGER NOT NULL DEFAULT 0,                 -- Drive-costing writes in that minute
  minute_units   INTEGER NOT NULL DEFAULT 0,
  drive_units    INTEGER NOT NULL DEFAULT 0,                 -- reserved + committed
  sync_writes    INTEGER NOT NULL DEFAULT 0,
  sync_reads     INTEGER NOT NULL DEFAULT 0,
  sync_conflicts INTEGER NOT NULL DEFAULT 0,
  sync_checks    INTEGER NOT NULL DEFAULT 0,                 -- flushed from memory
  other_requests INTEGER NOT NULL DEFAULT 0,                 -- flushed from memory
  down_count     INTEGER NOT NULL DEFAULT 0,
  down_bytes     INTEGER NOT NULL DEFAULT 0,                 -- daily cap; excludes restore
  restore_bytes  INTEGER NOT NULL DEFAULT 0,
  up_count       INTEGER NOT NULL DEFAULT 0,
  up_bytes       INTEGER NOT NULL DEFAULT 0,
  calendar_calls INTEGER NOT NULL DEFAULT 0,
  shard_bytes_up INTEGER NOT NULL DEFAULT 0,
  limit_hits     TEXT    NOT NULL DEFAULT '{}',              -- {"books.down.bytesPerDay": 2}
  marks          TEXT    NOT NULL DEFAULT '{}',              -- {"books.down.bytesPerDay": {"pct": 75, "at": …}}
  reported_at    INTEGER                                     -- set when the daily report is accepted
) WITHOUT ROWID;

CREATE TABLE restore_grants (
  install_id   TEXT    PRIMARY KEY,
  window_start INTEGER NOT NULL,                             -- 30-day window start
  bytes_used   INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE overrides (
  key        TEXT    PRIMARY KEY,                            -- a limits key, e.g. session.maxDevices
  value      TEXT    NOT NULL,                               -- JSON value
  reason     TEXT    NOT NULL,
  set_by     TEXT    NOT NULL,
  set_at     INTEGER NOT NULL,
  expires_at INTEGER
) WITHOUT ROWID;

CREATE TABLE outbox (
  id         TEXT    PRIMARY KEY,                            -- ULID; also the idempotency key
  kind       TEXT    NOT NULL,                               -- see the message catalogue
  payload    TEXT    NOT NULL,                               -- JSON, schema per kind
  created_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_at    INTEGER NOT NULL
) WITHOUT ROWID;
```

The ledger also keeps **in memory**, never on disk:

- the in-flight shard leases;
- per-minute counts of sync checks and other free requests;
- the unflushed daily counts of those requests;
- the resolved limits for this reader, refreshed when the Worker sends a newer limits version.

### Example rows

`usage_day` for one reader, at 14:06 UTC:

| `day` | `minute_writes` | `drive_units` | `sync_writes` | `sync_checks` | `down_bytes` | `restore_bytes` | `limit_hits` | `marks` | `reported_at` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `2026-12-09` | 0 | 1,650 | 5 | 41 | 12 MB | 0 | `{}` | `{"books.down.bytesPerDay":{"pct":25}}` | 2026-12-10 00:41 |
| `2026-12-10` | 2 | 2,300 | 4 | 38 | 231 MB | 640 MB | `{}` | `{"books.down.bytesPerDay":{"pct":75,"at":…}}` | — |

`shards`:

| `name` | `drive_file_id` | `rev` | `size` | `orphan_check` |
| --- | --- | --- | --- | --- |
| `library.json` | `1AbCdEf…` | 42 | 18,532 | 0 |
| `book-3f9a….json` | `1XyZ98…` | 7 | 4,210 | 1 (the old file's delete failed; the alarm retries it) |

`outbox`:

| `id` | `kind` | `attempts` | `next_at` | Meaning |
| --- | --- | --- | --- | --- |
| `01JF…A1` | `account.created` | 2 | 14:10 | The queue send failed twice; retried at 14:10 |
| `01JF…B7` | `limit.hit` | 0 | now | Ladder evidence for the control plane |

## Budgets: reserve and commit

```mermaid
sequenceDiagram
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    Worker->>Ledger: reserve(op, estimate)
    Ledger->>Ledger: check state, switches, every window incl. this estimate
    Ledger->>Ledger: UPDATE usage_day += estimate (durable)
    Ledger-->>Worker: {resId, estimate}  or 429
    Worker->>Drive: call (capped at the estimate)
    alt finished as estimated
        Note over Worker,Ledger: no commit needed (estimate = actual)
    else used less (interrupted download, smaller upload)
        Worker->>Ledger: commit(resId, actual)
        Ledger->>Ledger: UPDATE usage_day -= (estimate − actual)
    end
```

- **Estimates are upper bounds.** A download reserves the requested range length and 200 units; the Worker stops streaming at that length. An upload reserves its declared size. A sync write reserves its two Drive calls.
- **No under-count.** A crash after reserve leaves the estimate counted. A crash after the Drive call but before an adjusting commit leaves an over-count of at most one operation.
- **`resId`** encodes the reservation's day and estimate (`<day>:<op>:<estimate>:<nonce>`), so a late commit adjusts the right day. A commit is applied at most once: the ledger remembers the last 256 `resId`s in memory, and a commit can only decrease a counter, never below what was committed.
- **Windows checked on reserve:**
  - per minute: `minute_writes`, `minute_units`, reset when `minute` changes, in the same `UPDATE`;
  - per day: the current `usage_day` row;
  - rolling 7 days and month: `SUM` over the last 7 rows or the month's rows. Reads cost $0.001 per million.
- **Thresholds.** If the reservation takes a limit past a configured mark (`usage.thresholds`, default 25/50/75/90/100), the same `UPDATE` records it in `marks`. Marks travel in the daily report. A hit at 100% also increments `limit_hits` and the ladder counters and writes a `limit.hit` outbox row in the same transaction ([limits](limits-and-abuse.md#thresholds)).

## Operations

The ledger's methods, called by the Worker over Durable Object RPC. The typed contract and its errors are in the [state store contract](state-store-contract.md#ledgerclient-the-command-interface).

| Command | Row writes (normal case) | What it does |
| --- | --- | --- |
| `signIn(grant, device)` | first sign-in 3–4 (account, grant, session, outbox) + alarm; later 1–2 | Creates or updates the account and grant; creates a session; enforces the device limit |
| `refresh(token)` | 1 | Rotates the session's refresh token ([sessions](../accounts/sign-in-and-sessions.md#flows)) |
| `authorize(sid)` | 0 | Run inside every command: the session is live, the state allows the request |
| `syncState(ifNoneMatch)` | 0 | `revision = SUM(rev)` over `shards`; counts the check in memory |
| `shardLease(name, baseRev)` | 1 (usage reserve) | In-memory lease (30 s) and a durable reservation; `409` if `rev ≠ baseRev`, `409 shard_locked` if another live lease exists |
| `shardCommit(name, leaseId, baseRev, newFileId, size)` | 1 | `UPDATE shards SET rev = rev + 1, drive_file_id = ? … WHERE name = ? AND rev = ?`; returns the superseded file ID |
| `reserve(op, estimate)` / `commit(resId, actual)` | 1 / 0–1 | Downloads, uploads, restores, calendar calls |
| `googleAccessToken()` | 0, or 1 when refreshed (about once an hour of activity) | Returns the cached token or refreshes it; `invalid_grant` sets `status = invalid` |
| `admin.*` (plan, state, overrides, revoke, export) | 1–2 + outbox | From the internal API |
| `alarm()` | 1–3 | See below |

### Alarm

Exactly one alarm is pending while any of these exist. Its time is the earliest of:

- the next `outbox.next_at`;
- the daily report time for any unreported past day: next day 00:05 UTC plus a jitter of 0–180 minutes from `rk`, which spreads the load;
- `state_until`, or an override's `expires_at`;
- the idle-grant deadline (`last session use + 180 days`).

The handler, in order:

1. **Outbox.** Send due rows to the `cp-inbox` queue (one `sendBatch`). Delete each accepted row. On failure, `attempts + 1` and `next_at` backs off 1, 2, 4… minutes, up to 60.
2. **Daily reports.** For each past day with `reported_at IS NULL`, flush in-memory counts and send a `usage.daily` message. Set `reported_at` when the queue accepts it.
3. **Expiries.** Throttles, suspensions and overrides past their time end; each writes an outbox row.
4. **Orphans.** For each shard with `orphan_check = 1`, delete superseded files and clear the flag.
5. **Pruning.** Delete reported `usage_day` rows older than 40 days, and sessions revoked or expired more than 7 days ago.
6. **Idle grant.** No session used for 180 days: delete the Google grant and mark the account so the next sign-in asks for consent.
7. **Reschedule.** The handler catches its own errors and always reschedules, because Cloudflare retries a failing alarm only 6 times.

Alarms run at least once ([Cloudflare](https://developers.cloudflare.com/durable-objects/api/alarms/)). Every step is idempotent: messages carry their ULID, and the control plane ignores duplicates.

## Writes per active reader per day (planning)

| Source | Writes |
| --- | --- |
| 3 shard writes × (lease reservation + commit) | 6 |
| 1 book transfer (reserve; commit only when interrupted) | 1–2 |
| Token refreshes (60-minute access token) | 1.5 |
| Daily report (`reported_at`) + alarm | 2 |
| Marks, hits, ladder, outbox | ≈ 0.2 |
| **Total** | **≈ 11**, or about 64 per MAU per month |

The proof of concept measures the real figure ([plan › M2](../../plans/backend/README.md#milestones)).

## Rules and edge cases

- **Lost ledger** (a bug, or storage lost): Cloudflare keeps 30 days of point-in-time recovery for SQLite-backed objects ([docs](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)), and support can restore one reader's ledger. Without a restore:
  - the reader signs in again;
  - the first `GET /sync/state` re-adopts the shards with one Drive listing;
  - today's Drive counters start at 50% of each daily limit, so a lost ledger cannot reset a budget. The 7-day and monthly windows are rebuilt from the control plane's daily reports through `PUT /internal/readers/{rk}/usage-seed`.

  No reading data is lost, because Drive and the devices hold it.
- **Key rotation:** `key_version` lets two encryption keys coexist. Each ledger re-encrypts with the new key on its next grant write.
- **Email change at Google:** `email` updates at the next sign-in; `rk` does not change.
- **A script hammering one reader:** in-memory limits reject free requests, and durable budgets reject costly ones, before any Drive call. One object handles about 1,000 requests a second.
- **Concurrent requests from one reader** are serialised by the object. An `await` on Drive does not hold the object: the reservation is already written, so other requests proceed.
- **Size:** about 16 KB per reader, including SQLite's 12 KB base. Readers idle for 180 days keep only `account` and `shards` rows.
