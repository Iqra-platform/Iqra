# Control plane and admin console

The Control Plane and Admin V3 dashboard run on Dev. Signed Gateway outbox delivery, entitlements, reader communication, and audited settings are active on Dev; full production cutover and launch hardening are pending. Service code lives in [iqra-backend](https://github.com/Iqra-platform/iqra-backend) under `control-plane/`. The dashboard lives in this repository under `app/admin/`. See the [Dev deployment and verification](../../work-in-progress/admin-dashboard-dev.md) for the dashboard and [backend guidelines](../../system/backend-guidelines.md) for service changes.

## Purpose and scope

Everything about readers that is not on the per-request path: the account register, plans and subscriptions, the admin console's API, the audit log, and usage history for support and abuse review. It handles a few calls per reader per day, so cold starts and free-tier compute are acceptable.

Out of scope: any Drive call (Gateway only), any reader content.

## Sub-features

| Sub-feature | Status | Notes |
| --- | --- | --- |
| Account register (from Gateway `account.created` / `account.deleted`) | Proposed | Below |
| [Agent implementation handoff](communication-plan.md) | Proposed | Scope, ordering, dependencies and acceptance gates |
| [Configurable plans](plan-catalog.md) | In progress on Dev | Bilingual tiers, lifecycle and per-plan limits |
| [Reader notifications](reader-notifications.md) | In progress on Dev | Inbox, achievements and campaigns |
| [Contact us](reader-contact.md) | In progress on Dev | Private tickets, automatic bug diagnostics and rate limits |
| Plans and subscriptions (Google Play Billing, web payments later) | Planned | Designed when payments start |
| Admin console: the "before launch" scope | In progress on Dev (Admin V3) | [ADR scope](../../system/decisions/adr-drive-gateway.md#minimum-admin-console-before-launch) |
| Audit log | Proposed | Every admin action and every limits change |
| Usage history and abuse cases | Proposed | Pulled from the Gateway on demand; daily totals from the governor |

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
| `usage_daily_totals` | `day` PK, `readers_active`, `drive_units`, `down_bytes`, `up_bytes`, `limit_events` | From the governor shards, one row a day |
| `usage_monthly_totals` | (`account_id`, `month`) PK, `writes`, `checks`, `drive_units`, `down_bytes`, `up_bytes`, `restore_bytes`, `calendar_calls`, `limit_events` | One row per reader per month, from the ledger's `usage.monthly` outbox message; kept 13 months for cost review and plan limits |

Per-reader usage is **not** copied into Postgres: it stays in the ledger and the console reads it through `GET /internal/readers/{rk}`. This avoids a million rows a day.

## Admin API (called by the admin console)

| Method and path | Purpose |
| --- | --- |
| `GET /admin/readers?q=` | Find by email or account ID |
| `GET /admin/readers/{id}` | Account, plan, state, devices, usage today, 7 days and this month, the last 12 monthly totals, recent events (from the Gateway and `usage_monthly_totals`) |
| `POST /admin/readers/{id}/state` | Suspend until a date, block or unblock, with a required reason |
| `PUT /admin/readers/{id}/limits` | Per-reader overrides, with a reason |
| `POST /admin/readers/{id}/sessions/revoke` | Sign out every device |
| `GET /admin/top?day=` | Top consumers |
| `GET /admin/abuse-cases` · `PATCH /admin/abuse-cases/{id}` | Review queue |
| `GET /admin/switches` · `PUT /admin/switches` | Server kill switches and the limits object |
| `GET /admin/audit?…` | Audit log |

Each mutating call writes `audit_log` first, then calls the Gateway's internal endpoint. If the Gateway call fails, the audit row is marked failed and the console shows an error.

## Gateway → control plane

| Endpoint | Sent by | Notes |
| --- | --- | --- |
| `POST /internal/accounts` | Ledger outbox on first sign-in | Idempotent on `id` |
| `POST /internal/accounts/{id}/deleted` | Ledger outbox on deletion | |
| `POST /internal/abuse-flags` | Ledger outbox at ladder step 2 or 3 | Opens an `abuse_cases` row |
| `POST /internal/usage/daily` | Cron Worker, once a day | Totals from the 16 governor shards |

Calls are signed with HMAC in both directions (see [Gateway API › internal](../drive-gateway/api.md#internal)).

## Admin console

- The separate Angular admin build serves [Admin Dev](https://iqra-admin-dev.ibrahim0diab.workers.dev/) on its own Worker. Its same-origin API proxy forwards allowed dashboard routes to private Cloud Run.
- **Cloudflare Access** allows only listed Google accounts. The backend checks `admin_users` again on every call.
- Workflow navigation ([redesign #213](../../work-in-progress/213-admin-redesign/README.md)):
  - **Daily work:** Today (saved snapshot only, zero Gateway fan-out), Messages (inbox + campaigns), Readers (search, paginated list, tabbed **Reader 360** with on-demand usage bars vs plan defaults), Protection (clickable KPI drill-down into filtered accounts, limit fit, existing limit-reach report).
  - **Business:** Growth & revenue (growth summary, countries, **Revenue: Not connected** with optional test ledger, subscriptions, coupons), Capacity & cost (honest Phase 2 placeholder provider cards).
  - **Operations:** Dev **Usage lab** (`app/admin/dev-usage-lab.*`, unchanged).
  - **Settings:** **Settings profiles** (data-driven across every key in `settings-catalog.json`, including future plan entitlements/flags; custom profiles stored locally until Control Plane profile storage is enabled), Plans, Feature switches (typed `OFF` / `إيقاف` confirmation for emergency switches), Advanced settings (grouped, searchable, modified-only filter, reset to default), Team & roles (capability matrix reference; server-side role expansion pending), Audit log.
- Capacity Autopilot is deferred to backlog issue [#214](https://github.com/Iqra-platform/Iqra/issues/214).

## Rules and edge cases

- The control plane is never needed to read, sync or download. If it is down, sign-ups queue in the ledger outbox and admin actions wait.
- Neon's free compute suspends when idle; the first admin call of the day may take a few seconds (see [cold starts](../../system/backend-guidelines.md#cloud-run-cold-starts)).
- No reader content, file names or book titles reach the control plane.

## Scenarios (acceptance)

1. Given the control plane down for an hour, then new readers sign in normally and appear in the register once it is back.
2. Given an admin suspends a reader with a reason, then the audit log has the row, the Gateway refuses the reader's next request, and the reader sees the end date.
3. Given an attempt to update an `audit_log` row through the application role, then Postgres refuses it.
