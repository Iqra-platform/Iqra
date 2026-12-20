# ADR — Unified Drive-Authoritative Sync, Presence-Activated Live Continuity, and Tier Strategy

**Status:** Accepted by the owner on 20 December 2026 (all seven decisions `DR-01` through `DR-07`).  
**Builds on:** [Drive Gateway ADR](adr-drive-gateway.md) (9 December 2026) and [Cost model and billing protection](../cost-model-and-billing-protection.md).  
**Retires:** the isolated Dev reading-journal proof of concept (`/v1/sync/changes`, `/v1/sync/bootstrap`, `SqliteReadingJournal`, `EncryptedCheckpointFile`, and `ReadingPilotService`).  
**Implementation plan:** [Goal](../../design/sync-v2/GOAL.md), [Phased specification](../../design/sync-v2/IMPLEMENTATION.md), and [Task tracker](../../work-in-progress/unified-sync-architecture/README.md).

## Context

Following the initial Dev implementation of the Drive Gateway, shard sync (`/v1/sync/state`, `/v1/sync/shards/*`, `/v1/sync/batch`), and an experimental single-reader reading-journal proof of concept (`ReadingPilot`), we conducted a full-stack architectural, distributed-systems, UX, SaaS monetization, and financial review across `Iqra` and `iqra-backend`.

Three proposals were evaluated against the actual codebase and official December 2026 Cloudflare and Google Workspace pricing and quotas:

1. **Proposal A (Durable Objects as an intermediate content store):** Persist most user metadata and changes inside `ReaderLedger` Durable Object SQLite storage (excluding book binaries and covers) and flush to the reader's Google Drive once daily (or periodically).
2. **Proposal B (Near real-time multi-device sync):** Reduce cross-device propagation from minutes to seconds (`< 5s` / `< 15s`) without wasting server, network, or battery resources when only one device is open.
3. **Proposal C (Manual vs. automatic sync by plan):** Restrict the Free plan to manual-only synchronization while reserving automatic and near real-time synchronization for paid subscribers.

---

## Codebase Audit Findings (December 2026 Baseline)

Inspecting `Iqra` and `iqra-backend` revealed three coexisting sync paths (`GoogleDrive` direct on `main`, `GatewayDrive` shard CAS on `develop`, and the single-account/single-PDF `ReadingPilot` journal on `develop`) alongside six concrete defects and architectural gaps:

1. **P1 — Forward page turns trigger `library.json` write storms (`position.service.ts` + `sync-policy.ts`):**  
   `PositionService.write()` updates `Book.lastPageReached` in the `books` table whenever a reader advances past their previous furthest page (`800 ms` after turning a page). Because `syncClassOf('books')` maps every `books` write to `library` (`10 s` debounce, `120 s` max wait) rather than `readingState` (`900 s` max wait, no debounce while reading), pausing `> 10 s` on any new page triggers a full sync pass and uploads the entire `library.json` catalog. Existing unit tests missed this because `sync-engine.spec.ts` wrote directly to `repo.put('positions')`, bypassing `PositionService`.
2. **P2 — Redundant `200-unit` Drive download before every shard write (`sync-engine.ts` + `gateway-drive.ts`):**  
   `SyncEngine.pushShard()` unconditionally calls `drive.readText(fileId)` (`GET /v1/sync/shards/{name}` → `200` Drive quota units) immediately before `writeAppDataJson()` (`PUT` → `50` units), even when the shard's revision has not changed since `pull()`. With Gateway `If-Match: "<rev>"` compare-and-swap (CAS), pre-reading before `PUT` wastes `200` Drive units and an extra round trip on `> 99%` of writes; reading is only needed upon a `409 Conflict`.
3. **P3 — Unused `304 Not Modified` and unused batch writes (`gateway-drive.ts`):**  
   `GatewayDrive.listAppData()` calls `GET /v1/sync/state` without sending `If-None-Match: "<revision>"`, forfeiting `304` responses, and loops sequentially over `PUT /v1/sync/shards/{name}` rather than calling `POST /v1/sync/batch` (already implemented in `iqra-backend/gateway/src/http/sync-shards.ts`).
4. **P4 — `5-minute` focus staleness gate blocks free Gateway checks (`sync-scheduler.ts`):**  
   `sync.staleSec = 300` prevents `visibilitychange: visible` and `/library` navigation from checking for remote updates if the device synced within the last 5 minutes. While necessary for direct Drive `files.list` (`100` units), Gateway `GET /v1/sync/state` costs `0` Drive units; blocking focus checks for 5 minutes is the primary cause of perceived multi-device lag during sequential handoff.
5. **P5 — Coupling tiny `positions` records with large `annotations` shards (`shards.ts`):**  
   `positions` (~`150 B` per device) shares `[epub-]book-<bookId>.json` with `annotations` (highlights, notes, and chapter summaries that can grow to hundreds of kilobytes per heavily studied book), forcing full annotation-shard rewrites whenever a reading session closes on a new page.
6. **P6 — Architectural split-brain in `ReadingPilot` and Android Remote Config gap (`G6`):**  
   - `ReadingPilot` only covers one hardcoded Dev reader (`READING_SYNC_POC_READER_KEY`), one manually selected fresh PDF, and two record subsets (`positions` and `highlight`/`note`), excluding EPUBs, `sessions`, `readMarks`, summaries, bookmarks, `books`, `review`, and `settings`.
   - `EncryptedCheckpointFile` writes server-encrypted blobs (`READING_CONTENT_KEY_v1`) into `appDataFolder` via `createAppData` rather than updating standard `SCHEMA_VERSION = 1` JSON shards. If Iqra were unavailable—or when exporting via `backup.ts`—readers could not decrypt those checkpoints without Iqra's server secret, violating reader data ownership.
   - Android builds do not yet fetch `/config/v1.json` (`G6`), preventing dynamic sync tuning and client kill switches from reaching installed APKs.

---

## Evaluation Summary

### 1. Why Proposal A (Durable Object Intermediate Content Storage + Daily Flush) Is Rejected

- **Zero Google Drive cost savings up to ~8.5M–10M MAU:** Under class-debounced shard CAS (~`3.8` writes/DAU/day), Google Drive Standard Tier (`1,000,000 units/min` project cap, never bills) covers Iqra at `$0` up to `~1.5M–2M MAU`. Beyond that, Scaled Tier's free daily allowance covers **`7,000,000` Medium writes/day at `$0`**—enough for `~1.8M DAU` (`~9M MAU`). Dropping writes from `3.8` to `1.2` per DAU/day saves **`$0.00`** across every stage from `1K` to `8M MAU`.
- **`$5.6×` to `$30×` higher Cloudflare bill from SQLite row writes and cumulative storage:**
  - Cloudflare Workers Paid charges **`$1.00` per million SQLite rows written** (above `50M/month`) and **`$0.20` per GB-month** of SQLite storage (above `5 GB`).
  - Per-operation journaling (`change_log` + `UNIQUE(operation_id)` index + partial `winner` index + `sync_records` + `sync_state` + admission/usage counters) writes `6–8` SQLite rows per operation.
  - Durable Object storage accumulates across **all historical registered accounts** (~`2.5× MAU`, including dormant readers), whereas Google Drive provides `appDataFolder` storage free per user. At `1M MAU`, Proposal A increases total monthly infrastructure cost from **`$75.67`** to **`$420.73`** (coalesced shard buffer) or **`$2,294.95`** (operation journal + 15s polling).
- **Data loss on external OAuth revocation and silent night-time quota failures:**
  - If a reader revokes Iqra's Google permission in Google Account settings in the evening after taking study notes all day, the midnight `CheckpointAlarm` receives `401 invalid_grant` and **can never flush that day's notes to the reader's Drive**.
  - If the reader's Google Drive fills up (`storageQuotaExceeded`), a midnight background flush fails while the reader is offline/asleep instead of surfacing an immediate actionable warning during the active session.
- **Privacy, GDPR scope, and disaster recovery:** Keeping `ReaderLedger` free of reader content preserves Iqra's zero-content server posture and allows `adoptShards` to reconstruct a lost ledger from Drive in one `files.list` call with zero data loss (`RPO = 0` on Drive after every flush).

### 2. Evaluation of Proposal B (Near Real-Time Multi-Device Sync)

- **Human latency thresholds in reading workflows:**
  - *Solo reading (~93%–95% of sessions):* Only one device is open. Network sync during page turns has zero user value; local `IndexedDB` persistence (`< 5 ms`) plus reliable flush on reader close / app hide is sufficient.
  - *Sequential handoff (~4%–5% of sessions — phone closed, laptop opened 10–30s later):* Perceived as instant when `< 2–3 s` on app open/focus. Fixed by immediate flush on background/close + `15 s` focus staleness check (`GET /v1/sync/state` → `304`, `0` Drive units).
  - *Concurrent dual-device study (~1%–2% of sessions — reading on tablet/phone while viewing Notes Hub on desktop):* High-value power workflow where `1–3 s` live propagation feels magical, while `< 1 s` adds no extra utility and `> 20 s` breaks study flow.
  - *Same book open on two screens (< 0.5%):* Auto-jumping pages is disruptive; showing a non-intrusive *"Reached page X on another device — Jump"* pill within `3–10 s` is optimal UX.
- **Why Server-Sent Events (SSE) and Short Polling are rejected on Cloudflare:**
  - **SSE disables Durable Object Hibernation:** Cloudflare only supports Hibernation for WebSockets (`ctx.acceptWebSocket`), not open HTTP/SSE streams. Keeping DOs pinned in memory for `40 min/DAU/day` at `1M MAU` consumes `~2.0B GB-s/month` (**`~$25,300/month`**).
  - **Short polling (`5s–15s`)** wastes `1B–3.2B` empty requests/month at `1M MAU` (`+$485` to `+$1,450/month`) and prevents mobile cellular radios (4G/5G RRC) from sleeping.
- **Optimal mechanism — Presence-Activated Hibernatable WebSockets (`/v1/sync/live`):**
  - `ReaderLedger` tracks active distinct `installId`s (`10-minute` TTL) and returns `X-Iqra-Active-Peers: <count>` on sync responses.
  - When `Active-Peers == 0` (~95% of sessions), clients stay in **Solo Mode** (zero WebSockets, zero keepalive radio wakeups).
  - When `Active-Peers >= 1` (2+ devices of an entitled subscriber active concurrently), clients open a **Hibernatable WebSocket** to `ReaderLedger`. Idle duration costs **`0 GB-s`**, edge auto-responders (`setWebSocketAutoResponse`) answer keepalive pings with **`0` DO wakeups and `0` billed requests**, and server-to-client invalidation broadcasts (`{ type: "sync.changed", revision, shards }`) are **free (`$0`)**, achieving **`1–3 s`** end-to-end sync for **`< $5/month`** at `1M MAU`.

### 3. Evaluation of Proposal C (Free vs. Paid Synchronization & Monetization)

- **Why Manual-Only Sync for Free readers is rejected:**
  1. *Catastrophic data-loss & trust risk ("Forgotten-Tap Trap"):* ~80% of readers use a single mobile device and assume "Signed in with Google Drive" means automatic backup. Under manual-only sync, losing a phone or clearing browser storage wipes weeks of notes, sessions, and review cards—driving 1-star reviews and permanent churn before habit formation.
  2. *Unrecoverable multi-device dead-end:* Forgetting to tap `Sync Now` on a phone at home leaves changes unreachable from a laptop at work/university (`Sync Now` on the laptop cannot pull data trapped offline on a locked phone).
  3. *Negligible cost savings:* Automatic session-end/debounced sync costs **`$0.000076` per MAU/month** (`$75.67/month` for `1,000,000` readers). Moreover, prominent "Unsynced changes" warning badges provoke anxious manual taps after every edit, often increasing unbatched requests.
- **Recommended Tier Strategy ("Safety for All; Instant Continuity & Knowledge Mastery for Subscribers"):**
  - **Iqra Free:** Local instant save + **automatic safe background sync** (on reader close, app hide, import/delete, class timers, focus check, and rate-limited `Sync Now`), **`5` active installs** (existing anti-sharing safety cap, avoiding false multi-browser/reinstall evictions), `300 MB/day` & `1 GB/7d` Drive download budget (`2 GB` new-device restore), core daily Review due cap, and standard JSON backup.
  - **Iqra Plus / Subscriber (`$1.90` blended monthly regional PPP; annual plans on web to avoid `25–30%` fixed payment gateway fees):** **Instant Live Multi-Device Sync (`< 2–3 s`)** via Presence-Activated WebSockets + cross-device live resume chip, up to **`10` active installs**, **`1.5 GB/day` & `6 GB/7d`** transfer budget (`5 GB` restore), paired with high-converting PKM & mastery value that appeals equally to single-device and multi-device readers (**Unlimited daily Spaced-Repetition Review & advanced modes, 1-click Markdown/PDF/Obsidian/Notion/Anki study exports, cross-book full-text note search, extended historical analytics, and private Reading Circles**), supported by a contextual **14-day no-card trial** triggered at high-intent moments (2nd device sign-in or 25th annotation/review item).

---

## Financial & Scalability Comparison (Verified December 2026 Pricing)

### Assumptions

- **Activity & Accounts:** `DAU / MAU = 20%`; total historical registered accounts = `2.5× MAU`; peak minute = `4×` daily average.
- **Daily per-DAU workload:** `1.6` sessions (`40 min` active), `55` page turns (`40` forward), `8` note/highlight/review edits, `0.15` book downloads (`1.5 MB/DAU/day` egress), `0.05` book uploads; `22%` multi-device ownership, `5%` concurrent dual-device sessions.
- **Revenue baseline:** `$1.90` gross blended monthly price → **`$1.615` net** after `15%` store fee; `1%` conservative and `2%` base free-to-paid conversion.

### Architecture Cost & Quota Matrix (`1K` to `10M MAU`)

| Metric / Architecture | `1K MAU` (`200 DAU`) | `10K MAU` (`2K DAU`) | `100K MAU` (`20K DAU`) | `1M MAU` (`200K DAU`) | `5M MAU` (`1M DAU`) | `10M MAU` (`2M DAU`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **1. Current `develop` As-Is (with P1–P3 bugs)** | | | | | | |
| Drive peak (`units/min` of `1M` Standard cap) | `3,225` (`0.3%`) | `32,250` (`3.2%`) | `322,500` (`32.3%`) | `3,225,000` (`322%` — Scaled) | `16.1M` (Scaled) | `32.3M` (Scaled) |
| Drive + Cloudflare + CP/Domain (`/mo`) | `$0 + $0 + $1` | `$0 + $5.71 + $1` | `$0 + $21.98 + $1` | `$0 + $498.91 + $16` | `$100.5K + $2.71K + $46` | `$303K + $5.48K + $46` |
| **Total Monthly Infrastructure** | **`$1.00`** | **`$6.71`** | **`$22.98`** | **`$514.91`** | **`$103,260`** | **`$308,528`** |
| **2. Proposal A + B (DO Journal + Daily Flush + 15s Poll)** | | | | | | |
| Drive peak (`units/min`) | `76` | `764` | `7,639` | `76,389` (`7.6%`) | `381,944` (`38%`) | `763,889` (`76%`) |
| Cloudflare (`/mo`, incl. SQLite rows & storage) | `$0` | `$9.26` | `$181.37` | `$2,278.95` | `$11,624.75` | `$23,329.25` |
| **Total Monthly Infrastructure** | **`$1.00`** | **`$10.26`** | **`$182.37`** | **`$2,294.95`** | **`$11,671`** | **`$23,375`** |
| **3. Proposal A + B Optimized (Coalesced DO + Hib. WS)** | | | | | | |
| Cloudflare (`/mo`, incl. `$0.20/GB` × `2.5× MAU`) | `$0` | `$5.87` | `$26.50` | `$404.73` | `$2,234.53` | `$4,523.80` |
| **Total Monthly Infrastructure** | **`$1.00`** | **`$6.87`** | **`$27.50`** | **`$420.73`** | **`$2,281`** | **`$4,570`** |
| **4. Recommended (Shard CAS + Decoupled Positions + Presence WS)** | | | | | | |
| Drive peak (`units/min` of `1M` Standard cap) | `258` (`0.03%`) | `2,581` (`0.26%`) | `25,806` (`2.6%`) | **`258,056` (`25.8%` Std!)** | `1.29M` (Scaled `$0`) | `2.58M` (Scaled) |
| Drive Egress (`GiB/day` of `1,024 GiB`) | `0.3` | `2.9` | `29.3` (`2.9%`) | `293.0` (`28.6%`) | `1,465` (governed) | `2,930` (governed) |
| Google Drive API (`/mo`) | **`$0`** | **`$0`** | **`$0`** | **`$0`** | **`$0`** | `$600–$4,200` |
| Cloudflare Workers + DO (`/mo`) | **`$0` (Free)** | **`$0` (Free)** | **`$6.60`** | **`$59.67`** | **`$501.49`** | **`$1,057.73`** |
| Control Plane (Neon + Cloud Run + Domain `/mo`) | `$1.00` | `$1.00` | `$1.00` | `$16.00` | `$46.00` | `$46.00` |
| **Total Monthly Infrastructure** | **`$1.00`** | **`$1.00`** | **`$7.60`** | **`$75.67`** | **`$547.49`** | **`$1,656–$5,304`** |
| **Cost per MAU / Break-even Subscribers** | `$0.001` / `1 sub` | `$0.0001` / `1 sub` | `$0.000076` / `5 subs` | **`$0.000076` / `47 subs`** | `$0.00011` / `339 subs` | `$0.00017` / `1,026 subs` |
| **Net Operating Margin @ `1%` / `2%` Conv.** | `+$15` / `+$31` | `+$161` / `+$322` | `+$1,607` / `+$3,222` | **`+$16,074` / `+$32,224`** | `+$80.2K` / `+$161K` | `+$156K` / `+$318K` |

### Sensitivity Analysis at `1,000,000 MAU` (Recommended Architecture)

| Scenario | Parameters Varied | Drive Peak (`units/min`) | Cloudflare | Drive | Total Infra | Net Revenue | Operating Profit (Infra Margin) | Break-even Subs |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Baseline** | `20% DAU`, `1.5%` conv, `$1.615` net | `258,056` (Standard) | `$61.08` | `$0` | **`$77.08`** | `$24,225` | **`+$24,148` (`99.7%`)** | `48` (`0.0048%`) |
| **Pessimistic Revenue** | `0.5%` conv, `$1.00` gross (`$0.85` net) | `258,056` (Standard) | `$61.08` | `$0` | **`$77.08`** | `$4,250` | **`+$4,173` (`98.2%`)** | `91` (`0.0091%`) |
| **Heavy Usage** | `35% DAU/MAU`, `7` writes/DAU, `15%` live dual-device | `828,333` (Scaled) | `$188.44` | `$0` | **`$204.44`** | `$24,225` | **`+$24,021` (`99.2%`)** | `127` (`0.0127%`) |
| **Worst-Case Combined** | `35% DAU`, `7` writes, `alt=media` billed as **Premium (`1M/d`)**, `0.5%` conv @ `$0.85` net | `828,333` (Scaled) | `$188.44` | `$0` (`875K < 1M`) | **`$204.44`** | `$4,250` | **`+$4,046` (`95.2%`)** | `241` (`0.0241%`) |
| **PKM Bundle Target** | `25% DAU`, `2.5%` conv, `$1.87` net | `322,569` (Standard) | `$87.97` | `$0` | **`$103.97`** | `$46,750` | **`+$46,646` (`99.8%`)** | `56` (`0.0056%`) |

### Scaling Thresholds & Pre-Planned Actions

1. **`~30K–33K MAU` (`~6.5K DAU`):** Cloudflare Workers Free daily ceiling (`100K/day`). Move to Workers Paid (`$5/mo`) once subscription revenue exceeds `$5/mo` (`4` subscribers), with Cloudflare spending caps set at `2×` expected monthly spend.
2. **`~1.5M–2.0M MAU` (`~350K DAU`):** Approach `80%` of Drive Standard Tier `1M units/min` peak and `1 GB` Neon Free storage. Upgrade Neon to Launch (`~$15/mo`) and enroll the Drive OAuth project in Scaled Tier using an isolated billing account with a `$10` budget alert and automatic billing-disable fence (daily allowances keep Drive bill at `$0`).
3. **`~2.4M–3.5M MAU` (`~500K–700K DAU`):** Binary book download egress approaches `700 GiB–1 TiB/day`. Governed automatically by the 16 `Governor` DOs and per-plan byte caps; if Google enforces `1 TiB/day` on Scaled Tier without offering a quota increase, add an optional `24h` encrypted R2 transit cache (`$0` egress) solely for active multi-device subscriber transfers.
4. **`~8.5M–10M MAU` (`~1.8M DAU`):** Daily Medium writes approach Google's `7M/day` free allowance. Tune non-urgent class debounce timers via `/config/v1.json` before introducing any server-side write-back coalescing.

---

## Decision Register (Accepted 20 December 2026)

| ID | Decision | Alternatives Considered | Accepted Option & Rationale | Trade-offs & Risks | Confidence | Revisit Conditions |
| --- | --- | --- | --- | --- | :---: | --- |
| **DR-01** | **Durable Object storage role & Source of Truth** | 1) Drive-authoritative Shard CAS (DO holds auth, budgets, shard revs, and ephemeral presence only)<br>2) Full DO SQLite content buffer + daily flush (Proposal A)<br>3) Hybrid persistent DO buffer for notes/positions | **Option 1.** Saves `$345–$2,219/mo` at `1M MAU`, preserves `100%` reader data ownership and zero-content server posture, prevents data loss on OAuth revocation, and keeps `RPO = 0` on Drive after every flush. | Each flush writes to Drive (`~250–500 ms` asynchronously; invisible to the reader due to instant `IndexedDB` writes). | High (`95%`) | Only if Iqra exceeds **`8.5M MAU`** and Drive Scaled Tier Medium write overages exceed DO SQLite storage + row-write costs. |
| **DR-02** | **Fate of isolated `ReadingPilot` journal** | 1) Expand `SqliteReadingJournal` + `EncryptedCheckpointFile` to all data<br>2) Maintain dual sync engines<br>3) Retire `ReadingPilot` and unify all tables on `/v1/sync/shards` & `/v1/sync/batch` | **Option 3.** Eliminates split-brain exclusion filters and server-key-encrypted Drive blobs that break `backup.ts` and independent Drive recovery. | Removes PoC journal endpoints and code across `Iqra` and `iqra-backend`. | High (`95%`) | None — single unified sync engine is mandatory before public launch. |
| **DR-03** | **Shard granularity & reading-progress classification** | 1) Keep `positions` inside `book-<id>.json` and `lastPageReached` under `library`<br>2) Classify progress-only `Book` updates as `readingState` and split `positions` into `[epub-]positions.json` | **Option 2.** Stops per-page `library.json` uploads immediately and shrinks position flushes to `~1–3 KB` instead of rewriting large annotation shards. | Client must still read legacy `positions` entries from existing `book-<id>.json` shards during merge for backward compatibility. | High (`95%`) | If active books per reader ever push `positions.json` past `256 KB`, partition by active-year or recent-books window. |
| **DR-04** | **Near real-time multi-device mechanism** | 1) Short polling (`5s–15s`)<br>2) SSE<br>3) Always-on WebSockets<br>4) **Presence-Activated Hibernatable WebSockets (`/v1/sync/live`) + `15 s` Gateway focus check** | **Option 4.** Zero sockets/radio wakeups for ~95% solo sessions; `1–3 s` live sync when `>= 2` subscriber devices are active (`< $5/mo` at `1M MAU`); `1–2 s` sequential handoff on focus. | Requires ticket-authenticated WS upgrade, attachment serialization across hibernation, and calm non-jumping open-reader UX. | High (`90%`) | Automatic client fallback to presence-gated `20 s` polling when corporate firewalls block WebSockets. |
| **DR-05** | **Optimistic CAS writes & batching** | 1) Keep pre-PUT `GET` and per-shard sequential `PUT`<br>2) Skip pre-PUT `GET` when `rev` is known (`If-Match` CAS; `GET` + re-merge only on `409`), send `If-None-Match` on `/v1/sync/state`, and use `POST /v1/sync/batch` | **Option 2.** Cuts `200` Drive quota units and one round trip from `> 99%` of shard writes and batches multi-shard session flushes into one Worker request. | Adds `1` retry round trip on rare `< 1%` concurrent shard conflicts (`409`). | High (`98%`) | None. |
| **DR-06** | **Free vs. Paid sync differentiation** | 1) Manual-only sync on Free (Proposal C)<br>2) Low 2-device cap on Free<br>3) **Free: automatic safe session/background/debounce sync + `Sync Now` (`5`-install anti-sharing safety cap, byte/unit budgets) · Subscriber: instant live WS sync (`< 3s`) + higher transfer caps (`1.5 GB/d`, `6 GB/7d`) + `10`-install ceiling** | **Option 3 (refined 21 Dec 2026).** Prevents catastrophic Free data loss and avoids annoying multi-browser/reinstall evictions when marginal device sync cost is near zero; resource abuse is already bounded by remote-configurable daily/weekly byte and Drive unit caps. | Sync speed alone does not convert single-device readers; paired with `DR-07`. | High (`95%`) | If abuse telemetry shows account-sharing pressure not caught by byte/unit budgets, tune `session.maxDevices` or transfer caps dynamically via Admin V3. |
| **DR-07** | **Core subscription value anchor & Android Remote Config (`G6`)** | 1) Monetize sync alone<br>2) **Anchor `Iqra Plus` on Live Continuity + Knowledge Mastery (Unlimited Review, Markdown/PDF/Obsidian Exports, Cross-Book Search, Extended Stats, Private Circles) + enable Android Remote Config (`G6`)** | **Option 2.** Appeals to `100%` of serious readers (single- and multi-device), supports `1.8%–3.0%` conversion with a contextual 14-day trial, and ensures `/config/v1.json` reaches Android APKs. | Export and advanced review capabilities ship in their own feature slices alongside the sync rollout. | High (`90%`) | Feature-attribution conversion telemetry after first `10,000 MAU`. |
