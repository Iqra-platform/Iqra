# Control plane and admin console

**Status:** Approved role ([ADR](../../system/decisions/adr-drive-gateway.md)) and analytics scope (10 December 2026); data model and API Proposed for review at milestone M0. Not built. · **Repo:** [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`control-plane/`), admin UI in this repo (`admin/`) · **Runs on:** Spring Boot (Java 21, G8 approved) on Cloud Run, Neon Postgres · **Guidelines:** [backend guidelines](../../system/backend-guidelines.md)

## Purpose and scope

Everything about readers that is not on the per-request path: the account register, plans and subscriptions, the admin console's API, the audit log, and usage history for support and abuse review. It handles a few calls per reader per day, so cold starts and free-tier compute are acceptable.

Out of scope: any Drive call (Gateway only), any reader content.

## Sub-features

| Sub-feature | Status | Notes |
| --- | --- | --- |
| Account register (from Gateway `account.created` / `account.deleted`) | Proposed | Below |
| Plans and subscriptions (Google Play Billing, web payments later) | Planned | Designed when payments start |
| Admin console: the "before launch" scope | Proposed | [ADR scope](../../system/decisions/adr-drive-gateway.md#minimum-admin-console-before-launch) |
| Audit log | Proposed | Every admin action and every limits change |
| Usage analytics, thresholds and abuse candidates | Approved scope; design Proposed | [Usage analytics](usage-analytics.md) |
| Data retention and deletion | Approved (G7) | [Data retention](../accounts/data-retention.md) |

## Data model

Postgres, managed by Liquibase, following [expand → migrate → contract](../../system/backend-guidelines.md#expand--migrate--contract). All times are `timestamptz`; IDs are UUIDs.

| Table | Columns | Notes |
| --- | --- | --- |
| `accounts` | `id` PK (= ledger `accountId`), `rk` unique, `email`, `created_at`, `state`, `plan_code`, `deleted_at` | Deleted rows keep `id`, `rk` and `deleted_at`; `email` is cleared |
| `plans` | `code` PK, `name`, `limits` jsonb, `active` | `free`, `subscriber` |
| `subscriptions` | `id` PK, `account_id` FK, `plan_code`, `source` (`play`, `web`, `manual`), `external_ref`, `status`, `current_period_end`, `created_at`, `updated_at` | Added when payments start |
| `admin_users` | `email` PK, `role` (`owner`, `support`), `created_at` | Checked on every admin call, in addition to Cloudflare Access |
| `audit_log` | `id` PK, `at`, `actor`, `action`, `target_type`, `target_id`, `reason`, `before` jsonb, `after` jsonb | Append-only; the application role cannot update or delete rows |
| `abuse_cases` | `id` PK, `account_id`, `opened_at`, `trigger`, `state` (`open`, `actioned`, `dismissed`), `notes`, `closed_at` | Opened when the Gateway flags an account |
| Usage tables | `reader_usage_daily`, `reader_usage_monthly`, `usage_threshold_events`, `usage_rollup`, `limit_rollup`, `cost_rates`, `governor_daily`, `ingest_dead_letters` | [Usage analytics › data model](usage-analytics.md#data-model-postgres-liquibase) |
| `abuse_markers` | `sub_hash` PK (salted SHA-256 of Google `sub`), `state`, `until`, `case_id` | Kept only while a suspension or block is active ([data retention](../accounts/data-retention.md)) |
| `processed_events` | `event_id` PK, `kind`, `received_at` | Idempotency for non-usage messages; kept 30 days |

Per-reader usage arrives as **one row per active reader per day** through the queue, never per request ([pipeline](usage-analytics.md#pipeline)). Live, today-so-far numbers for one reader come from the Gateway through `GET /internal/readers/{rk}`.

## Admin API (called by the admin console)

| Method and path | Purpose |
| --- | --- |
| `GET /admin/readers?q=` | Find by email or account ID |
| `GET /admin/readers/{id}` | Account, plan, state, devices, usage today, 7 days and this month (live, from the Gateway); 90 days daily and 25 months monthly, threshold events and ladder history (from `reader_usage_daily`, `reader_usage_monthly`, `usage_threshold_events`) |
| `POST /admin/readers/{id}/state` | Suspend until a date, block or unblock, with a required reason |
| `PUT /admin/readers/{id}/limits` | Per-reader overrides, with a reason |
| `POST /admin/readers/{id}/sessions/revoke` | Sign out every device |
| `GET /admin/top?day=&metric=` | Top consumers |
| `GET /admin/analytics/overview?from=&to=&plan=` · `/distribution` · `/limits` · `/operations` · `/outliers` | [Analytics views](usage-analytics.md#admin-console-views), from the rollup tables |
| `GET /admin/cost-rates` · `PUT /admin/cost-rates` | Unit costs used for estimates (audited) |
| `GET /admin/abuse-cases` · `PATCH /admin/abuse-cases/{id}` | Review queue |
| `GET /admin/switches` · `PUT /admin/switches` | Server kill switches and the limits object |
| `GET /admin/audit?…` | Audit log |

Each mutating call writes `audit_log` first, then calls the Gateway's internal endpoint. If the Gateway call fails, the audit row is marked failed and the console shows an error.

## Gateway → control plane

Every Gateway message (`account.*`, `limit.hit`, `abuse.flag`, `usage.daily`, `governor.daily`) goes through the `cp-inbox` queue. A consumer Worker sends batches to one endpoint:

| Endpoint | Body | Response |
| --- | --- | --- |
| `POST /internal/ingest` | `{"messages": [ {id, kind, v, at, rk, accountId, …}, … ]}`, up to 100 | `200 {"accepted": n, "duplicates": m}`; `400` with the indices of invalid messages, which go to `ingest_dead_letters`, while the valid ones are kept |

It is idempotent on `id`, signed with HMAC ([Gateway API › internal](../drive-gateway/api.md#internal)), and the message schemas are in the [catalogue](usage-analytics.md#message-catalogue). `account.created` for an `accountId` that already exists is a no-op. Any other message for an unknown account creates a stub `accounts` row, so ordering never loses data.

## Admin console

- A separate small Angular entry point in this repository (`admin/`), deployed as its own Worker at `admin.<domain>`. It shares tokens and components, not routes, with the reader app.
- **Cloudflare Access** allows only listed Google accounts. The backend checks `admin_users` again on every call.
- Before-launch screens: reader search, reader detail with actions, top consumers, abuse queue, switches and limits, audit log.

## Rules and edge cases

- The control plane is never needed to read, sync or download. If it is down, sign-ups queue in the ledger outbox and admin actions wait.
- Neon's free compute suspends when idle; the first admin call of the day may take a few seconds (see [cold starts](../../system/backend-guidelines.md#cloud-run-cold-starts)).
- No reader content, file names or book titles reach the control plane.

## Scenarios (acceptance)

1. Given the control plane down for an hour, then new readers sign in normally and appear in the register once it is back.
2. Given an admin suspends a reader with a reason, then the audit log has the row, the Gateway refuses the reader's next request, and the reader sees the end date.
3. Given an attempt to update an `audit_log` row through the application role, then Postgres refuses it.
4. Given a batch with one malformed message, then the other 99 are stored and the bad one is in `ingest_dead_letters`.
