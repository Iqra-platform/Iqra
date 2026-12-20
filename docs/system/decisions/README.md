# Decisions (ADRs)

An ADR records one decision, its context and the options rejected. Once accepted it is not rewritten; a later ADR supersedes it. Current behaviour lives in the feature pages.

| ADR | Status | Date | Summary |
| --- | --- | --- | --- |
| [Drive Gateway](adr-drive-gateway.md) | Accepted | 9 December 2026 | Google tokens stay on the server; every Drive call goes through a Cloudflare Worker with a per-reader ledger; Spring/Cloud Run + Neon is the control plane only |
| [Unified Sync, Live Continuity & Tier Strategy](adr-unified-sync-and-monetization.md) | Accepted | 20 December 2026 | Drive stays the single durable source of truth (no DO content buffer); retire isolated `ReadingPilot`; decouple `positions.json`; fix 5 client sync inefficiencies; add Presence-Activated Hibernatable WebSockets for `< 3s` multi-device subscriber sync; keep safe automatic sync and `5`-device safety cap on Free (bounding abuse via byte/unit budgets) |

Earlier decisions (local-first storage, Drive `appDataFolder` sync, per-device positions, tombstones) are recorded in the [overview](../overview.md), [app architecture](../app-architecture.md) and [data model](../data-model.md).
