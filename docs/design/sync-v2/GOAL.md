# Goal — Iqra Unified Sync v2 & Presence-Activated Live Continuity

Deliver the owner-approved Unified Sync v2 architecture ([Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md), accepted 20 December 2026) in independently reviewable, verifiable slices (`S0` through `S6`) across `Iqra-platform/Iqra` and `Iqra-platform/iqra-backend`.

Read [IMPLEMENTATION.md](IMPLEMENTATION.md) alongside this file and keep the live checklist in [docs/work-in-progress/unified-sync-architecture/README.md](../../work-in-progress/unified-sync-architecture/README.md) current after every task and before ending any session.

## Mission

1. **Fix the five measured client sync inefficiencies** (`P1`–`P5`): stop `Book.lastPageReached` forward page turns from triggering `10 s` `library.json` uploads, eliminate redundant `200-unit` pre-`PUT` Drive reads under Gateway CAS, activate `If-None-Match` (`304`) and `POST /v1/sync/batch`, lower Gateway focus staleness to `15 s` (`sync.focusStaleSec`), and enable Android Remote Config delivery (`G6`).
2. **Decouple reading positions** into lightweight `positions.json` / `epub-positions.json` shards (with full backward-compatible read fallback from existing `[epub-]book-<bookId>.json` files and `backup.ts`).
3. **Retire the isolated `ReadingPilot` journal** (`/v1/sync/changes`, `/v1/sync/bootstrap`, `SqliteReadingJournal`, `EncryptedCheckpointFile`, `ReadingPilotService`) cleanly via `expand → migrate → contract` so Iqra runs one unified Drive-authoritative sync engine.
4. **Enforce Free vs. Subscriber sync & continuity limits** (transfer caps, `sync.live.*` entitlements, and anti-sharing session safety ceilings `session.maxDevices` `5` Free / `10` Subscriber without artificial low device caps on Free), keeping **automatic safe background sync enabled on Free** so no reader ever loses data.
5. **Deliver Presence-Activated Hibernatable WebSockets (`/v1/sync/live`)** ([spec](../../features/drive-gateway/live-sync.md)) for `< 2–3 s` multi-device subscriber sync when `>= 2` devices are active concurrently, with zero sockets/radio wakeups during solo sessions and calm non-jumping open-reader UX.

## Non-Negotiable Invariants

- **Never lose local data:** Every write commits to `IndexedDB` first; network errors, `409` conflicts, `429`/`503` limits, or kill switches only defer remote sync.
- **Google Drive remains the single durable Source of Truth:** Never store reader annotations, book metadata, or durable change journals inside `ReaderLedger` SQLite.
- **Zero credentials in URLs or logs:** Never pass Google tokens to devices (except the deferred G4 Picker boundary) and never put Iqra access JWTs in WebSocket query strings (use single-use 60-second opaque tickets).
- **Bilingual & accessible UX:** Every user-facing string (device-limit notice, remote-position jump chip, status text) must ship with natural Arabic (RTL) and English (LTR) copy, keyboard focus, and screen-reader semantics.
- **Synthetic fixtures only:** Never use real reader accounts, tokens, or books in unit, workerd, or Playwright tests.
- **Respect `AGENTS.md` gates:** Do not change Cloudflare settings, Google Cloud Console, billing, secrets, or `main` production without explicit owner approval. Start each task from up-to-date `develop` in a dedicated worktree/branch, record assignee and branch on the GitHub issue before moving to *In progress*, and keep the task tracker updated.

## Execution Order

Start with **`S0`** to verify current `develop` heads in both repositories, reconcile open PRs/issues, and add failing/baseline regression benchmarks for `P1` and `P2`. Then execute **`S1` → `S6`** in dependency order (`S1` and `S2` may run in parallel after `S0`; `S3.1` backend allowlist must merge before `S3.2` client routing; `S4.1` client pilot removal must precede `S4.2` Gateway route removal; `S5` precedes `S6`).

Done means every acceptance test in [IMPLEMENTATION.md](IMPLEMENTATION.md) passes locally and in CI across both repositories, knowledge-base status lines and [docs/features.md](../../features.md) are updated with the code, all items in the [task tracker](../../work-in-progress/unified-sync-architecture/README.md) record their tested commit SHAs and PR links, and the integrated `develop` deployment is ready for owner acceptance.
