# Target architecture

**Status:** the shape is *Approved* ([Drive Gateway ADR](decisions/adr-drive-gateway.md), 9 December 2026), and the backend design was approved in principle on 10 December 2026. The details on this page and in the linked feature pages are *Proposed* and wait for owner approval before the proof of concept.

## Components

```text
                    ┌───────────────────────── Reader's devices ─────────────────────────┐
                    │  Iqra app (Angular): web PWA · Android (Capacitor) · desktop later  │
                    │  IndexedDB working copy · readers · sync engine · remote config     │
                    └───────────────┬───────────────────────────────┬────────────────────┘
                                    │ Iqra session (JWT)            │ public, no auth
                                    ▼                               ▼
   ┌──────────────────────── Cloudflare ───────────────────────────────────────────────┐
   │  Drive Gateway Worker  (api.<domain>/v1)          Web app Worker (static assets)   │
   │   auth · sync · books · calendar · picker · admin  /config/v1.json (remote config) │
   │        │                                                                          │
   │        ▼                                                                          │
   │  Reader ledger: one SQLite Durable Object per reader                              │
   │   refresh token (encrypted) · sessions · shard revisions · usage · budgets · block│
   │  Global governor DOs (sharded): project-wide units/min and egress/day             │
   │  Cron Worker: daily usage export → control plane                                  │
   └───────┬──────────────────────────────────────────────┬────────────────────────────┘
           │ OAuth token exchange, Drive v3, Calendar v3  │ signed service calls (rare)
           ▼                                              ▼
   ┌──────── Google ─────────┐               ┌──────── Control plane ─────────────────────┐
   │ OAuth · Drive · Calendar│               │ Spring Boot on Cloud Run (min instances 0) │
   │ reader's appDataFolder  │               │ Neon Postgres: accounts, plans, audit,     │
   │ and book files          │               │ usage summaries · admin API                │
   └─────────────────────────┘               └──────────────────┬─────────────────────────┘
                                                                │
                                              Admin console (this repo, behind Cloudflare Access)
```

## Trust boundaries

| Boundary | Rule |
| --- | --- |
| Device ↔ Gateway | The device holds only an Iqra session: a 15-minute access JWT and a rotating refresh token bound to the install. It never holds a Google token, with one exception under review: the web Drive Picker ([decision G4](#decisions-waiting-for-the-owner)). |
| Gateway ↔ Google | Only the Gateway holds the OAuth client secret and readers' refresh tokens. |
| Gateway ↔ control plane | Off the per-request path. The Gateway calls the control plane only on first sign-up and through the daily export; the control plane calls the Gateway's admin endpoints to change a plan, a limit or a block. Both directions are signed with a shared service key held as a secret. |
| Admin console ↔ control plane | Cloudflare Access (owner's Google account) in front, and the backend checks the admin role on every call. Every admin action is written to the audit log. |
| Remote config | Public, read-only, no secrets. Anyone may read it. |

## Why this shape holds from 1 to 10M readers

- The per-request path is Worker + Durable Object only. Both scale per reader with no shared database on the hot path.
- Cloud Run and Neon handle a few calls per reader per day, so cold starts and free-tier compute are not on the critical path.
- Google Drive stays on the Standard Tier, which never bills; the governor keeps the project inside its quotas.
- Costs by stage are in the [cost model](cost-model-and-billing-protection.md).

## Decisions waiting for the owner

These are new decisions raised while detailing the approved ADR. Each links to the page that explains it.

| # | Decision | Recommendation | Page |
| --- | --- | --- | --- |
| G1 | **Sync write model.** The Gateway merges records itself, or the device merges and the Gateway only does compare-and-swap on shard revisions | Device merges; Gateway does compare-and-swap. Keeps Worker CPU under the free plan's 10 ms limit and reuses the tested `merge.ts` | [Sync API](../features/drive-gateway/sync-api.md) |
| G2 | **Domain.** Keep `*.workers.dev`, or buy a domain (about $10–15 a year) for `app.` and `api.` | Buy a domain before the PoC ends: same-site cookies for web sessions, a stable API host, OAuth verification needs a homepage on an owned domain | [Sign-in and sessions](../features/accounts/sign-in-and-sessions.md) |
| G3 | **Web session storage.** Refresh token in an `HttpOnly` cookie, or in IndexedDB | Cookie (needs G2); IndexedDB only as a fallback | [Sign-in and sessions](../features/accounts/sign-in-and-sessions.md) |
| G4 | **Drive Picker on web.** Google's Picker needs a Google access token in the browser | Allow a Picker-only issue of the reader's access token: rate-limited (5 a day), logged, flagged when unusual. The alternative is removing "Import from Drive" on web | [Book transfers](../features/drive-gateway/book-transfers.md#drive-picker) |
| G5 | **Calendar reminders.** Calendar calls also use a Google token on the device today | Proxy them through the Gateway (`/v1/calendar/*`) with a small budget | [Gateway API](../features/drive-gateway/api.md#calendar) |
| G6 | **Remote config host for Android.** Android does not fetch the config today (see [remote config](../features/platform/remote-config.md#delivery-today)) | Serve it from the production web Worker now, with CORS for the app's origin; move it to `api.<domain>/config/v1.json` with the Gateway | [Remote config](../features/platform/remote-config.md) |
| G7 | **Account deletion.** What "Delete my account" removes | Ledger, sessions and Postgres account deleted; Google grant revoked; the reader chooses whether to wipe `appDataFolder`; book files in their Drive are never touched | [Account lifecycle](../features/accounts/account-lifecycle.md) |
| G8 | **Backend language for the Gateway.** TypeScript (Workers native) | TypeScript, sharing `merge.ts` and shard code with the app as a small package | [Drive Gateway](../features/drive-gateway/README.md) |
