# Unified Sync v2 — Phased Implementation & Acceptance Specification

**Date:** 20 December 2026 · **Audience:** Coding agent (`Codex`, `Claude Code`, `Antigravity`) · **Status:** Owner-approved architecture ([Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md)).

Use [GOAL.md](GOAL.md) as the agent entry prompt and update [docs/work-in-progress/unified-sync-architecture/README.md](../../work-in-progress/unified-sync-architecture/README.md) as each slice progresses.

## Read First

1. Both repository `AGENTS.md` files, [docs/README.md](../../README.md), [docs/kb-guide.md](../../kb-guide.md), and [docs/features.md](../../features.md).
2. [Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md) (`DR-01` through `DR-07`) and [Drive Gateway ADR](../../system/decisions/adr-drive-gateway.md).
3. System specs: [Data model](../../system/data-model.md), [Target architecture](../../system/target-architecture.md), [Backend guidelines](../../system/backend-guidelines.md), [Cost model](../../system/cost-model-and-billing-protection.md).
4. Feature specs: [Sync policy](../../features/sync/sync-policy.md), [Gateway API](../../features/drive-gateway/api.md), [Gateway sync API](../../features/drive-gateway/sync-api.md), [Presence-activated live sync](../../features/drive-gateway/live-sync.md), [Reader ledger](../../features/drive-gateway/reader-ledger.md), [Limits and abuse](../../features/drive-gateway/limits-and-abuse.md), and [Remote config](../../features/platform/remote-config.md).

---

## Delivery Sequence Overview

Effort is on the repository's `1–10` relative planning scale (`AGENTS.md`). Each phase is a clean PR boundary with independent verification and rollback.

| Phase | Depends on | Repos | Effort | Deliverable and Exit Gate |
| --- | --- | --- | ---: | --- |
| **S0** | — | `Iqra`, `iqra-backend` | `2` | Baseline verification of both `develop` heads, GitHub issue linkage, and realistic `PositionService` + `SyncEngine` benchmark reproducing `P1` and `P2`. |
| **S1** | `S0` | `Iqra` | `4` | Fix `P1` (`lastPageReached` write storm), `P2` (redundant pre-`PUT` `GET`), `P3` (`If-None-Match` `304` + `/v1/sync/batch`), and `P4` (`sync.focusStaleSec = 15 s`). |
| **S2** | `S0` | `Iqra` | `2` | Enable Android Remote Config delivery (`G6`: production config origin, CORS for `https://localhost`, and `Iqra-Config-Version` trigger). |
| **S3** | `S1` | `iqra-backend` → `Iqra` | `4` | Decouple `positions.json` and `epub-positions.json` shards (`S3.1` Gateway allowlist first, then `S3.2` client routing + legacy `book-<id>.json` read fallback + `backup.ts` check). |
| **S4** | `S1`, `S3` | `Iqra` → `iqra-backend` | `4` | Retire `ReadingPilot` cleanly (`S4.1` remove client pilot & exclusion filters; `S4.2` remove `/v1/sync/changes`, `/v1/sync/bootstrap`, `SqliteReadingJournal`, and `EncryptedCheckpointFile`). |
| **S5** | `S4` | `iqra-backend` → `Iqra` | `4` | Free vs. Subscriber plan limits & continuity UX (transfer caps, `sync.live.*` catalog keys, `session.maxDevices` kept at `5` Free / `10` Subscriber safety cap, `/v1/me` capability exposure, bilingual eviction guidance). |
| **S6** | `S5`, `S2` | `iqra-backend` → `Iqra` | `7` | Presence-Activated Hibernatable WebSockets (`/v1/sync/live-ticket` + `/v1/sync/live`, `X-Iqra-Active-Peers`, edge ping/pong auto-response, `LiveSyncService`, calm open-reader position jump chip, adaptive-poll fallback, and two-device acceptance). |

---

## Detailed Phase Specifications

### S0 — Baseline Check, Issue Setup & Repro Benchmark

1. **Inspect live `develop` heads** in `Iqra` and `iqra-backend`, plus open PRs and GitHub Project issues. Do not assume line numbers from an older checkout.
2. **Track work per `AGENTS.md`:** Create or refine linked GitHub Project issues with issue type, existing labels, effort (`1–10`), agent assignee, and exact task branch before moving to *In progress*.
3. **Add realistic reading-session measurement fixture** in `app/src/app/sync/sync-engine.spec.ts` (or `position-sync.spec.ts`):
   - Drive page turns through **`PositionService.schedule()` / `PositionService.flush()`** (not raw `repo.put('positions')`) on a newly imported book (`lastPageReached: 0`) across 60 forward page turns (one every 30 s for 30 minutes) plus 3 bursts of 5 highlights, followed by reader exit (`SyncScheduler.afterReader`).
   - Record baseline counts before `S1` (reproducing the `library.json` write storm and pre-`PUT` `readText` calls) so `S1` proves the exact drop.

---

### S1 — Client Sync Efficiency & Sequential Handoff Fixes (`P1`–`P4`)

**Repository:** `Iqra` (`app/src/app/`)

#### S1.1 — Fix `P1`: Stop forward page turns from triggering `library` debounce (`position.service.ts`, `sync-policy.ts`, `repo.ts`)

- **Root cause:** `PositionService.write()` calls `repo.update<Book>('books', w.bookId, ...)` to advance `Book.lastPageReached` on every forward page turn. `sync-policy.ts` maps all `books` mutations to `SyncClass = 'library'` (`10 s` debounce / `120 s` max wait).
- **Required behaviour:**
  - Updating reading-progress fields on `Book` during active reading (`lastPageReached` and automatic `startedAt` when crossing 3 pages read) must classify under **`readingState`** timing (`no timer while reading` / `sync.class.readingState.maxWaitSec = 900 s`, flushed immediately on reader close, app hide, sign-out, or manual sync).
  - Deliberate library mutations on `Book` (import `addedAt`, `deleted` tombstone, `title`, `author`, `status` manual change, `categoryIds`, `tags`, `subject`, `favorite`, `rating`, `review`, `progressMode`, `pageMode`, `pageCurl`, `textDirection`, `driveFileId`, `coverFileId`) must keep their existing **`library`** (`10 s / 120 s`) and **`urgentDebounceSec`** (`2 s` on import/delete) timings.
  - Implementation note: either pass an explicit sync class hint on `Repo` mutations (`{ syncClass?: SyncClass }`) or compare/tag reading-progress-only updates cleanly without fragile heuristics. Keep `Book.lastPageReached` persisted immediately in `IndexedDB` so local UI progress bars stay instant offline.

#### S1.2 — Fix `P2`: Optimistic CAS writes without redundant pre-`PUT` download (`drive-adapter.ts`, `gateway-drive.ts`, `sync-engine.ts`)

- **Root cause:** `SyncEngine.pushShard()` always downloads the remote shard (`drive.readText(fileId)` → `200` Drive quota units) right before calling `drive.writeAppDataJson()`, even when `pull()` just verified the local shard is already synced with the latest remote revision.
- **Required behaviour:**
  - Add an explicit capability or CAS write contract on `DriveAdapter` (e.g., `supportsCas?: boolean` or `writeAppDataJson` accepting expected revision / returning structured `DriveConflictError(currentRev)` on `409`).
  - When `supportsCas` is `true` (`GatewayDrive`) and `state.remoteId` is known with no unpulled remote change:
    1. Build the `ShardDoc` directly from local `IndexedDB` tables for that shard (applying the same tombstone pruning rules in `mergeIntoLocal` / `pruneTombstones`).
    2. Push immediately with `If-Match: "<expectedRev>"` (`"0"` when creating a new shard)—**zero `GET /v1/sync/shards/{name}` before `PUT`**.
    3. If the Gateway returns `409 Conflict` (`{ rev }`), pull `GET /v1/sync/shards/{name}`, run `mergeIntoLocal()` inside the `Dexie` transaction, and retry the write once with the new `ETag`/`rev` (falling back to standard retry backoff if a second concurrent conflict occurs).
  - Keep `GoogleDrive` (legacy non-CAS direct adapter) behavior unchanged until direct Drive is retired.

#### S1.3 — Fix `P3`: `If-None-Match` (`304`) and `POST /v1/sync/batch` (`gateway-drive.ts`, `sync-engine.ts`)

- **State check (`304`):** `GatewayDrive` caches the last known `{ revision, listing }` in memory (reset on account switch or sign-out) and sends `If-None-Match: "<revision>"` on `GET /v1/sync/state`. On `304 Not Modified`, return the cached shard listing immediately with zero JSON parsing.
- **Batch writes:** Implement `writeAppDataBatch?(writes: { name: string; json: string }[])` on `GatewayDrive` calling `POST /v1/sync/batch` (chunking into batches of at most `10` shards and `<= 7.5 MB` UTF-8 bytes to stay safely inside the Gateway's `10`-shard / `8 MB` limit). Process per-shard `{ name, status, rev }` results individually: commit `200` shards, pull-merge-retry `409` shards, and restore `dirty = true` on any failed shard without aborting sibling shards.

#### S1.4 — Fix `P4`: Fast Gateway focus staleness (`remote-config.ts`, `sync-scheduler.ts`)

- Add `'sync.focusStaleSec': { def: 15, min: 5, max: 300 }` to `NUMBER_SPECS` in `app/src/app/core/remote-config.ts`.
- In `SyncScheduler.syncIfStale()`, use `sync.focusStaleSec` when `GatewayDrive` / Gateway session is active (since `/v1/sync/state` costs `0` Drive units), and keep `sync.staleSec` (`300 s`) only when running against direct `GoogleDrive`.

#### S1 Exit Verification

- `npx vitest run` in `app/` passes, including:
  - Realistic 30-minute `PositionService` + `SyncEngine` session (60 forward page turns + 15 highlights + reader close): **`<= 5` non-library shard writes plus at most two library writes (`<= 7` total), `0` pre-write `readText` calls on unconflicted Gateway pushes, and `0` `10 s` reading-progress-triggered `library.json` pushes**. Owner clarification (20 December 2026): retain the `900 s` safety checkpoint, allowing one mid-session library checkpoint and a final flush..
  - Simulated `409 Conflict` between two devices on `GatewayDrive`: both edits survive after pull-merge-retry with no lost records.
  - `304` caching and `POST /v1/sync/batch` partial failure (`200` + `409` + `429`) unit tests in `gateway-drive.spec.ts`.

---

### S2 — Android Remote Config Delivery (Decision `G6`)

**Repository:** `Iqra` (`app/public/_headers`, `app/src/environments/`, `app/src/app/core/remote-config.ts`, `app/src/app/sync/gateway-drive.ts`, `.github/workflows/`)

1. **Origin wiring:** Wire `IQRA_CONFIG_ORIGIN` pointing native Android builds at the public web origin serving `/config/v1.json` (never behind Cloudflare Access interactive login). Keep the existing download origin `IQRA_ANDROID_ORIGIN` independent. Deploy public CORS headers through the approved production release process.
2. **CORS & caching headers:** Update `app/public/_headers` for `/config/*` to include:
   - `Cache-Control: no-cache`
   - `Access-Control-Allow-Origin: https://localhost` (verify exact Capacitor Android WebView origin in `capacitor.config.ts`; if multiple origins are needed, handle via Worker asset headers or `_headers`)
   - `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`
3. **Gateway version hint:** When any `GatewayDrive` response includes `Iqra-Config-Version` (or `X-Iqra-Config-Version`) differing from `RemoteConfig.version()`, trigger `RemoteConfig.refresh()` asynchronously (debounced to at most once per `30 s`) so server/config updates apply within one sync pass.
4. **Exit Verification:** Unit tests in `remote-config.spec.ts` verifying native `configUrl()`, version-header refresh trigger, clamping, and offline fallback.

---

### S3 — Decouple Lightweight Positions Shard (`positions.json` / `epub-positions.json`)

**Repositories:** `iqra-backend` first (`S3.1`), then `Iqra` (`S3.2`) — strict **`expand → migrate`** order!

#### S3.1 — Backend shard-name allowlist (`iqra-backend`)

- Inspect `gateway/src/core/shards.ts` (`isValidShardName`), `packages/sync-core` (if present), and `packages/contracts/openapi/gateway-public.yaml`.
- Expand the valid shard filename regex to accept `positions.json` and `epub-positions.json`:
  `^(?:(?:epub-)?(?:library|positions|review|book-[A-Za-z0-9._-]+|sessions-\d{4}-\d{2})|reading-imports)\.json$` (match existing character-class hardening in `gateway/src/core/shards.ts`).
- Add unit tests in `gateway/test/` verifying `GET`/`PUT`/`POST /v1/sync/batch` and `adoptShards` accept `positions.json` and `epub-positions.json` while still rejecting path traversal or arbitrary filenames.
- Merge and deploy `S3.1` to Dev Gateway **before** merging `S3.2`.

#### S3.2 — Client shard routing & zero-loss legacy fallback (`Iqra`)

- Update `SHARD_NAME` in `app/src/app/sync/sync-engine.ts` and `shardFor()` in `app/src/app/sync/shards.ts`:
  - `case 'positions': return epub ? 'epub-positions.json' : 'positions.json';`
  - `annotations` and `readMarks` remain in `${epub ? 'epub-' : ''}book-${String(rec['bookId'])}.json`.
- **Backward compatibility with existing `book-<id>.json` files on Drive:**
  - Verify `SyncEngine.mergeIntoLocal(shard, remote)`: because it loops over `TABLES` and matches `shardFor(table, r) === shard || remoteIds.has(r.id)`, any legacy `positions` rows stored inside an existing `book-<id>.json` are still read and compared against local `positions` via `wins(a, b)` (so a newer local position in `positions.json` is never overwritten by an older legacy position in `book-<id>.json`, and an unmigrated remote position on a fresh device is still imported!).
  - When `book-<id>.json` is next pushed, `merged['positions']` must **not** re-embed `positions` rows into `book-<id>.json` (verify line `const kept = retain(result.merged).filter(r => shardFor(table, r) === shard)` so migrated positions move cleanly to `[epub-]positions.json` without duplicating across two shards!).
- **Backups (`app/src/app/data/backup.ts`):** Verify export and import work seamlessly (backups serialize by table, independent of Drive shard grouping; add a regression spec in `backup.spec.ts` to confirm).
- **Exit Verification:** Unit tests in `shards.spec.ts`, `sync-engine.spec.ts` (including upgrading a simulated Drive `appDataFolder` that already has `positions` inside `book-x.json` across two devices), and `backup.spec.ts`.

---

### S4 — Retire Isolated `ReadingPilot` Journal (`DR-02`)

**Repositories:** `Iqra` first (`S4.1`), then `iqra-backend` (`S4.2`) — strict **`contract` order** (stop callers before removing server routes).

#### S4.1 — Remove client `ReadingPilot` (`Iqra`)

1. Remove `app/src/app/sync/reading-pilot.service.ts`, `reading-pilot.service.spec.ts`, and `reading-pilot-model.ts`.
2. Clean `SyncEngine` (`sync-engine.ts`), `app.config.ts`, `core/remote-config.ts` (`sync.readingPilot.*` keys), `debug/dev-gateway-session.ts`, and `debug/dev-gateway-sign-in.page.ts` so all books (PDF and EPUB) and all annotations/positions flow exclusively through `SyncEngine` + `GatewayDrive`.
3. **Dexie storage safety (`core/db.ts`):** Do **not** break existing browser IndexedDB opens. Either keep the unused `readingPilot` store declaration empty or clear it in an additive Dexie version step tested against an existing v5/v6 IndexedDB fixture.

#### S4.2 — Remove Gateway reading journal & encrypted checkpoints (`iqra-backend`)

1. Remove `/v1/sync/changes`, `/v1/sync/bootstrap`, and `manualCheckpointPath` routing from `gateway/src/http/index.ts`, plus `manual-checkpoint.ts`, `reading-journal.ts`, `reading-schema.ts`, `checkpoint-alarm.ts`, `checkpoint-file.ts`, `checkpoint-jobs.ts`, `checkpoint-drive.ts`, `checkpoint-time.ts`, `reading-order.ts`, `reading-validation.ts`, `reading-content.ts`, and their `ReaderLedger` methods (`appendReading`, `readReading`, `manualCheckpoint`, `buildReadingCheckpoint`).
2. Remove `READING_SYNC_POC_READER_KEY` and `READING_CONTENT_KEY_v1` from Worker env types and `wrangler.toml` / deployment configs (do not delete cloud secrets without owner confirmation per `AGENTS.md`).
3. **Catalog compatibility check (`expand → migrate → contract`):** Before removing `readingSync.*` keys from `packages/contracts/limits.ts` and Java `ControlPatch` / Admin V3 settings catalog, verify how `Control` DO and Postgres `admin_control_settings` parse persisted JSON snapshots containing legacy keys. Ignore unknown legacy keys gracefully on read before removing them from the catalog schema so Admin V3 and `Control` DO never fail on existing Dev data!
4. **Ledger SQLite safety:** Existing Dev `ReaderLedger` SQLite instances that ran the PoC may contain `change_log`, `sync_records`, `checkpoint_job`, or `reading_sync_usage` tables. Leave dormant tables untouched or drop only PoC-exclusive tables via `DROP TABLE IF EXISTS` in a tested migration (`migrations.ts`) while preserving `usage_day` compatibility.
5. **Exit Verification:** Full `Iqra` unit suite + `iqra-backend` contract lint, `npm run typecheck`, Vitest/workerd suite, and Spring `control-plane` tests pass.

---

### S5 — Plan Limits & Free vs. Subscriber Continuity Foundation (`DR-06` & `DR-07`)

**Repositories:** `iqra-backend` (`S5.1`), then `Iqra` (`S5.2`)

#### S5.1 — Contracts, Gateway & Control Plane defaults (`iqra-backend`)

Update `packages/contracts/limits.ts`, regenerated OpenAPI/JSON artifacts, Gateway control enforcement, and Admin V3 settings catalog defaults:

| Limit / Switch Key | Type & Range | `free` Default | `subscriber` Default | Enforcement Point |
| --- | --- | ---: | ---: | --- |
| `session.maxDevices` | integer `1..20` | `5` | `10` | `ReaderLedger.signIn()` (anti-sharing safety cap only, preserving existing `5` default on Free so multi-browser/reinstall readers are not unnecessarily evicted; evicts oldest beyond max with `revoke_reason = 'device_limit'`) |
| `books.down.bytesPerDay` | integer `1..10B` | `300_000_000` | `1_500_000_000` | `ReaderLedger.reserve('book.download')` |
| `books.down.bytesPer7Days` | integer `1..50B` | `1_000_000_000` | `6_000_000_000` | `ReaderLedger.reserve('book.download')` |
| `books.restore.bytesPer30Days` | integer `1..20B` | `2_000_000_000` | `5_000_000_000` | `ReaderLedger.reserve('book.restore')` |
| `sync.live.switch` | global boolean | `true` | `true` | Global emergency kill switch for `/v1/sync/live*` |
| `sync.live.enabled` | per-plan boolean | `false` | `true` | Plan entitlement checked by `POST /v1/sync/live-ticket` and exposed in `/v1/me` `limits` |
| `sync.live.maxSocketsPerReader` | integer `0..20` | `0` | `10` | Concurrent open WebSockets cap in `ReaderLedger` (`0` disables live WS on Free) |
| `sync.live.peerTtlSec` | integer `60..3600` | `600` | `600` | Active peer presence window (`10 min`) |

*(Check whether `ControlPatch.java` and `packages/contracts/limits.ts` already support per-plan booleans; if booleans are currently global-only per `plan-catalog.md`, represent `sync.live.maxSocketsPerReader` as `integer('sockets', 0, 20, 0, 10)` where `0` disables live WebSockets on Free without inventing a new boolean category! Verify and prefer reusing `integer` if it avoids cross-service schema churn.)*

#### S5.2 — Client continuity & honest Free experience (`Iqra`)

1. **Preserve full automatic safe sync & generous device access on Free:** Confirm Free accounts execute all automatic flushes (reader exit, app hide, import/delete, class timers, `15 s` Gateway focus check, and rate-limited manual `Sync Now`) across up to `5` active installs without artificial 2-device friction; resource protection relies on daily/weekly byte and Drive unit budgets (all remote-configurable via Admin V3).
2. **Entitlement reading:** Cache the account's effective `plan` and `limits` (`maxSocketsPerReader > 0` / `maxDevices`) from `/v1/me` / `/v1/auth/google` in memory/session state.
3. **Clear signed-in devices & session-eviction UX:** When a device receives `401 session_revoked` (e.g., evicted because the account exceeded its `session.maxDevices` safety ceiling), keep all local books and notes intact, transition sync cleanly to `paused`, and show clear bilingual guidance in Settings › Account (Arabic & English) explaining the active-session ceiling and allowing one-tap reconnect.

---

### S6 — Presence-Activated Hibernatable WebSockets & Calm Live Handoff (`DR-04`)

**Specification:** [docs/features/drive-gateway/live-sync.md](../../features/drive-gateway/live-sync.md)  
**Repositories:** `iqra-backend` (`S6.1`), then `Iqra` (`S6.2`)

#### S6.1 — Gateway Presence & Hibernatable WebSocket (`iqra-backend`)

1. **Presence tracking & CORS headers (`sync-shards.ts`, `reader-ledger.ts`):**
   - On every authenticated `/v1/sync/*` call, record `recentPeers.set(installId, { sid, lastSeenAt: now })` in `ReaderLedger` memory, prune entries older than `peerTtlSec * 1000`, union with active `installId`s from `this.ctx.getWebSockets()` attachments (`deserializeAttachment()`), and return `X-Iqra-Active-Peers: <otherInstallsCount>`.
   - Ensure CORS preflight and responses expose `X-Iqra-Active-Peers`, `X-Iqra-Sync-Revision`, and `Iqra-Config-Version`.
2. **Ticket endpoint (`POST /v1/sync/live-ticket`):**
   - Verify active session JWT, `sync.enabled`, `sync.live.switch`, account not suspended/blocked, and `maxSocketsPerReader > 0` (else `403 { error: 'plan_upgrade_required' }`).
   - Generate `24` random bytes via WebCrypto, format ticket `<rk>.<base64url(random)>`, store `SHA-256(ticket)` in `ReaderLedger` memory (`expiresAt = now + 60_000`, cap map to `10` entries by pruning expired/oldest), and return `200 { ticket, expiresInSec: 60 }` with `Cache-Control: no-store`. Zero SQLite writes!
3. **Hibernatable WebSocket upgrade (`GET /v1/sync/live?ticket=…`):**
   - Worker parses `<rk>` before `.`, validates `isReaderKey(rk)`, and forwards the raw `Upgrade: websocket` `Request` directly to `env.READER_LEDGER.idFromName(rk)`.
   - `ReaderLedger.fetch(request)` hashes and deletes the single-use ticket (replay returns `401`), re-verifies `this.authorized({ sid, iid }, now)` and socket cap (evicting oldest socket from the *same* `installId` first if reconnecting), creates `new WebSocketPair()`, calls:
     ```ts
     this.ctx.acceptWebSocket(server, [sid, installId]);
     server.serializeAttachment({ sid, installId, connectedAt: now });
     ```
     sends `{"type":"hello","revision":currentRevision,"activePeers":otherPeers}`, notifies sibling sockets with `{"type":"peers.changed","activePeers":...}`, and returns `new Response(null, { status: 101, webSocket: client })`.
4. **Zero-wake keepalive & hibernation handlers (`ReaderLedger`):**
   - In `ReaderLedger` constructor:
     `this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));`
   - Implement `webSocketMessage(ws, msg)` (ignore or rate-limit unexpected frames; close abusive sockets sending `> 20` non-ping frames/min or frames `> 4 KB` with `1008`), `webSocketClose(ws, code, reason)`, and `webSocketError(ws)` updating sibling sockets' `peers.changed`.
5. **Broadcast on commit & revocation:**
   - Inside `commitShardWrite` (and batch commit), broadcast `{"type":"sync.changed","revision":committed.revision,"shards":committedNames,"sourceInstallId":ctx.installId}` to every socket in `this.ctx.getWebSockets()` whose `deserializeAttachment()` has `installId !== ctx.installId` and whose `sid` is still live (`live(this.session(att.sid), now)`). Close any revoked socket immediately with `4401`.
   - On `signOut`, `revokeDevice`, `suspend/block`, or `account.delete`, close affected sockets immediately (`4401` / `4403`).

#### S6.2 — Client `LiveSyncService` & Open-Reader Jump Chip (`Iqra`)

1. **`LiveSyncService` (`app/src/app/sync/live-sync.service.ts`):**
   - Observes `X-Iqra-Active-Peers` from `GatewayDrive`, `document.visibilityState`, `navigator.onLine`, and plan capability (`maxSocketsPerReader > 0`).
   - **Solo Mode (`activePeers === 0` or hidden or Free plan):** Zero WebSockets, zero ping timers, standard `sync-policy.ts` timings.
   - **Live Mode (`activePeers >= 1` + visible + online + Subscriber):**
     - Requests `POST /v1/sync/live-ticket` and opens `wss://…/v1/sync/live?ticket=…`.
     - Sends `{"type":"ping"}` every `45 s`; reconnects with exponential backoff + jitter if closed unexpectedly while visible and peers remain active.
     - Tightens local timers via `RemoteConfig`: `sync.live.annotationDebounceSec` (`2 s`) and `sync.live.positionSettleSec` (`5 s` quiet after page turn).
     - On `sync.changed`: triggers a targeted pull of only `msg.shards` (skipping `/v1/sync/state` listing when shard names are supplied, or running one coalesced `SyncEngine` pull pass) and merges into `IndexedDB`.
     - On `visibilitychange: hidden`: awaits/fires `SyncEngine.flushPending()` and closes WebSocket (`1000 "background"`).
     - On `peers.changed` (`activePeers === 0`): arms a `120 s` solo-grace timer; if still `0`, closes WebSocket (`1000 "solo_mode"`) and returns to Solo Mode.
     - **Silent fallback:** After 2 consecutive WebSocket failures while `activePeers >= 1`, enters `fallback-poll` (`GET /v1/sync/state` every `sync.live.fallbackPollSec = 20 s` while visible) with zero user error toast.
2. **Calm Open-Reader UX (`reader/` & `epub/`):**
   - Live incoming `annotations` (highlights, notes, summaries, bookmarks) render reactively in the open PDF/EPUB reader and Notes Hub.
   - Live incoming `positions` for a **currently open** book never scroll or jump the reader automatically. When a newer remote position (`updatedAt` > local open position and different PDF `page` or EPUB spine/offset) arrives while reading, show a compact, dismissible banner/chip in the reader chrome:
     - English: `"Reached page {page} on another device"` + `[Jump]` / `[Dismiss]` (for EPUB: section/percentage label matching existing reader copy).
     - Arabic: `"وصلت إلى صفحة {page} على جهاز آخر"` + `[انتقال]` / `[تجاهل]`.
     - Accessible (`role="status"`, keyboard reachable, RTL-mirrored, never blocks page-turn touch zones).

#### S6 Exit Verification

- **`iqra-backend` workerd tests (`gateway/test/sync-live.test.ts`):**
  - Solo device receives `X-Iqra-Active-Peers: 0`; second device flips both to `1`.
  - Ticket is single-use, expires after 60 s, rejects Free accounts (`403 plan_upgrade_required`), and never exposes JWTs in URLs.
  - Device A `POST /v1/sync/batch` broadcasts `sync.changed` to Device B's WebSocket and omits Device A.
  - Session revocation (`signOut` / device eviction / admin suspend) closes the target WebSocket with `4401` / `4403`.
  - Simulated hibernate/attachment rehydration preserves broadcast delivery and zero SQLite row writes occur during WS connect/ping/broadcast.
- **`Iqra` unit & Playwright tests:**
  - `live-sync.service.spec.ts`: Solo → Live upgrade, tightened debounce, targeted pull, `visibilitychange: hidden` flush + disconnect, `peers.changed: 0` return to Solo, and 2-failure silent fallback to `20 s` adaptive poll.
  - Reader spec (`reader.spec.ts` / unit spec): remote position arrival shows RTL/LTR jump chip without jumping viewport; tapping *Jump* navigates cleanly and pushes jump history so Back returns to the prior local page!

---

## Rollout, Rollback & Documentation Hygiene

1. **Cross-repo deployment order:**
   - `S1` and `S2` (App only) → deployable independently at any time.
   - `S3.1` (Gateway `positions.json` allowlist) **must deploy before** `S3.2` (App routing `positions` to `positions.json`).
   - `S4.1` (App removes `ReadingPilot`) **must deploy before** `S4.2` (Gateway removes `/v1/sync/changes` & `/v1/sync/bootstrap`).
   - `S5.1` & `S6.1` (Gateway limits & `/v1/sync/live`) **must deploy before** `S5.2` & `S6.2` (App `LiveSyncService`).
2. **Instant Emergency Rollback (Zero Data Risk):**
   - Toggling `sync.live.switch = false` in Admin V3 immediately disables WebSocket tickets and closes live sockets (`4403`); all subscriber clients fall back seamlessly to standard HTTP shard sync with zero data loss.
   - Toggling `sync.enabled = false` holds all remote sync (`held` state) while offline-first `IndexedDB` reading and editing continue uninterrupted.
3. **Knowledge Base & Index Updates (Mandatory in every PR):**
   - Flip status badges from *Approved* to *Live on `develop`* (and *Live* upon promotion) in the matching `docs/features/` pages.
   - Update [docs/features.md](../../features.md) (remove row 31 `ReadingPilot` in `S4`; add `LiveSyncService` and remote-position chip entry points in `S6`).
   - Update [docs/work-in-progress/unified-sync-architecture/README.md](../../work-in-progress/unified-sync-architecture/README.md) with commit SHAs, test outputs, and next action.

---

## Owner Dev Acceptance Walkthrough (Post-`S6`)

1. **Solo battery & quota discipline:** Open a new synthetic PDF on one device, read forward across 15 pages over 5 minutes, and add 3 highlights. Inspect the Dev Debug Panel (`?debug=1`): confirm zero mid-reading `library.json` uploads, zero WebSockets opened (`Active-Peers: 0`), and one batched push (`positions.json` + `book-<id>.json` + `sessions-YYYY-MM.json`) when closing the reader.
2. **Fast sequential handoff:** Close the reader on Phone, unlock Laptop 5 seconds later and focus the Iqra tab. Confirm `GET /v1/sync/state` runs immediately (`focusStaleSec = 15 s`), pulls `positions.json`, and opens the book directly at the Phone's final page.
3. **Live dual-device study (`< 3 s`):** With a test Subscriber account open on both Phone (inside a book) and Laptop (Notes Hub), highlight a passage on Phone. Confirm the highlight appears on Laptop within `2–3 s` with no manual refresh.
4. **Calm open-reader jump chip:** Open the same book on both devices. Advance 10 pages on Phone and pause 5 seconds. Confirm Laptop does **not** jump pages automatically, shows the Arabic/English *"Reached page X on another device"* chip, and jumps cleanly when tapped.
5. **Free tier safety & gating:** With a test Free account, close a book after adding a note and confirm automatic background sync saves it to Drive. Confirm `LiveSyncService` stays in Solo Mode (`0` WebSockets) even with 2+ tabs/devices open, and signing in past the `session.maxDevices` (`5`) safety ceiling cleanly evicts the oldest session while keeping all local books and notes safe.
