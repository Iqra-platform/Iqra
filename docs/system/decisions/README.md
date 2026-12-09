# Decisions (ADRs)

An ADR records one decision, its context and the options rejected. Once accepted it is not rewritten; a later ADR supersedes it. Current behaviour lives in the feature pages.

| ADR | Status | Date | Summary |
| --- | --- | --- | --- |
| [Drive Gateway](adr-drive-gateway.md) | Accepted | 9 December 2026 | Google tokens stay on the server; every Drive call goes through a Cloudflare Worker with a per-reader ledger; Spring/Cloud Run + Neon is the control plane only |
| [Gateway state store options](gateway-state-store-options.md) | Proposed | 10 December 2026 | Durable Objects vs PostgreSQL vs PostgreSQL + Redis: cost at 10K–10M MAU, write amplification and the thin-ledger proposal |

Earlier decisions (local-first storage, Drive `appDataFolder` sync, per-device positions, tombstones) are recorded in the [overview](../overview.md), [app architecture](../app-architecture.md) and [data model](../data-model.md).
