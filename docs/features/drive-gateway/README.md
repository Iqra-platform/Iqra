# Drive Gateway

The Gateway also serves acknowledged reading changes between devices and publishes daily Drive checkpoints. [Reading-change contract](reading-changes.md).


**Status:** Approved ([ADR](../../system/decisions/adr-drive-gateway.md), [state store ADR](../../system/decisions/gateway-state-store-options.md)); not built. G4 pending. · **Repo:** [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`gateway/`) · **Runs on:** Cloudflare Workers + Durable Objects

## Purpose and scope

The only path between Iqra and Google APIs. It holds readers' Google tokens, makes every Drive and Calendar call on their behalf, counts and limits each reader's use, protects the project's Google quotas, and blocks abuse whether or not anyone is watching.

In scope: sign-in code exchange and Iqra sessions, sync reads and writes, book uploads and downloads, Calendar calls, the Drive Picker exception, per-reader budgets, the project governor, server kill switches, internal endpoints for the control plane. Out of scope: plans and payments, the admin UI, analytics.

## Sub-features

| Sub-feature | Status | Page |
| --- | --- | --- |
| API contract: endpoints, errors, headers | Proposed | [Gateway API](api.md) |
| Sign-in exchange and sessions | Proposed | [Sign-in and sessions](../accounts/sign-in-and-sessions.md) |
| Reader ledger (Durable Object data) | Approved | [Reader ledger](reader-ledger.md) |
| State store contract: ports, commands, export | Approved direction | [State store contract](state-store-contract.md) |
| Sync API: revision checks, shard reads, compare-and-swap writes | Approved | [Sync API](sync-api.md) |
| Book uploads, downloads, covers; Drive Picker (G4 pending) | Approved | [Book transfers](book-transfers.md) |
| Budgets, thresholds, governor, protection ladder, kill switches | Approved | [Limits and abuse](limits-and-abuse.md) |
| Internal endpoints for the control plane | Proposed | [Gateway API › internal](api.md#internal) |

## Code layout

```text
iqra-backend/
  packages/contracts/      OpenAPI (public + internal), message JSON Schemas, error codes, limits keys
  packages/sync-core/      merge.ts, shards.ts shared with the app (G8)
  gateway/                 TypeScript, Wrangler
    src/http/              routes, validation, JWT, CORS/CSRF, streaming
    src/core/              pure rules (no Cloudflare imports)
    src/ports/             LedgerClient, LedgerRepository, ShortWindowCounter, GovernorPort, EventSink, …
    src/adapters/cloudflare/  ReaderLedger DO, Governor DO, Control DO, queue producer and consumer
    src/adapters/google/   OAuth, Drive v3, Calendar v3
    test/                  unit, contract (ledger.contract.ts), integration (Vitest + workerd)
  control-plane/           Spring Boot 3, Java 21, Liquibase
```

Layer rules: [state store contract › layers](state-store-contract.md#layers).

## Interfaces

- **Called by:** the app (public API with an Iqra session), the control plane (internal API with a service signature), the queue consumer.
- **Calls:** Google OAuth, Drive v3, Calendar v3; the control plane through the `cp-inbox` queue ([pipeline](../control-plane/usage-analytics.md#pipeline)).

## Cross-cutting rules

- No Google token, client secret or refresh token is ever returned to a client, logged, or cached by Cloudflare (G4 pending; see [Drive Picker](book-transfers.md#drive-picker)).
- Book bytes are streamed, never stored or cached. Responses carrying reader data send `Cache-Control: private, no-store`.
- Every Drive call is reserved durably in the ledger before it is made, and adjusted after only if it used less, so budgets hold against a modified client and a crash can only over-count.
- Worker CPU stays within the free plan's 10 ms per request: the Gateway streams and checks; it does not parse or merge reader data.
- Logs carry the account ID and request ID only: no email, file names or content.

## Open questions

G4 (Drive Picker) in [target architecture](../../system/target-architecture.md#decisions).
