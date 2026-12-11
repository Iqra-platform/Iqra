# Usage analytics

**Status:** Approved scope (owner, 10 December 2026); design Proposed for review at milestone M0 · **Mega feature:** [Control plane](README.md) · **Last reviewed:** 10 December 2026

## Purpose

Show whether limits and plans fit real use: who reaches which limit, how often limits block readers, what each reader and plan costs, which operations use the most, how use trends over time, and how normal use differs from suspected abuse.

The design keeps **one message per active reader per day** and never sends individual requests to Postgres.

## Pipeline

```mermaid
sequenceDiagram
    participant Ledger as Reader ledger (alarm)
    participant Gov as Governor shards (cron)
    participant Q as Queue cp-inbox
    participant C as Consumer Worker
    participant CP as Control plane (Spring)
    participant PG as Neon Postgres
    Ledger->>Q: usage.daily (once per active day), limit.hit (at once), account.*, abuse.flag
    Gov->>Q: governor.daily
    Q->>C: batches of up to 100, or every 30 s
    C->>CP: POST /internal/ingest {messages:[…]} (HMAC)
    CP->>PG: INSERT … ON CONFLICT (event_id) DO NOTHING, in one transaction
    CP-->>C: 200 {accepted, duplicates}
    Note over C,CP: Not 2xx: the batch is retried (up to 100 times, then the dead-letter queue)
    PG->>PG: nightly 02:00 UTC: rollups, percentiles, outliers, cost
```

**Why a queue:**

- It batches 100 readers into one Postgres transaction.
- The control plane can be down for days: messages wait in the queue (up to 14 days on Workers Paid) and in the ledger outbox (40 days).
- Retries and the dead-letter queue need no code.

Price: $0.40 per million operations, where one message costs a write, a read and a delete ([Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/)). That's about $72 a month at 10M MAU.

**On Workers Free,** Queues allow 10,000 operations a day, about 3,300 reports, which is around 16K MAU. Past that, reports wait in the ledgers' outboxes, with nothing lost, until the move to Workers Paid.

## Message catalogue

All messages share `{id: ULID, kind, v: 1, at, rk, accountId}`. The JSON Schemas live in `packages/contracts/messages/`.

| `kind` | When | Payload (beyond the common fields) |
| --- | --- | --- |
| `account.created` | First sign-in | `email`, `createdAt`, `plan`, `installHash`, `netHash` |
| `account.deleted` | Deletion finished | `deletedAt`, `wipeAppData` |
| `account.state` | Throttle, suspend, block or expiry | `from`, `to`, `until`, `reason` |
| `limit.hit` | A request refused at 100% | `limit`, `window`, `value`, `limitValue`, `op` |
| `abuse.flag` | Ladder step 2 or 3 | `step`, `rule`, `evidence` (counts only) |
| `usage.daily` | Daily, for each active day | `day`, `plan`, `schemaVersion`, the `usage_day` counters, `marks` (crossed thresholds with times), `limitHits` |
| `governor.daily` | Daily per governor shard | `day`, `shard`, `driveUnits`, `egressBytes`, `peakUnitsPerMin`, `deferMinutes`, `essentialMinutes` |

No email appears in any message except `account.created`. Messages carry no file names, titles or content.

## Data model (Postgres, Liquibase)

```sql
-- raw facts, one row per reader per active day; partitioned by month, kept 90 days
CREATE TABLE reader_usage_daily (
  account_id      uuid        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day             date        NOT NULL,
  plan_code       text        NOT NULL,
  event_id        text        NOT NULL UNIQUE,      -- message ULID, for idempotency
  sync_checks     integer     NOT NULL, sync_writes integer NOT NULL, sync_reads integer NOT NULL,
  sync_conflicts  integer     NOT NULL, other_requests integer NOT NULL,
  drive_units     integer     NOT NULL,
  down_count      integer     NOT NULL, down_bytes bigint NOT NULL, restore_bytes bigint NOT NULL,
  up_count        integer     NOT NULL, up_bytes bigint NOT NULL, shard_bytes_up bigint NOT NULL,
  calendar_calls  integer     NOT NULL,
  limit_hits      jsonb       NOT NULL DEFAULT '{}', -- {limitKey: count}
  max_pct         jsonb       NOT NULL DEFAULT '{}', -- {limitKey: highest mark reached}
  est_cost_usd    numeric(12,8),                     -- filled by the nightly job
  PRIMARY KEY (account_id, day)
) PARTITION BY RANGE (day);

-- one row per reader per month, built nightly from the daily rows; kept 25 months
CREATE TABLE reader_usage_monthly (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month date NOT NULL,                               -- first day of the month
  plan_code text NOT NULL, active_days smallint NOT NULL,
  -- the same counters as daily, summed; max_pct as the month's highest
  …,
  est_cost_usd numeric(12,6),
  PRIMARY KEY (account_id, month)
);

-- threshold crossings and limit hits; kept 13 months
CREATE TABLE usage_threshold_events (
  event_id   text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  at timestamptz NOT NULL, plan_code text NOT NULL,
  limit_key text NOT NULL, time_window text NOT NULL CHECK (time_window IN ('minute','day','7d','30d','month')),
  pct smallint NOT NULL, value bigint NOT NULL, limit_value bigint NOT NULL,
  blocked boolean NOT NULL                           -- true for 100% hits that refused a request
);
CREATE INDEX ON usage_threshold_events (limit_key, at);

-- aggregates, kept indefinitely (no account IDs)
CREATE TABLE usage_rollup (
  period text NOT NULL CHECK (period IN ('day','month')), period_start date NOT NULL,
  plan_code text NOT NULL, metric text NOT NULL,
  readers integer NOT NULL, total numeric NOT NULL, avg numeric NOT NULL,
  p50 numeric NOT NULL, p95 numeric NOT NULL, p99 numeric NOT NULL, max numeric NOT NULL,
  PRIMARY KEY (period, period_start, plan_code, metric)
);
CREATE TABLE limit_rollup (
  period text NOT NULL, period_start date NOT NULL, plan_code text NOT NULL, limit_key text NOT NULL,
  active_readers integer NOT NULL,
  readers_ge jsonb NOT NULL,                         -- {"25": 1200, "50": 400, "75": 90, "90": 31, "100": 12}
  blocked_requests integer NOT NULL, readers_blocked integer NOT NULL,
  PRIMARY KEY (period, period_start, plan_code, limit_key)
);
CREATE TABLE cost_rates (                            -- editable from the console, audited
  metric text NOT NULL, unit_cost_usd numeric(14,10) NOT NULL,
  effective_from date NOT NULL, source text NOT NULL, PRIMARY KEY (metric, effective_from)
);
CREATE TABLE governor_daily (day date NOT NULL, shard smallint NOT NULL, drive_units bigint, egress_bytes bigint,
  peak_units_per_min integer, defer_minutes integer, essential_minutes integer, PRIMARY KEY (day, shard));
```

This replaces the earlier `usage_daily_totals` and `usage_monthly_totals` tables.

**Storage at 10M MAU:**

| Table | Rows | Size |
| --- | --- | --- |
| Daily | 2M a day × 90 days | about 55 GB |
| Monthly | 10M × 25 months | about 75 GB |
| **Total** | | **about $45 a month** on Neon |

At 1M MAU it's under $5.

## Nightly job (02:00 UTC, Spring `@Scheduled`, idempotent per day)

1. **Cost.** `est_cost_usd` for yesterday's daily rows = Σ (counter × `cost_rates` per unit). The unit costs are derived from the [cost model](../../system/cost-model-and-billing-protection.md): Worker request, DO request, DO row write per operation kind, queue message, Drive unit (0 on the Standard Tier).
2. **Monthly upsert.** Add yesterday into `reader_usage_monthly`.
3. **Rollups.** `usage_rollup` per plan and metric with `percentile_cont(0.5, 0.95, 0.99)`, for the day, and for the month to date. `limit_rollup` from `max_pct` and `limit_hits`.
4. **Outliers.** A reader is a *suspected abuse candidate* when, for any metric, the day's value > max(`analytics.outlierX` × plan p99, the fixed floor), or when ladder events occurred. The job opens or updates an `abuse_cases` row with trigger `outlier`.
5. **Medians.** It publishes the per-plan medians to the limits object for the protection ladder.
6. **Retention.** It drops daily partitions older than 90 days.

## Admin console views

| View | Answers |
| --- | --- |
| **Overview** | Active readers, operations, Drive units, bytes and estimated cost per day and month, by plan; cost per reader and per plan; trends |
| **Distribution** | Average, p50, p95 and p99 per metric and plan, over time |
| **Limits** | For each limit: % of active readers at ≥25/50/75/90/100%, blocked requests, readers blocked; trend lines. Highlights limits where more than `analytics.limitPainPct` (default 2%) of readers hit 100% |
| **Operations** | Which operations use the most Drive units, bytes, requests and estimated cost |
| **Outliers** | Candidates beside the plan's p99, with open abuse cases |
| **Reader detail** | Last 90 days daily, 25 months monthly, threshold events, ladder history |

Charts read only the rollup tables, or the per-reader rows for one reader, so they stay fast and cheap.

## Limits and thresholds

- Thresholds are set in the limits object (`usage.thresholds`) and apply to every limit key. Changing them affects new marks only.
- A daily report carries only the highest mark reached per limit, with the time it was first crossed. A 100% hit is also sent at once as `limit.hit`, so the console shows blocks within minutes.

## Rules and edge cases

- **Duplicates:** `event_id` makes every insert idempotent. A queue redelivery or a re-sent outbox row does nothing.
- **Late data:** a reader offline for days reports each past day when next seen, or from the alarm. The nightly job recomputes any rollup whose day received late rows, up to 7 days back.
- **Deleted accounts:** `ON DELETE CASCADE` removes per-reader rows. Rollups hold no account IDs and are kept ([data retention](../accounts/data-retention.md)).
- **Plan changes mid-day:** a daily row carries the plan at the end of the day.

## Scenarios (acceptance)

1. Given 1,000 synthetic readers using the Gateway for a day, when the nightly job runs, then `usage_rollup` has p50/p95/p99 per plan that match a direct calculation over the raw rows.
2. Given the control plane down for 6 hours, then no report is lost, and all appear within 30 minutes of recovery.
3. Given the same `usage.daily` delivered twice, then one row exists.
4. Given a reader at 10× the plan's p99 Drive units, then an `abuse_cases` row with trigger `outlier` exists the next morning.
5. Given thresholds changed to `[50, 100]`, then new reports carry only those marks.

## Configuration

`usage.thresholds` [25, 50, 75, 90, 100] · `analytics.outlierX` 10 · `analytics.limitPainPct` 2 · `analytics.dailyRetentionDays` 90 · `analytics.monthlyRetentionMonths` 25 · queue `cp-inbox`: batch 100, wait 30 s, retries 100, dead-letter queue `cp-inbox-dlq`.
