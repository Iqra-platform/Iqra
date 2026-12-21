# Unified Sync Architecture & Tier Continuity — Task Tracker

- **Status:** Architecture & phased plan approved by owner (20 December 2026) · S0–S2 merged into `develop` · S2 in review (native rollout pending) · S3 in progress
- **Approved ADR:** [Unified Sync, Live Continuity & Tier Strategy](../../system/decisions/adr-unified-sync-and-monetization.md) (`DR-01`–`DR-07`)
- **Coding Agent Prompt:** [docs/design/sync-v2/GOAL.md](../../design/sync-v2/GOAL.md)
- **Engineering Specification:** [docs/design/sync-v2/IMPLEMENTATION.md](../../design/sync-v2/IMPLEMENTATION.md)
- **Live Sync Feature Spec:** [docs/features/drive-gateway/live-sync.md](../../features/drive-gateway/live-sync.md)
- **Repositories:** `Iqra-platform/Iqra` (`app/`) and `Iqra-platform/iqra-backend` (`gateway/`, `packages/contracts/`, `control-plane/`)
- **Current Assignee / Branch:** Codex · [#187](https://github.com/Iqra-platform/Iqra/issues/187) · backend `codex/sync-v2-s3-backend` (`G:/Projects/iqra-backend-sync-v2-s3`), app `codex/sync-v2-s3-client` (`G:/Projects/Iqra-sync-v2-s3-client`).
- **Next Concrete Action:** Start S3.1 (backend expand, [#187](https://github.com/Iqra-platform/Iqra/issues/187)) from latest `iqra-backend/develop` in a fresh worktree. Check backend deployment authentication before S3.2 migration. S2 public CORS rollout awaits owner-approved production promotion; [backend hint follow-up #72](https://github.com/Iqra-platform/iqra-backend/issues/72) requires owner approval of the matching client-config version source.

---

## Phase Summary Tracker

| Phase | Title | Depends on | Repo(s) | Effort (1–10) | Status | Issue / PR | Tested SHA |
| --- | --- | --- | --- | :---: | --- | --- | --- |
| **S0** | Baseline check, issue setup & repro benchmark | — | `Iqra`, `iqra-backend` | `2` | `In review (merged)` | [#184](https://github.com/Iqra-platform/Iqra/issues/184) / [PR #191](https://github.com/Iqra-platform/Iqra/pull/191) | `e65684cebe7db33e0a0bf4a24d7b7d344a38ba99` |
| **S1** | Client sync efficiency & focus latency fixes (`P1`–`P4`) | `S0` | `Iqra` | `4` | `In review (merged)` | [#185](https://github.com/Iqra-platform/Iqra/issues/185) / [PR #192](https://github.com/Iqra-platform/Iqra/pull/192) | `ab264dde5c76af2bcbed307946b1dd908c3c255a` |
| **S2** | Android Remote Config delivery (`G6`) | `S0` | `Iqra` | `2` | `In review (merged; native rollout pending)` | [#186](https://github.com/Iqra-platform/Iqra/issues/186) / [PR #193](https://github.com/Iqra-platform/Iqra/pull/193) | `f30dff5c79532fe4226dff148921e4e03bbfba30` |
| **S3** | Decouple `positions.json` / `epub-positions.json` shard (`DR-03`) | `S1` | `iqra-backend` → `Iqra` | `4` | `Client review; backend rollout blocked` | [#187](https://github.com/Iqra-platform/Iqra/issues/187) / [backend PR #73](https://github.com/Iqra-platform/iqra-backend/pull/73) / [client PR #196](https://github.com/Iqra-platform/Iqra/pull/196) | `d39a562` (backend), `2d81b5a` (client local) | |
| **S4** | Retire isolated `ReadingPilot` journal (`DR-02`) | `S1`, `S3` | `Iqra` → `iqra-backend` | `4` | `Backlog` | [#188](https://github.com/Iqra-platform/Iqra/issues/188) | — |
| **S5** | Free vs. Subscriber continuity limits & UX (`DR-06`, `DR-07`) | `S4` | `iqra-backend` → `Iqra` | `4` | `Backlog` | [#189](https://github.com/Iqra-platform/Iqra/issues/189) | — |
| **S6** | Presence-Activated Hibernatable WebSockets (`/v1/sync/live`, `DR-04`) | `S5`, `S2` | `iqra-backend` → `Iqra` | `7` | `Backlog` | [#190](https://github.com/Iqra-platform/Iqra/issues/190) | — |

---

## Detailed Task Checklist

### Phase S0 — Baseline Check, Issue Setup & Repro Benchmark
- [x] **S0.1** Fetch latest `origin/develop` in `Iqra` and `iqra-backend`; run baseline unit/typecheck suites and record current HEAD SHAs below.
- [x] **S0.2** Create/update GitHub Project backlog items for `S1`–`S6` with issue type, labels, effort (`1–10`), dependencies, assignee, and branch name per `AGENTS.md`.
- [x] **S0.3** Add realistic 30-minute forward-reading benchmark test (`PositionService` → `Repo` → `SyncEngine` → `GatewayDrive`) capturing pre-fix `library.json` write count and pre-`PUT` `readText` count.

### Phase S1 — Client Sync Efficiency & Sequential Handoff Fixes (`Iqra`)
- [x] **S1.1 (`P1` fix)** Classify active-reading progress mutations on `Book` (`lastPageReached` / automatic `startedAt` in `position.service.ts` / `sync-policy.ts`) as `readingState` instead of `library`, preserving `10 s / 2 s` timing for real library edits.
- [x] **S1.2 (`P2` fix)** Implement optimistic CAS shard pushes on `GatewayDrive` / `SyncEngine.pushShard()` (skip pre-`PUT` `GET` when `rev` is known; pull + `mergeIntoLocal()` + retry on `409 Conflict`).
- [x] **S1.3 (`P3` fix)** Send `If-None-Match: "<revision>"` on `GET /v1/sync/state` (caching `304 Not Modified`) and batch multi-shard pushes via `POST /v1/sync/batch` (max `10` shards / `7.5 MB` per batch, handling per-shard `200`/`409`/error outcomes).
- [x] **S1.4 (`P4` fix)** Add `sync.focusStaleSec` (`def: 15`, `min: 5`, `max: 300`) to `RemoteConfig` and use it in `SyncScheduler` when Gateway sync is active.
- [x] **S1.5 (Verify)** Prove `<= 5` non-library shard writes plus at most two library writes (one 15-minute checkpoint and one reader-exit flush), `0` library pushes triggered by the 10 s reading-progress debounce, and `0` unconflicted pre-`PUT` `GET`s in the 30-minute `PositionService` session spec; merge PR to `develop` after CI passes.

### Phase S2 — Android Remote Config Delivery — Decision `G6` (`Iqra`)
- [x] **S2.1** Wire `IQRA_CONFIG_ORIGIN` / `androidConfigUrl()` for native Android builds to the public web origin.
- [x] **S2.2** Add CORS (`Access-Control-Allow-Origin: https://localhost`) to `/config/*` in `app/public/_headers` alongside `Cache-Control: no-cache`.
- [x] **S2.3** Trigger debounced `RemoteConfig.refresh()` whenever `GatewayDrive` observes a changed `Iqra-Config-Version` response header.
- [x] **S2.4 (Verify)** Native URL, header trigger, clamping and offline tests passed locally and in CI; S2 client code merged through #193. Public CORS rollout, backend hint availability and owner device acceptance remain pending.

### Phase S3 — Decouple `positions.json` / `epub-positions.json` Shard (`expand → migrate`)
- [ ] **S3.1 (Backend expand first — `iqra-backend`)** Allow `positions.json` and `epub-positions.json` in `gateway/src/core/shards.ts` (`isValidShardName`) and OpenAPI contract; pass workerd tests; merge and deploy to Dev Gateway **before** `S3.2`.
- [ ] **S3.2 (Client migrate — `Iqra`)** Route `positions` to `positions.json` / `epub-positions.json` in `shards.ts` and `SHARD_NAME` in `sync-engine.ts`.
- [ ] **S3.3 (Legacy fallback & clean migration)** Verify `mergeIntoLocal()` reads legacy `positions` from existing `book-<id>.json` files without re-writing `positions` back into `book-<id>.json`, and verify `data/backup.ts` export/import compatibility.
- [ ] **S3.4 (Verify)** Pass two-device upgrade simulation spec and `backup.spec.ts`; update `docs/system/data-model.md` and `docs/features/drive-gateway/reader-ledger.md`.

### Phase S4 — Retire Isolated `ReadingPilot` Journal (`contract` order)
- [ ] **S4.1 (Client contract first — `Iqra`)** Remove `ReadingPilotService`, `reading-pilot-model.ts`, `gatewayOwnsReadingRecord` exclusions in `SyncEngine`, `sync.readingPilot.*` specs, and Dev pilot book selector UI while preserving safe Dexie DB opening on existing profiles.
- [ ] **S4.2 (Backend contract — `iqra-backend`)** Gracefully ignore legacy `readingSync.*` keys in stored control snapshots first, then remove `/v1/sync/changes`, `/v1/sync/bootstrap`, `manual-checkpoint.ts`, `SqliteReadingJournal`, `CheckpointAlarm`, `EncryptedCheckpointFile`, and `reading-content.ts`.
- [ ] **S4.3 (Docs & index)** Remove `ReadingPilot` entry from `docs/features.md`, mark `docs/work-in-progress/dev-reading-sync-client/README.md` retired, and verify full `Iqra` + `iqra-backend` CI.

### Phase S5 — Free vs. Subscriber Continuity Limits & UX
- [ ] **S5.1 (`iqra-backend`)** Update `@iqra/contracts/limits.ts`, Gateway enforcement, and Admin V3 catalog defaults (`session.maxDevices`: keep `5` Free / `10` Subscriber as anti-sharing safety ceiling only; `books.down.bytesPerDay`: `300 MB` / `1.5 GB`; `books.down.bytesPer7Days`: `1 GB` / `6 GB`; `books.restore.bytesPer30Days`: `2 GB` / `5 GB`; `sync.live.switch`: `true`; `sync.live.maxSocketsPerReader`: `0` Free / `10` Subscriber; `sync.live.peerTtlSec`: `600`).
- [ ] **S5.2 (`Iqra`)** Preserve full automatic safe background sync on Free without low device-count friction; consume effective plan limits from `/v1/me`; add bilingual (Arabic RTL / English LTR) session-ceiling & reconnect guidance in Settings › Account when a session is evicted (`device_limit`).
- [ ] **S5.3 (Verify)** Pass contract lint, Spring control-plane catalog tests, Gateway workerd limit tests, and `account.section.spec.ts`.

### Phase S6 — Presence-Activated Hibernatable WebSockets (`/v1/sync/live`)
- [ ] **S6.1 (`iqra-backend` presence & ticket)** Track active distinct `installId`s in `ReaderLedger`, emit CORS-exposed `X-Iqra-Active-Peers` on `/v1/sync/*`, and implement `POST /v1/sync/live-ticket` (60 s single-use opaque `<rk>.<random>` ticket in memory; `403 plan_upgrade_required` on Free; zero SQLite writes).
- [ ] **S6.2 (`iqra-backend` Hibernatable WS)** Implement `GET /v1/sync/live?ticket=…` using `ctx.acceptWebSocket()`, `ws.serializeAttachment()`, `ctx.setWebSocketAutoResponse` (`ping` → `pong` with zero DO wakeups), `commitShardWrite` invalidation broadcast (`sync.changed`), `peers.changed` lifecycle, and `4401`/`4403` revocation close codes.
- [ ] **S6.3 (`Iqra` `LiveSyncService`)** Implement Solo Mode (`0` sockets when `activePeers === 0` or hidden or Free), Live Mode WS upgrade + tightened `2 s` annotation / `5 s` position timers + targeted shard pulls + background flush-and-close + `120 s` solo-grace close + silent `20 s` adaptive-poll fallback after 2 WS failures.
- [ ] **S6.4 (`Iqra` Calm Open-Reader UX)** Render live incoming annotations in place and display non-jumping bilingual (Arabic RTL / English LTR) accessible *"Reached page X on another device — Jump"* chip when a newer remote position arrives for an open PDF/EPUB book (pushing jump history on tap).
- [ ] **S6.5 (End-to-End Verification & Handoff)** Pass `gateway/test/sync-live.test.ts` (including hibernation rehydration and zero SQLite row writes), `live-sync.service.spec.ts`, reader jump-chip specs, and Playwright scenario; update `docs/features/drive-gateway/live-sync.md` and `docs/features.md`; prepare integrated `develop` walkthrough report for owner acceptance.

---

## Execution Log & Checkpoints

*(Coding agents: append one dated checkpoint entry per completed phase with branch name, PR number, tested commit SHA, verification commands run, and any remaining checks.)*

- **2026-12-20 — Architecture & Plan Approved:** Owner approved `DR-01` through `DR-07`. ADR, updated KB specifications, `GOAL.md`, `IMPLEMENTATION.md`, and this task tracker prepared in the local `synchronization_architecture_review` worktree.

- **2026-12-20 — S0 started (Codex):** Copied the approved design and all related KB amendments to a fresh `codex/sync-v2-s0` worktree from `origin/develop`. The design-review checkout contained uncommitted files; it was preserved. Baselines: app `02b48c72c55c80623a78aa1367e0a920cfbb88e6`; backend `ff27e40d58567666df99b466d75d8d8299d38c36`. [App verification](https://github.com/Iqra-platform/Iqra/actions/runs/50429104928) and [backend verification](https://github.com/Iqra-platform/iqra-backend/actions/runs/50428725332) succeeded. [Backend Dev deployment](https://github.com/Iqra-platform/iqra-backend/actions/runs/50428725373) failed Cloudflare `/settings` authentication (code 9106); confirm normal Dev deployment before S3 client migration. Any Cloudflare settings change requires owner approval. Existing app design PRs #115 and #125 and backend synthetic workload PRs #43 and #45 are open; #125 concerns the superseded pilot, and #43/#45 cover separate recovery infrastructure. No duplicate open Sync v2 phase issue existed. All seven issues are linked to the Planning Dashboard with type, existing label and estimate; S0 is In progress, remaining phases Backlog. Upcoming agents must record their assigned branch and name before moving their issue.
- **2026-12-20 — S1 acceptance clarification (owner):** Preserve the 15-minute reading-state safety checkpoint, including a library write when reading progress is dirty. A 30-minute reading benchmark may have this checkpoint and a final library flush, so the S1 target is at most five non-library shard writes plus two library writes (at most seven total), zero 10-second reading-progress library writes and zero unconflicted pre-write shard GETs. Keep local data and annotations intact.

### Dependencies to verify before later phases

- S1: `SessionService` sets automatic `startedAt` and reading status; classify this update as reading state along with `PositionService` updates. Preserve deliberate status edits. The 15-minute checkpoint is intentional.
- S3: ensure migrating a legacy position marks the new positions shard dirty before any old book shard rewrite drops it. Test fresh-device and existing-device upgrades and mixed-version clients.
- S4: pilot-only local records and encrypted/pending journal entries require a zero-loss migration to standard Drive shards before deleting the routes. Confirm migration and upload success before contract; client removal alone does not mark old pilot records dirty.
### S0 benchmark results (2026-12-20)

Fixture: `app/src/app/sync/sync-engine.spec.ts`, `reproduces the Sync v2 baseline using real page turns through the Gateway`. Uses real `PositionService.schedule/flush`, `Repo`, `SyncEngine`, `GatewayDrive`, `SyncScheduler.start/afterReader`, and an in-memory CAS HTTP fixture. Import is synced before counting; the newly imported 100-page book starts at progress 0. Bundled config and automatic pass budget remain active. There is no competing writer. Sixty forward page turns occur at 30-second intervals, highlights occur in three bursts, and the exit records and flushes one reading session.

| Metric | S0 measured in CI | S1 target |
| --- | ---: | ---: |
| Mid-session `library.json` writes | 27 | At most 1 (15-minute safety checkpoint) |
| Total shard writes, including exit | 31 | At most 7 (5 non-library, 2 library) |
| Pre-write shard GETs in an unconflicted session | 29 | 0 |

S0 asserts that P1/P2 are reproduced and that the final local position, 60-page progress, and all 15 highlights are preserved on the synthetic Gateway. S1 should update this fixture to support conditional state reads and batch writes, count individual successful shard writes inside batches, and replace the baseline assertions with the owner-adjusted targets above. Keep the same workload and bundled config so results are comparable. The earlier direct-`Repo.put('positions')` fixture is retained as an independent regression.

- **Verified app commit:** `bbb17a550ad8ef24da989b206b2a21b503c3862e`, [PR #191](https://github.com/Iqra-platform/Iqra/pull/191), [CI](https://github.com/Iqra-platform/Iqra/actions/runs/50680252736). Unit suite: 169 files, 1,828 tests passed. Production build, admin verification, and Cloudflare preview build passed. Browser shards pending at time of recording.
- **Local app checks:** `npm ci` from `app/`; `npx --no-install tsc --noEmit -p tsconfig.app.json` passed; `node node_modules/@angular/cli/bin/ng.js test --watch=false --include=src/app/sync/sync-engine.spec.ts --filter='reproduces the Sync v2 baseline'` passed (1 test, 43 skipped by filter).
- **Local backend checks:** Detached baseline worktree `G:/Projects/iqra-backend-sync-v2-baseline` at `ff27e40d58567666df99b466d75d8d8299d38c36`: `npm ci`, `npm run typecheck`, `npm test` passed (layer check and 24 Gateway test files, 130 tests). Backend CI at this SHA also verified the control plane. No backend source changes.
- **Remaining:** Check the final PR CI and merge to `develop`. No deployment settings were changed. Backend Dev deployment authentication remains an external dependency before S3 migration. Runtime behavior is unchanged by S0; S1 is the next implementation slice.
- **2026-12-20 — S0 integrated, S1 started:** S0 PR #191 merged at `082810326f0c83f08fb1cb719cf739dd7ae2d9e7`, tested commit `e65684cebe7db33e0a0bf4a24d7b7d344a38ba99` had all CI and Dev web checks pass. Owner instructed proceeding. S1 #185 is assigned to Codex on `codex/sync-v2-s1` from this develop head. No further open requirement questions. S1 will preserve explicit CAS based on merged revision, dirty shards through failures, and safe background sync in direct and Gateway modes.

- **2026-12-20 — S1 implementation checkpoint:** S1.1 explicit Repo update hint used by PositionService and SessionService; S1.2 explicit revision-bound CAS reads/writes with one conflict merge/retry and durable dirty version; S1.3 cached state 304, bounded UTF-8 batch requests, individual results and request-level failures; S1.4 Gateway 15 s focus threshold, direct Drive 300 s. Seven focused suites passed (130 tests), including tightened benchmark, configuration clamping, second-conflict retry and legacy shard preservation. App typecheck passed. Full unit suite and build passed; browser verification pending. Branch `codex/sync-v2-s1`. Note backend can return a top-level 429 after earlier batch writes; unknown results remain dirty until state reconciliation. Legacy bookkeeping pulls once, and legacy/pilot records retain the existing merge-read path.

### S1 benchmark results (2026-12-20)

Same synthetic workload and configuration as S0, including real PositionService, Gateway CAS, conditional state checks, scheduler polling, three highlight bursts, and reader exit. Batch outcomes count each successful shard individually.

| Metric | S0 | S1 (CI) |
| --- | ---: | ---: |
| Mid-session `library.json` writes | 27 | 1 (15-minute checkpoint) |
| Total shard writes | 31 | 7 |
| Unconflicted pre-write shard GETs | 29 | 0 |

The test also asserts no library upload before the first checkpoint, two library writes including reader exit, conditional `304`, a batch request, final page 60 and all 15 highlights locally and on the synthetic Gateway.

- **App tested commit:** `da0d3c09c5aeb739168bed7a0ed82a8118218b84`, [PR #192](https://github.com/Iqra-platform/Iqra/pull/192), [CI](https://github.com/Iqra-platform/Iqra/actions/runs/50683202304). Unit suite 169 files, 1,842 tests passed; production build and Cloudflare task preview build passed. Browser and admin checks pending at recording.
- **Local checks:** `npm ci`, `npx --no-install tsc --noEmit -p tsconfig.app.json`; focused Angular test run for sync engine, Gateway adapter, scheduler, position/session services, repository and remote config passed (130 tests). Includes one-retry then second-conflict backoff, failed-pull write protection, partial batch acknowledgements, legacy book-shard record preservation, cached revision reset and UTF-8 chunk bounds.
- **Owner acceptance on Dev:** Read a synthetic PDF/EPUB, add highlights, confirm local progress changes immediately, close reader, and check final position/note from another device. Background and resume after at least 15 seconds; check remote changes without manual sync. Edit a title or delete a synthetic book and verify regular library sync timing, then reconnect after editing offline and verify both devices keep their records. Direct Drive still reads remote content before writing. Backend Dev deployment authentication issue remains pending for S3; no cloud settings changed.
- **Remaining:** Full final PR checks, merge, normal Dev deployment verification and owner acceptance. S2 is independent, and S3.1 requires S1 integrated plus backend Dev deployment resolution before S3.2.
- **2026-12-20 — S1 integrated, S2 started:** [PR #192](https://github.com/Iqra-platform/Iqra/pull/192) merged into develop as `22b806d68cd23d1da93de84c5dad921a33e7e624`. Final candidate `ab264dde5c76af2bcbed307946b1dd908c3c255a` passed [CI](https://github.com/Iqra-platform/Iqra/actions/runs/50683451915) (1,842 tests, production/admin/browser/preview checks) with benchmark 1/7/0 and identical merge tree; normal Dev deployment check passed. Owner explicitly requested S2 and tracker updates. S2 #186 assigned to Codex on `codex/sync-v2-s2` from this develop head. Worktree `G:/Projects/Iqra-sync-v2-s2`.
- **S2 preflight:** Production public `https://iqra.ibrahim0diab.workers.dev/config/v1.json` responds 200 JSON version `2026-12-09.1`, `Cache-Control: no-cache` and ETag, but lacks `Access-Control-Allow-Origin` for `https://localhost` (read-only GET with Origin header). `IQRA_ANDROID_ORIGIN` is reserved for optional R2 APK/update distribution; use independent `IQRA_CONFIG_ORIGIN` with documented public app origin as fallback. Capacitor 8.6.2 declarations and current config confirm default Android origin `https://localhost`. Both Android workflows will pass optional config origin, with no GitHub environment settings change needed. Existing backend `ff27e40` emits `Iqra-Config-Version` only on reading pilot routes (`gateway/src/http/auth.ts`), and shard responses do not expose it. S2 app scope handles provided version hints; future backend work must emit/expose a version matching the public client document on shard responses. Production CORS becomes available only after owner-approved promotion (Dev previews are protected). No production or cloud settings changes authorized by this task.
### S2 implementation checkpoint (2026-12-20)

- S2.1 completed: independent `IQRA_CONFIG_ORIGIN` with public production default, HTTPS origin validation, both Android workflows forward optional environment variable; existing APK distribution origin remains separate.
- S2.2 completed: exact `https://localhost` CORS origin and `GET, HEAD, OPTIONS` alongside no-cache; verified in both compiled native build outputs. Production still lacks this header until authorized promotion.
- S2.3 completed: common Gateway response observer handles both header spellings, even `304` or rate-limit response; `RemoteConfig` coalesces overlapping fetches, throttles hints to one per 30 seconds using monotonic time, schedules a trailing check if needed and cancels matching/obsolete hints. Native fetch omits credentials and rejects redirects. Last-known-good and validated/clamped values persist offline. [Backend issue #72](https://github.com/Iqra-platform/iqra-backend/issues/72) records the additional server header work with estimate 2/10, proposed source decision, and project Backlog status.
- S2.4 local verification: `npm ci`, `npx --no-install tsc --noEmit -p tsconfig.app.json`, four focused Angular suites (86 tests, including the offline-hint retry regression), native builds with default and synthetic config override passed. The compiled bundles contain the correct origins and emitted `_headers`; insecure `http://config.example.test` was rejected by the build wrapper. Native build reports existing initial-bundle and notes CSS budget warnings. Signed APK and protected-device testing pending; public CORS deployment and live shard version hint depend on the owner-approved release and backend follow-up respectively.
- **S2 local tested commit:** `7133a416e05e78c3e22ca7f9a875bc0b0bca1afd` ([PR #193](https://github.com/Iqra-platform/Iqra/pull/193)). All app typecheck and 86 focused tests passed and both native web bundle builds passed. Full PR CI will be recorded against the final tested candidate in the issue/PR integration record. Dev APK/device verification depends on a public response permitting the native origin; the current production deployment has not been changed.

### Integrated S2 checkpoint (2026-12-20)

- **Final tested SHA:** `f30dff5c79532fe4226dff148921e4e03bbfba30`; [PR #193](https://github.com/Iqra-platform/Iqra/pull/193) merged into `develop` as `eb5cbe7d3584917dff3d1b31ef9d96c51e4e5cb0`, verified identical source tree `f6205f3b7fdff51c6c47f23f65763dcd2ae08cc4`.
- **Verification:** [Final app CI](https://github.com/Iqra-platform/Iqra/actions/runs/50685732713) passed 169 files / 1,848 unit tests, production build, admin and both Playwright browser shards, plus task preview. S1 benchmark remains 1 library checkpoint / 7 writes / 0 redundant reads. Local typecheck, 86 focused tests, default and override native web bundle builds passed. Invalid insecure config override rejected as expected.
- **Project status:** S0 #184, S1 #185 and S2 #186 are In review. S2 signed Dev APK/device acceptance remains pending public CORS deployment. `iqra-backend` [#72](https://github.com/Iqra-platform/iqra-backend/issues/72) is Backlog, effort 2/10, Task, enhancement; backend version source is a proposed decision for the owner. No backend source, Cloudflare settings, main, or public-production config changed.
- **Dev verification:** Integrated Dev web Cloudflare build succeeded for `eb5cbe7d3584917dff3d1b31ef9d96c51e4e5cb0`, recorded in [#186](https://github.com/Iqra-platform/Iqra/issues/186). The normal Dev base version is 2.0.0. The signed Android Dev APK workflow is manual and was not dispatched. Verify native config once the public CORS header is deployed through owner-approved promotion, then confirm live response-triggered refresh once backend #72 is implemented. S3.1 can proceed as an independent backend slice, then S3.2 only after verified backend deployment.
- **2026-12-21 — DR-06 / S5 device-limit refinement (owner):** Keep `session.maxDevices` at `5` on Free (`10` on Subscriber, with `sync.live.maxSocketsPerReader` `0` Free / `10` Subscriber) as an anti-account-sharing safety cap rather than a 2-device consumer paywall, avoiding false browser/reinstall evictions. Resource protection relies on remote-configurable daily/weekly byte and Drive unit budgets (`books.down.*`, `books.up.*`, `drive.unitsPerDay`); paid differentiation relies on live WebSocket continuity (`< 3 s`), higher transfer caps, and PKM mastery features.
- **2026-12-21 — S3 started:** Owner requested completion of all remaining phases. App baseline is `5d1d498083aca2bd7eeb6d67d32308b8a9e459bc` including owner revised Free 5-device safety cap (#195, supersedes earlier S5 limits). Backend baseline `ff27e40d58567666df99b466d75d8d8299d38c36`. S3.1 allowlist, contract and adoption/HTTP tests in progress. Keep existing hardened book ID pattern, add only PDF/EPUB positions names. S3.2 client may be prepared while backend CI runs; merge only after verified Dev Gateway rollout.

- **S3.1 backend integrated:** [PR #73](https://github.com/Iqra-platform/iqra-backend/pull/73), tested `d39a56227728d234f1bc56f39feff890dd18b5d2` merged `42b073397b81c65d774b91cde8228c7184445d8e`. Both CI jobs passed; identical merge tree; local contract generation/lint, Gateway typecheck and seven focused workerd tests passed. [Dev deployment](https://github.com/Iqra-platform/iqra-backend/actions/runs/50708356372) failed Cloudflare authentication code 9106 on `/settings`. Post-merge Verify backend passed. S3.2 client routing, legacy acknowledgement protection and backup test pass 85 focused tests (including the upgraded existing profile). Client [PR #196](https://github.com/Iqra-platform/Iqra/pull/196), tested local commit `2d81b5a`; CI running, merge blocked by backend Dev deployment. Requested owner approval to investigate and repair deployment credential/settings.

### S4 preparation — migration gate

The S4 client must publish existing pilot-only content before stopping the journal callers. `ReadingPilotService.sync` currently captures local edits into `readingPilot.pending`, applies remote pages into IndexedDB with `Repo.applyRemote` (no shard dirty events), and stores its cursor; simply deleting the service would leave those records outside the normal shards. Proposed migration sequence for owner review before the contract change:

1. Stop enabling new pilot books. For the selected matching account, retrieve the full remaining journal snapshot/changes via the existing authenticated routes and merge into IndexedDB using the current revision/tombstone semantics. Preserve all pending/rejected local edits as local records. Verify pagination, expired cursor recovery and account fencing using synthetic fixtures.
2. Make the standard position and book shards dirty durably before disabling the pilot selection/exclusion. Flush them through the ordinary Gateway CAS engine. A failure retains local data and retryable migration state. Confirm another device can read the migrated positions, notes and tombstones from standard Drive JSON. Keep the Dexie pilot store readable while old profiles open.
3. Require owner verification of the Dev pilot migration and confirmation that the old caller has been retired before S4.2 removes the server routes and checkpoint jobs. No cloud secrets or dormant journal tables are deleted without the explicit owner authorization required by AGENTS.md. Treat old client binaries and unsynced devices as a rollout dependency.

S4 remains Backlog until S3 is integrated; this preparation does not change server or reader data.
### S3–S5 preparation checkpoint (2026-12-21)

- S3.2 local Playwright shard 1: 111 passed, one exit-sync assertion still searched old `book-*.json`. Updated the assertion to inspect `positions.json` and the structured position record. Focused rerun passed (1/1). The final CI reruns on this corrected candidate. Backend S3.1 Dev deploy remains unsuccessful with Cloudflare authentication error 9106. Owner authorization/renewed credential is outstanding. Keep S3.2 draft until Dev deploy is verified.
- S4.1 migration bridge draft [app PR #197](https://github.com/Iqra-platform/Iqra/pull/197), branch `codex/sync-v2-s4-client`, commit `722b3b0`. All 60 focused tests passed, including cursor expiry, account switch, migration failure and two-device CAS. [Handoff](https://github.com/Iqra-platform/Iqra/blob/codex/sync-v2-s4-client/docs/work-in-progress/188-sync-v2-s4/README.md). Rebase on S3 integrated candidate before review. Owner acceptance of migrated pilot devices is required for S4 route contraction.
- S5.1 draft [backend PR #74](https://github.com/Iqra-platform/iqra-backend/pull/74), branch `codex/sync-v2-s5-backend`, commit `ceeedd7`. Typecheck, 14 contract and 24 focused Gateway tests passed. Existing plan catalog treats switches as global; numeric max sockets supplies per-plan capability, with zero on older custom tiers until explicitly configured. [Handoff](https://github.com/Iqra-platform/iqra-backend/blob/codex/sync-v2-s5-backend/docs/work-in-progress/sync-v2-s5/README.md). Rebase after S4 and verify effective Dev values. S5.2 client preparation branch `codex/sync-v2-s5-client` from current develop.

### S4–S6 draft preparation checkpoint (2026-12-21)

- S3.2 final candidate `165e09e`, [PR #196](https://github.com/Iqra-platform/Iqra/pull/196), all CI passed ([run](https://github.com/Iqra-platform/Iqra/actions/runs/50711981960)). S3.1 deployed Gateway remains blocked by Cloudflare authentication failure 9106: [failed run](https://github.com/Iqra-platform/iqra-backend/actions/runs/50708356372). Repo secret `CLOUDFLARE_API_TOKEN` last updated 2026-12-18 (metadata only). The owner must authorize repair or renew the credential. Do not merge S3.2 until the backend Dev deployment is verified.
- S4.1 staged migration bridge [PR #197](https://github.com/Iqra-platform/Iqra/pull/197), `722b3b0`, passed all CI and 60 focused tests. [Handoff](https://github.com/Iqra-platform/Iqra/blob/codex/sync-v2-s4-client/docs/work-in-progress/188-sync-v2-s4/README.md). Rebase after S3. Owner accepts migrated devices before deleting old client callers, and client retirement deploys before S4.2 backend contract. Keep old data dormant.
- S5.1 [backend draft #74](https://github.com/Iqra-platform/iqra-backend/pull/74), `ceeedd7`, 14 contract and 24 focused Gateway tests passed, both CI jobs passed. S5.2 [app draft #198](https://github.com/Iqra-platform/Iqra/pull/198), `e213ad6`, typecheck and 72 focused tests passed, all CI passed. [Client handoff](https://github.com/Iqra-platform/Iqra/blob/codex/sync-v2-s5-client/docs/work-in-progress/189-sync-v2-s5-client/README.md). Both rebase after S4. Existing explicit Admin overrides need review before changing actual settings.
- S6.1 [backend draft #75](https://github.com/Iqra-platform/iqra-backend/pull/75), `d7ceb81`, all 137 Gateway and 14 contract tests passed. [Backend handoff](https://github.com/Iqra-platform/iqra-backend/blob/codex/sync-v2-s6-backend/docs/work-in-progress/sync-v2-s6/README.md). Actual hibernation remains a Dev acceptance check because forced local eviction retained active references. S6.2 client worktree `G:/Projects/Iqra-sync-v2-s6-client`, branch `codex/sync-v2-s6-client`, local [handoff](../190-sync-v2-s6-client/README.md). Rebase and integrate strictly after S5 and S6 backend deployment. Nothing beyond S2 is integrated in the app.

- S6.2 final local typecheck and 170 focused tests passed. Backend PR #75 CI passed. Draft client PR follows from this commit with the inter-phase deployment gates retained.

