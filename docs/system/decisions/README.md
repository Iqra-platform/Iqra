# Decisions (ADRs)

An ADR records one decision, its context and the options rejected. Once accepted it is not rewritten; a later ADR supersedes it. Current behaviour lives in the feature pages.

| ADR | Status | Date | Summary |
| --- | --- | --- | --- |
| [Drive Gateway](adr-drive-gateway.md) | Accepted | 9 December 2026 | Google tokens stay on the server; every Drive call goes through a Cloudflare Worker with a per-reader ledger; Spring/Cloud Run + Neon is the control plane only |
| [Gateway state store](gateway-state-store-options.md) | Accepted | 10 December 2026 | Hybrid A: thin Durable Object ledger + PostgreSQL, with reliability amendments (durable reserve, copy-on-write shards, always-pending alarm) and a portability contract |

Earlier decisions (local-first storage, Drive `appDataFolder` sync, per-device positions, tombstones) are recorded in the [overview](../overview.md), [app architecture](../app-architecture.md) and [data model](../data-model.md).
