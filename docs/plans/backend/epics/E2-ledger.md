# E2 Ledger, budgets and protection (Lane B)

Extend migrations and alarm dispatch with journal, materialized records and resumable checkpoint state. Verify atomic acknowledgement, isolation and deletion. [Reading-change contract](../../../features/drive-gateway/reading-changes.md).


**After M0.** E2.1 comes first in this lane; E2.2–E2.6 then run in parallel by file. [Master plan](../README.md)

Main specs: [Reader ledger](../../../features/drive-gateway/reader-ledger.md), [Limits and abuse](../../../features/drive-gateway/limits-and-abuse.md), [State store contract](../../../features/drive-gateway/state-store-contract.md), [State store ADR › decision](../../../system/decisions/gateway-state-store-options.md#decision).

---

## E2.1 Ledger runtime: Durable Object, migrations, dispatcher, authorize

**Effort** 5 · **Type** feature · **Depends on** E0.3

**Purpose.** Create the `ReaderLedger` Durable Object that every command runs in, so other tasks only add modules.

**Scope:**

- **The `ReaderLedger` class:** an RPC entry point per `LedgerClient` command, which dispatches to registered modules and runs each command in `ctx.storage.transactionSync`.
- **`SqliteLedgerRepository`** for the account, state and overrides parts.
- **The migration runner** (`PRAGMA user_version`; DDL v1 from the [schema](../../../features/drive-gateway/reader-ledger.md#schema)).
- **`authorize`:** session live, state, switches.
- **The `DoLedgerClient` adapter** used by the Worker (`idFromName(rk)`).
- **The `Control` Durable Object** holding the limits object and switches, cached 60 s per isolate, and `PUT /internal/switches`.

**Touches:**

- `adapters/cloudflare/ledger/ReaderLedger.ts`, `migrations.ts`, `registry.ts`, `account.repo.ts`;
- `adapters/cloudflare/control/*`;
- `core/authorize.ts`, `core/limits.ts` (resolution order: override → plan → default).

**Errors:** `401 session_revoked`, `403 account_suspended {until, reasonCode}`, `403 feature_disabled {retryAfterSec}`.

**Edge cases:**

- A first request after a deploy migrates once.
- A failed migration aborts the request with `500` and does not set the version.
- An unknown command gives `400`.

**Tests:**

- The contract suite runs against `DoLedgerClient` in workerd.
- Migration from an empty object and an idempotent rerun.
- `authorize` table tests.
- A switch change seen within 60 s.

**Manual review:** on Dev, `PUT /internal/switches {"sync.enabled": false}` (signed); then `/v1/sync/state` gets `403 feature_disabled` within 60 s; switch it back.

**Done when:** the contract suite is green against both `FakeLedger` and the Durable Object.

---

## E2.2 Usage: reserve and commit, windows, limits

**Effort** 7 · **Type** feature · **Depends on** E2.1

**Purpose.** Make every Drive-costing operation counted durably before it happens, so no crash or modified client can exceed a budget.

**Scope:**

- `usage_day` repository and the rules in [budgets: reserve and commit](../../../features/drive-gateway/reader-ledger.md#budgets-reserve-and-commit):
  - minute, day, rolling 7-day and month windows;
  - in-memory counters for free requests (`ShortWindowCounter`), flushed into the next durable update.
- `reserve(op, estimate)` and `commit(resId, actual)`, with at-most-once and decrease-only semantics.
- `restore_grants`.
- `usageToday` and `usageMonth` for `/me`.
- `PUT /internal/readers/{rk}/usage-seed`.

**Touches:** `core/usage/*`, `adapters/cloudflare/ledger/usage.repo.ts`, `adapters/cloudflare/ledger/windows.ts`.

**Errors:** `429 rate_limited {limit, retryAfterSec}`, where `retryAfterSec` is the window reset.

**Edge cases:**

- A reservation that crosses midnight: `resId` carries its day.
- A commit after the row was pruned is ignored.
- A commit with actual > estimate is clamped and logged.
- Overrides with `expires_at`.

**Tests:**

- Property tests: after any sequence of reserve, commit and crash, the counter ≥ the sum of actual use and ≤ the sum of estimates.
- Window boundaries.
- Free-request flush.
- Failure injection: kill the object between reserve and Drive (in workerd, `abort` the object); the reservation stays.

**Manual review:** with a test account, set an override `books.down.bytesPerDay = 1 MB`. Download a 3 MB synthetic file twice. The second gets `429`. `GET /internal/readers/{rk}` shows the reservation counted.

**Done when:** [limits](../../../features/drive-gateway/limits-and-abuse.md#scenarios-acceptance) scenarios 1 and 5 pass.

---

## E2.3 Thresholds, limit hits and the protection ladder

**Effort** 5 · **Type** feature · **Depends on** E2.2

**Scope:**

- `usage.thresholds` marks in the same update;
- `limit_hits`;
- `limit.hit` outbox messages;
- ladder steps 2 and 3 using `account.ladder_*`, with the medians from the limits object;
- automatic expiry;
- admin state changes (`POST /internal/readers/{rk}/state`);
- `account.state` and `abuse.flag` messages.

Spec: [Thresholds](../../../features/drive-gateway/limits-and-abuse.md#thresholds), [Protection ladder](../../../features/drive-gateway/limits-and-abuse.md#protection-ladder).

**Touches:** `core/protection/*`, `adapters/cloudflare/ledger/protection.repo.ts`.

**Tests:**

- Marks recorded once per mark per window.
- Configured thresholds change the marks.
- Ladder transitions in a table test.
- Suspension expiry by alarm (with E2.4) or on access.
- Limits scenarios 1, 3 and 7.

**Manual review:** run the scripted-loop scenario from the limits page on Dev and watch the state move to `throttled` through `GET /internal/readers/{rk}`.

---

## E2.4 Alarm, outbox, daily report and the queue producer

**Effort** 5 · **Type** feature · **Depends on** E2.2

**Purpose.** Deliver every message and daily report, even for readers who never come back.

**Scope:**

- **The [alarm](../../../features/drive-gateway/reader-ledger.md#alarm) scheduler:** a single pending alarm, earliest of its causes.
- **The handler steps 1–7:** outbox send to the `cp-inbox` queue (`sendBatch`); `usage.daily` reports with `reported_at`; expiries; orphans (calls `DriveClient.delete`); pruning; idle grant.
- **Backoff,** and catching its own errors.
- **The `EventSink` adapter** for Queues.

**Touches:** `adapters/cloudflare/ledger/alarm.ts`, `adapters/cloudflare/queue/producer.ts`, `core/reporting/*`.

**Edge cases:**

- The queue is unavailable: rows stay, `next_at` backs off.
- An alarm runs twice: steps are idempotent.
- A reader with no activity schedules no daily alarm.
- A report for a day with only flushed free requests still sends.

**Tests:**

- A fake clock advances days, and reports are produced once per active day.
- With the queue failing for 3 hours, nothing is lost.
- Exactly one alarm stays set.

**Manual review:** on Dev, use a test account once, then wait past the next 00:05 UTC plus jitter, or run the alarm through a test hook enabled only in Dev. Check that the `cp-inbox` queue (dashboard) received `usage.daily`.

**Done when:** limits scenario 7 and analytics scenario 2 (with E6.2) pass.

---

## E2.5 Governor shards

**Effort** 5 · **Type** feature · **Depends on** E2.1

**Scope:**

- **16 `Governor` objects:** per-minute units and per-day egress, persisted every 5 s.
- **Restart:** answer `defer` until the minute ends.
- **Per-isolate reporting:** every 10 s or 100 requests.
- **Levels:** `normal`, `defer`, `essential`.
- **The 60 s `essential` latch** on any Google `429`.
- **The `GovernorPort` adapter.**
- **`governor.daily` messages** from a daily cron.

Spec: [Governor](../../../features/drive-gateway/limits-and-abuse.md#governor).

**Touches:** `adapters/cloudflare/governor/*`, `core/governor/*`, `src/http/middleware/governor.ts`.

**Tests:** level thresholds; restart behaviour (limits scenario 6); latch on `429`; `503 busy` for deferrable operations only.

**Manual review:** set `governor.deferAt` to 0.0001 on Dev. A restore download gets `503 busy`, and opening a book still works. Reset it.

---

## E2.6 Account deletion and admin commands (Gateway side)

**Effort** 4 · **Type** feature · **Depends on** E2.4, E1.2

**Scope:**

- `DELETE /v1/account`: `state = deleting`, revoke sessions, `202`.
- Deletion alarm steps: optional `appDataFolder` wipe, Google revoke, `account.deleted`, then `deleteAll()`.
- Internal admin commands: plan, limits overrides, state, sessions revoke, export.

Spec: [data retention › deletion flow](../../../features/accounts/data-retention.md#deletion-flow), [API › internal](../../../features/drive-gateway/api.md#internal).

**Touches:** `core/account/*`, `adapters/cloudflare/ledger/deletion.ts`, `src/http/internal/*`.

**Tests:** [data retention](../../../features/accounts/data-retention.md#scenarios-acceptance) scenarios 1–2; export round trip against the contract suite.

**Manual review:** delete a test account on Dev with and without wiping. Check Drive: books are present in both cases, and shards are gone only when wiped. The Google account's third-party access page no longer lists the app.
