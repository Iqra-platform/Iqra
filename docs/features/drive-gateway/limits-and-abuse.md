# Limits, governor and abuse protection

**Status:** default values Approved ([ADR budgets](../../system/decisions/adr-drive-gateway.md#budgets-and-limits)); mechanics Proposed · **Mega feature:** [Drive Gateway](README.md) · **Last reviewed:** 9 December 2026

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

## Governor

- 16 `Governor` Durable Objects, chosen by `rk`, keep per-minute Drive units and per-day egress bytes.
- Each Worker instance adds up its own use and reports it to its governor shard every 10 seconds or 100 requests, whichever comes first. The governor's level comes back with the reply: `normal`, `defer` (≥ 70% of a Google limit) or `essential` (≥ 90%).
- The level is approximate: it lags by up to about 10 seconds. To cover that lag, any Google `429` or `rateLimitExceeded` switches the instance to `essential` for 60 seconds at once.
- `defer` refuses restores, prefetch and large uploads with `503 busy`. `essential` admits only opening the current book and saving edits.

## Protection ladder

| Step | Trigger | Action | Undo |
| --- | --- | --- | --- |
| 1 | A request over a budget | `429` with `Retry-After`; `limit_events` +1 | Automatic when the window resets |
| 2 | 3 limit events in an hour, or more than 3× the median daily units | `throttled` for 24 hours at half the budget; flagged for review | Automatic, or admin |
| 3 | Flagged again within 7 days, or more than 10× the median | `suspended` for 72 hours | Automatic, or admin |
| 4 | Admin decision with a recorded reason | `blocked`; sessions revoked; Google grant revoked and deleted | Admin only |

The medians come from the governor's daily totals. Until there is enough data, fixed floors apply: 5,000 units and 100 MB a day.

**Sign-up signals.** These are soft: they log and slow sign-ups, never refuse them. More than 3 new accounts from one install, or from one IPv4 /24 or IPv6 /48, in 30 days adds a 10-second delay to sign-in and flags the accounts. The install ID and network are stored only as salted hashes.

## Scenarios (acceptance)

1. Given a script that calls `PUT /sync/shards` in a loop, then after 10 writes in a minute it gets `429`. After three such minutes in an hour the account is `throttled`, with no Drive call made for any rejected request.
2. Given the project at 92% of its per-minute quota, then opening a book and saving edits still work, and a restore gets `503 busy`.
3. Given an admin block, then the reader's next request is refused, and a copied refresh token fails at its next use.
4. Given a limits change from the admin console, then every Worker instance applies it within 60 seconds and the audit log shows who made it and why.

## Configuration

All keys in the [ADR budgets table](../../system/decisions/adr-drive-gateway.md#budgets-and-limits), updated by the [Unified Sync & Tier Strategy ADR](../../system/decisions/adr-unified-sync-and-monetization.md) (20–21 December 2026: `session.maxDevices` `5` Free / `10` Subscriber anti-sharing safety ceiling; `books.down.bytesPerDay` `300 MB` Free / `1.5 GB` Subscriber; `books.down.bytesPer7Days` `1 GB` Free / `6 GB` Subscriber; `books.restore.bytesPer30Days` `2 GB` Free / `5 GB` Subscriber, max `20 GB`; global `sync.live.switch` `true`; `sync.live.maxSocketsPerReader` `0` Free / `10` Subscriber, range `0–20`, which gates per-plan live sync eligibility without a separate boolean key; `sync.live.peerTtlSec` `600`, range `60–3600`; pre-live custom plan snapshots default `sync.live.*` to Free `0` sockets until explicitly configured), plus `governor.deferAt` 0.7, `governor.essentialAt` 0.9, `ladder.throttleEvents` 3, `ladder.throttleMedianX` 3, `ladder.suspendMedianX` 10, `ladder.suspendHours` 72, `signup.softLimit` 3.
