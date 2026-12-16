# Limits, governor and abuse protection

**Status:** default values Approved ([ADR budgets](../../system/decisions/adr-drive-gateway.md#budgets-and-limits)); mechanics Approved with the thin ledger (10 December 2026) · **Mega feature:** [Drive Gateway](README.md) · **Last reviewed:** 10 December 2026

## Summary

Three layers protect Iqra:

1. **Per-reader budgets** in the ledger, enforced on every request.
2. **A project governor** that keeps total use inside Google's per-minute quota and daily egress.
3. **An automatic protection ladder** that throttles, then suspends, accounts that keep hitting limits.

App-side limits ([sync policy](../sync/sync-policy.md)) only keep honest clients efficient. The Gateway is the security boundary.

## Where limits come from

| Source | Holds | Changes take effect |
| --- | --- | --- |
| Worker code defaults | Every key with a safe range, like the app's `NUMBER_SPECS` | Deploy |
| Server limits object | Values per plan, global kill switches | ≤ 60 s: each Worker instance caches it for 60 s from a `Control` Durable Object |
| Ledger `overrides` | Per-reader values set from the admin console, with a reason | Next request |

Every change to the limits object or to an override is audited in the control plane.

## What protects money, and what protects availability

| Risk | Protection | Failure mode |
| --- | --- | --- |
| **Cloudflare bill** (requests, rows, CPU) | Per-reader budgets in the ledger. In-memory rate limits for free requests. Workers Free hard limits until revenue, then Cloudflare spending limits and budget alerts ([cost model](../../system/cost-model-and-billing-protection.md)) | Fails closed: an over-budget request gets `429` before any Drive call or extra write |
| **Google bill** | Drive stays on the Standard Tier with no billing account, which never bills | None: an overrun is throttled by Google, not billed |
| **Drive quota availability for everyone** | Per-reader Drive budgets (exact, durable reserve) and the project governor (approximate) | The governor fails safe to `defer` after a restart; Google's own `429` is the hard backstop |

## Per-reader budgets

Counted in the ledger's `usage_day` with durable reserve and commit ([reader ledger › budgets](reader-ledger.md#budgets-reserve-and-commit)). A crash can only over-count. Limits are resolved in this order: ledger override, then plan values from the limits object, then code defaults.

## Thresholds

`usage.thresholds` (default `[25, 50, 75, 90, 100]`, configurable in the limits object) marks how close a reader came to each limit.

- Crossing a mark is recorded in `usage_day.marks` in the same write as the reservation. It costs no extra write.
- Marks below 100 travel in the next daily report. They're for analytics, not enforcement.
- Reaching 100% is a **limit hit**. The request gets `429`, `limit_hits` and the ladder counters go up, and a `limit.hit` message is queued at once.
- The control plane turns marks and hits into [threshold analytics](../control-plane/usage-analytics.md#limits-and-thresholds).

## Governor

- 16 `Governor` Durable Objects, chosen by `rk`, keep per-minute Drive units and per-day egress bytes.
- Each Worker instance adds up its own Drive use and reports it to its governor shard every 10 seconds or 100 requests, whichever comes first.
- The governor's level comes back with the reply: `normal`, `defer` (≥ 70% of a Google limit) or `essential` (≥ 90%).
- **Durability:** each shard keeps the current minute in memory and writes one row with its minute and day totals at most every 5 seconds (about 8M writes a month for all 16 shards).
- **Restart:** a restarted shard reloads its day totals, then answers `defer` until its current minute ends, because the minute's counts may be lost. Unreported Worker counts are lost with their isolate, at most 10 seconds' worth.
- **Lag:** the level is approximate and lags by up to about 10 seconds. To cover that, any Google `429` or `rateLimitExceeded` switches the instance to `essential` for 60 seconds at once.
- `defer` refuses restores, prefetch and uploads over 50 MB with `503 busy`. `essential` admits only opening the current book and saving edits.
- The governor reports daily totals to the control plane through the `cp-inbox` queue (`governor.daily`).

## Protection ladder

| Step | Trigger | Action | Undo |
| --- | --- | --- | --- |
| 1 | A request over a budget | `429` with `Retry-After`; `limit_events` +1 | Automatic when the window resets |
| 2 | 3 limit events in an hour, or more than 3× the median daily units | `throttled` for 24 hours at half the budget; flagged for review | Automatic, or admin |
| 3 | Flagged again within 7 days, or more than 10× the median | `suspended` for 72 hours | Automatic, or admin |
| 4 | Admin decision with a recorded reason | `blocked`; sessions revoked; Google grant revoked and deleted | Admin only |

The ladder state lives in the ledger's `account` row (`ladder_hour`, `ladder_events`, `flagged_at`), written only when a limit is hit. The medians come from the control plane's daily rollups ([analytics](../control-plane/usage-analytics.md)) and are pushed to the limits object once a day. Until there is enough data, fixed floors apply: 5,000 units and 100 MB a day.

**Sign-up signals.** These are soft: they log and slow sign-ups, never refuse them. More than 3 new accounts from one install, or from one IPv4 /24 or IPv6 /48, in 30 days adds a 10-second delay to sign-in and flags the accounts. The install ID and network are stored only as salted hashes.

## Scenarios (acceptance)

1. Given a script that calls `PUT /sync/shards` in a loop, then after 10 writes in a minute it gets `429`. After three such minutes in an hour the account is `throttled`, with no Drive call made for any rejected request.
2. Given the project at 92% of its per-minute quota, then opening a book and saving edits still work, and a restore gets `503 busy`.
3. Given an admin block, then the reader's next request is refused, and a copied refresh token fails at its next use.
4. Given a limits change from the admin console, then every Worker instance applies it within 60 seconds and the audit log shows who made it and why.
5. Given the ledger is killed between a download's reserve and its Drive call, when the reader retries, then the reserved bytes are still counted and the reader cannot exceed the daily cap.
6. Given a governor shard restarts at 85% of the per-minute quota, then it answers `defer` until the minute ends and no restore starts in that minute.
7. Given a reader passing 25%, 50% and 75% of `books.down.bytesPerDay` in one day, then the day's report carries the three marks with their times, and no extra row write happened for them.

## Configuration

All keys in the [ADR budgets table](../../system/decisions/adr-drive-gateway.md#budgets-and-limits), plus `governor.deferAt` 0.7, `governor.essentialAt` 0.9, `ladder.throttleEvents` 3, `ladder.throttleMedianX` 3, `ladder.suspendMedianX` 10, `ladder.suspendHours` 72, `signup.softLimit` 3, `usage.thresholds` [25, 50, 75, 90, 100], `governor.persistSec` 5.
