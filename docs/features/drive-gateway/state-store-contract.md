# State store contract

M0 must add transactional append, changesAfter, consistent snapshot and checkpoint operations to LedgerClient and its contract suite. Extend migrations, deletion, recovery and encrypted export scope. [Reading-change contract](reading-changes.md).


**Status:** Approved direction (owner, 10 December 2026: keep the Gateway portable to PostgreSQL-only or PostgreSQL + Redis); interfaces Proposed for review at milestone M0 · **Mega feature:** [Drive Gateway](README.md) · **Last reviewed:** 10 December 2026

## Purpose

Today the reader state lives in a Durable Object ([reader ledger](reader-ledger.md)). A later move to PostgreSQL-only or PostgreSQL + Redis must replace **adapters only**, not the Gateway's business rules. Only one store is built now, and there is no migration system yet. This page defines the seams that keep that move cheap.

## Layers

```text
gateway/src/
  http/        routes, request validation, JWT, streaming        → depends on core + ports
  core/        pure rules: budgets, thresholds, ladder, sessions,   no I/O, no Cloudflare types,
               shard CAS decisions, limits resolution             no Date.now() (Clock port)
  ports/       TypeScript interfaces (this page)
  adapters/
    cloudflare/  ReaderLedger DO (SQLite repo + in-memory windows), Governor DO, Queue sink
    google/      Drive, Calendar, OAuth clients
packages/contracts/  OpenAPI, message JSON Schemas, error codes, limits keys (shared with the control plane)
```

**Rules:**

- `core/` imports nothing from `adapters/` or `cloudflare:*`. A lint rule (`no-restricted-imports`) enforces it.
- `http/` talks to reader state only through `LedgerClient`. It never sees SQL, Durable Object stubs or row shapes.
- Every time and ID comes through the `Clock` and `Ids` ports, so tests are deterministic.

## Ports

### `LedgerClient`: the command interface

The Worker calls these commands. With Durable Objects, each command is one RPC to the reader's object, which runs `LedgerService(core, SqliteLedgerRepo)` inside one transaction. With PostgreSQL, the same `LedgerService` would run in the Worker over `PgLedgerRepo`, inside `BEGIN … SELECT … FOR UPDATE` on the reader's row.

```ts
interface LedgerClient {
  signIn(rk: Rk, input: SignInInput): Promise<SignInResult>;            // grant + session
  refresh(rk: Rk, token: string, device: DeviceInfo): Promise<RefreshResult>;
  signOut(rk: Rk, ctx: Ctx, scope: 'this' | 'all'): Promise<void>;
  me(rk: Rk, ctx: Ctx): Promise<MeView>;
  syncState(rk: Rk, ctx: Ctx, ifNoneMatch?: number): Promise<SyncState | 'not-modified'>;
  shardRead(rk: Rk, ctx: Ctx, name: string): Promise<ShardRead>;        // file id + reservation
  shardLease(rk: Rk, ctx: Ctx, name: string, baseRev: number): Promise<Lease>;
  shardCommit(rk: Rk, ctx: Ctx, c: ShardCommit): Promise<ShardCommitted>;
  reserve(rk: Rk, ctx: Ctx, op: CostedOp): Promise<Reservation>;
  commit(rk: Rk, ctx: Ctx, resId: string, actual: Actual): Promise<void>;
  googleAccessToken(rk: Rk, ctx: Ctx): Promise<GoogleToken>;            // never leaves the Worker
  admin(rk: Rk, cmd: AdminCommand): Promise<AdminResult>;               // plan, state, overrides, revoke, usage-seed
  exportState(rk: Rk): Promise<LedgerExportV1>;
  deleteAccount(rk: Rk, ctx: Ctx, opts: { wipeAppData: boolean }): Promise<DeletionTicket>;
}

type Ctx = { sid: string; installId: string; requestId: string; limitsVersion: number; now: number };
```

Every command first runs `authorize`: the session is live, and the account state and server switches allow the command. Failures are typed, not thrown strings:

```ts
type LedgerError =
  | { code: 'session_revoked' | 'token_expired' | 'reauth_required' }
  | { code: 'account_suspended'; until: number | null; reasonCode: string }
  | { code: 'feature_disabled'; retryAfterSec: number }
  | { code: 'rate_limited'; limit: LimitKey; retryAfterSec: number }
  | { code: 'conflict'; rev: number } | { code: 'shard_locked'; retryAfterSec: number }
  | { code: 'not_found' } | { code: 'too_large'; maxBytes: number };
```

The HTTP mapping is in the [Gateway API › errors](api.md#conventions).

### `LedgerRepository`: storage operations used by `LedgerService`

Small, row-shaped and transactional: `getAccount`, `putAccount`, `getGrant`, `putGrant`, `getSession`, `listSessions`, `putSession`, `getShard`, `listShards`, `casShard(name, baseRev, next)`, `getUsageDays(from, to)`, `applyUsage(day, delta, marks, hits)`, `getRestoreGrant`, `putRestoreGrant`, `getOverrides`, `putOverride`, `enqueue(message)`, `dueOutbox(now)`, `ackOutbox(ids)`, `scheduleWake(at)`.

- **Durable Objects:** SQLite statements inside `ctx.storage.transactionSync`; `scheduleWake` is `setAlarm`.
- **Future PostgreSQL:** the same tables keyed by `rk` (`PRIMARY KEY (rk, …)`); `scheduleWake` is a `wake_at` column scanned by a scheduler.

### Other ports

| Port | Today (Cloudflare) | Future option |
| --- | --- | --- |
| `ShortWindowCounter`: per-minute counts of free requests | In-memory map in the reader's object | Redis `INCR` + `EXPIRE`, or the Workers Rate Limiting binding |
| `GovernorPort`: report usage, get the level | Governor Durable Objects (16 shards) | A Redis hash, or a Postgres row per shard |
| `EventSink`: send outbox messages | Cloudflare Queue `cp-inbox` | Direct HTTPS to the control plane, or any queue |
| `LimitsSource`: the limits object and switches | `Control` Durable Object, cached 60 s per isolate | A Postgres table, cached |
| `DriveClient`, `CalendarClient`, `OAuthClient` | `fetch` to Google | Unchanged |
| `Clock`, `Ids`, `Crypto` | Workers runtime | Unchanged |

## Ledger commands, data and messages are versioned

- **Commands** carry no store detail. Adding a field is backward compatible. Removing one needs a new command name.
- **Messages** to the control plane follow the JSON Schemas in `packages/contracts/messages/` (catalogue in [usage analytics › messages](../control-plane/usage-analytics.md#message-catalogue)). Each message has `id` (ULID), `kind`, `v`, `at` and `rk` or `accountId`.
- **Storage schema:** [reader ledger › schema](reader-ledger.md#schema), version 1.

## Migrations

- Each object runs pending migrations on its first request after a deploy: `PRAGMA user_version` → apply steps `n+1…m` in one transaction.
- Steps must be **expand-only** while old code may still run: add columns with defaults, add tables. Removing a column is a later step, once every object has run the expanding one.
- Idle objects migrate when next used. A migration must therefore stay in the code until the control plane's register shows no object below that version. Objects report `schemaVersion` in each daily report.
- No backfill across readers. Data that must change for everyone is changed lazily, on next access.

## Export and portability of data

`exportState(rk)` returns `LedgerExportV1`, a versioned JSON document:

```json
{
  "format": "iqra.ledger-export", "v": 1, "exportedAt": 1765360000000,
  "account": { "accountId": "5b1e…", "rk": "k3Jd…", "plan": "free", "state": "active", "createdAt": 1765270000000 },
  "googleGrant": { "refreshEnc": "base64…", "keyVersion": 2, "scopes": "drive.file drive.appdata", "status": "ok" },
  "sessions": [ { "sid": "s_7f3c", "installId": "dev-9c1e", "platform": "android", "refreshHash": "hex…", "expiresAt": 1770540000000 } ],
  "shards": [ { "name": "library.json", "driveFileId": "1AbC…", "rev": 42, "size": 18532 } ],
  "usageDays": [ { "day": "2026-12-10", "driveUnits": 2300, "downBytes": 242221056 } ],
  "restoreGrants": [], "overrides": [], "outbox": []
}
```

- Encrypted fields stay encrypted. The keys are Worker secrets, and moving them is an operations step, not a data step.
- `GET /internal/readers/{rk}/export` (signed) returns it for one reader. A bulk export walks the control plane's account register, which knows every `rk`.
- An import into another store is the reverse mapping. It's not built now.

## Contract tests

`gateway/test/contract/ledger.contract.ts` is one suite of behaviour tests run against every `LedgerClient` implementation; today that is the Durable Object only. It covers:

- every command's success and error cases;
- reserve and commit arithmetic;
- compare-and-swap under concurrency;
- refresh-token reuse;
- threshold marks;
- outbox and alarm delivery;
- export round trip.

A future PostgreSQL adapter is accepted when it passes the same suite.

## What stays Cloudflare-specific, on purpose

- Streaming through the Worker and the Durable Object placement near the reader.
- In-memory per-reader windows. A Postgres port would use Redis or the Rate Limiting binding for these, which the `ShortWindowCounter` port allows.
- Alarm-based wake-ups.

These sit behind the ports above, so moving changes the adapters and the deployment, not `core/`.
