# Target architecture

**11 December amendment to G1.** The reader ledger owns acknowledged positions and annotations. Device-to-device pulls read the ledger. Drive shard CAS publishes the daily backup. The original G1 row below describes the earlier shard transport. [Reading-change contract](../features/drive-gateway/reading-changes.md).


**Status:** *Approved*: the shape ([Drive Gateway ADR](decisions/adr-drive-gateway.md), 9 December 2026), the state store (Hybrid A: [state store ADR](decisions/gateway-state-store-options.md), 10 December 2026) and decisions G1–G3 and G5–G8. G4 is pending. Implementation follows the [master plan](../plans/backend/README.md) once the owner approves it.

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
   │  Reader ledger: one SQLite Durable Object per reader (thin: hot state only)       │
   │   grant (encrypted) · sessions · shard pointers · 40 days usage · state · outbox  │
   │  Governor DOs (16 shards): project-wide units/min and egress/day                  │
   │  Queue cp-inbox → consumer Worker: batched messages and daily usage → control plane│
   └───────┬──────────────────────────────────────────────┬────────────────────────────┘
           │ OAuth token exchange, Drive v3, Calendar v3  │ signed service calls (rare)
           ▼                                              ▼
   ┌──────── Google ─────────┐               ┌──────── Control plane ─────────────────────┐
   │ OAuth · Drive · Calendar│               │ Spring Boot on Cloud Run (min instances 0) │
   │ reader's appDataFolder  │               │ Neon Postgres: accounts, plans, audit,     │
   │ and book files          │               │ usage analytics · admin API                │
   └─────────────────────────┘               └──────────────────┬─────────────────────────┘
                                                                │
                                              Admin console (this repo, behind Cloudflare Access)
```

## Trust boundaries

| Boundary | Rule |
| --- | --- |
| Device ↔ Gateway | The device holds only an Iqra session: a 60-minute access JWT and a rotating refresh token bound to the install (web: `HttpOnly` cookie). Every request reaches the reader's ledger, so revocation is immediate. It never holds a Google token; G4 (web Drive Picker) is pending. |
| Gateway ↔ Google | Only the Gateway holds the OAuth client secret and readers' refresh tokens. |
| Gateway ↔ control plane | Off the per-request path. The Gateway sends messages (account events, limit hits, one usage report per active reader per day) through a queue and never waits for the control plane; the control plane calls the Gateway's admin endpoints to change a plan, a limit or a block. Both directions are signed with a shared service key held as a secret. |
| Admin console ↔ control plane | Cloudflare Access (owner's Google account) in front, and the backend checks the admin role on every call. Every admin action is written to the audit log. |
| Remote config | Public, read-only, no secrets. Anyone may read it. |

## Why this shape holds from 1 to 10M readers

- The per-request path is Worker + Durable Object only. Both scale per reader with no shared database on the hot path.
- Business rules sit behind a [state store contract](../features/drive-gateway/state-store-contract.md), so moving to PostgreSQL or PostgreSQL + Redis later replaces adapters, not rules.
- Cloud Run and Neon handle a few calls per reader per day, so cold starts and free-tier compute are not on the critical path.
- Google Drive stays on the Standard Tier, which never bills; the governor keeps the project inside its quotas.
- Costs by stage are in the [cost model](cost-model-and-billing-protection.md).

## Decisions

Raised while detailing the approved ADR. Decided by the owner on 10 December 2026 unless marked pending.

| # | Decision | Outcome | Page |
| --- | --- | --- | --- |
| G1 | Sync write model | **Approved:** the device merges; the Gateway validates and does compare-and-swap, with copy-on-write shard files | [Sync API](../features/drive-gateway/sync-api.md) |
| G2 | Domain | **Approved:** buy a domain for `app.`, `api.` and `admin.` | [Sign-in and sessions](../features/accounts/sign-in-and-sessions.md) |
| G3 | Web session storage | **Approved:** `HttpOnly; Secure; SameSite=Strict` cookie with `Origin` and custom-header CSRF checks | [Web session security](../features/accounts/sign-in-and-sessions.md#web-session-security) |
| G4 | Drive Picker on web | **Pending.** A Gateway-run picker is not possible with `drive.file`. Recommendation: launch with system file pickers (no token), evaluate Drive "Open with" later | [Drive Picker](../features/drive-gateway/book-transfers.md#drive-picker) |
| G5 | Calendar reminders | **Approved:** through the Gateway (`/v1/calendar/*`) | [Gateway API](../features/drive-gateway/api.md#calendar) |
| G6 | Remote config for Android | **Approved:** served by the production web Worker with CORS for the app's origin | [Remote config](../features/platform/remote-config.md) |
| G7 | Account deletion | **Approved:** delete Iqra's data and revoke Google access; never touch books; retention documented | [Data retention](../features/accounts/data-retention.md) |
| G8 | Backend languages | **Approved:** TypeScript for the Gateway (shared `sync-core`), Spring Boot for the control plane | [Drive Gateway](../features/drive-gateway/README.md) |
| S1 | Gateway state store | **Approved:** Hybrid A, thin Durable Object ledger + Postgres, with the reliability amendments | [State store ADR](decisions/gateway-state-store-options.md) |
