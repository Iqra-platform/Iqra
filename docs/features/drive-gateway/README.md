# Drive Gateway

**Status:** Live on `develop` (auth/sessions, ledger, governor, communication, shard sync API, book transfers, and calendar proxy). Isolated reading-journal checkpoints are approved for retirement (`DR-02`); [presence-activated live sync](live-sync.md) (`DR-04`) is Approved for implementation ([Sync v2 plan](../../design/sync-v2/IMPLEMENTATION.md)). Web Drive Picker (G4) is deferred. · **Repo:** [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`gateway/`) · **Runs on:** Cloudflare Workers + Durable Objects

## Purpose and scope

The only path between Iqra and Google APIs. It holds readers' Google tokens, makes every Drive and Calendar call on their behalf, counts and limits each reader's use, protects the project's Google quotas, and blocks abuse whether or not anyone is watching.

In scope: sign-in code exchange and Iqra sessions, sync reads and writes, book uploads and downloads, Calendar calls, the Drive Picker exception, per-reader budgets, the project governor, server kill switches, internal endpoints for the control plane. Out of scope: plans and payments, the admin UI, analytics.

## Sub-features

| Sub-feature | Status | Page |
| --- | --- | --- |
| API contract: endpoints, errors, headers | In progress on Dev | [Gateway API](api.md) |
| Sign-in exchange and sessions | Live on Dev | [Sign-in and sessions](../accounts/sign-in-and-sessions.md) |
| Reader ledger (Durable Object data) | Live on Dev | [Reader ledger](reader-ledger.md) |
| Sync API: revision checks, shard reads, compare-and-swap writes | Live on `develop` (optimistic CAS & decoupled `positions.json` Approved) | [Sync API](sync-api.md) |
| Presence-activated live sync: active peers & Hibernatable WebSockets | Staged in S6 draft PRs ([backend #75](https://github.com/Iqra-platform/iqra-backend/pull/75) / [app #199](https://github.com/Iqra-platform/Iqra/pull/199)); pending integration & Dev acceptance | [Live sync](live-sync.md) |
| Book uploads, downloads, covers, Drive Picker | Live on `develop` (Picker deferred) | [Book transfers](book-transfers.md) |
| Calendar proxy | Live on `develop` | [Gateway API › calendar](api.md#calendar) |
| Budgets, governor, protection ladder, kill switches | Live on Dev | [Limits and abuse](limits-and-abuse.md) |
| Internal endpoints for the control plane | Live on Dev | [Gateway API › internal](api.md#internal) |

## Code layout (proposed)

```text
iqra-backend/
  gateway/                 TypeScript, Wrangler
    src/worker.ts          routing, JWT check, streaming
    src/ledger/            ReaderLedger Durable Object (SQLite)
    src/governor/          Governor Durable Objects (sharded)
    src/google/            OAuth, Drive v3, Calendar v3 clients
    src/auth/  src/sync/  src/books/  src/calendar/  src/internal/
    test/                  Vitest + Miniflare (workerd) tests
  packages/sync-core/      merge.ts, shards.ts shared with the app (G8)
  control-plane/           Spring Boot (later)
```

## Interfaces

- **Called by:** the app (public API with an Iqra session), the control plane (internal API with a service signature), a daily Cron Trigger.
- **Calls:** Google OAuth, Drive v3, Calendar v3; the control plane's `/internal/*` through the ledger outbox.

## Cross-cutting rules

- No Google token, client secret or refresh token is ever returned to a client, logged, or cached by Cloudflare, except the Picker exception under [G4](../../system/target-architecture.md#decisions-waiting-for-the-owner).
- Book bytes are streamed, never stored or cached. Responses carrying reader data send `Cache-Control: private, no-store`.
- Every Drive call is reserved in the ledger before it is made and committed after, so budgets hold against a modified client.
- Worker CPU stays within the free plan's 10 ms per request: the Gateway streams and checks; it does not parse or merge reader data.
- Logs carry the account ID and request ID only: no email, file names or content.

## Open questions

G1, G5 in [target architecture](../../system/target-architecture.md#decisions-waiting-for-the-owner). G8 (TypeScript) is decided and implemented in `iqra-backend/gateway/`. G2/G3 (custom domain and cookies) stay on `*.workers.dev` during development. G4 (web Drive Picker) is deferred for now.
