# Presence-activated live sync

**Status:** Approved (20 December 2026, [Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md#decision-register-accepted-20-december-2026)); staged in S6 draft PRs ([backend #75](https://github.com/Iqra-platform/iqra-backend/pull/75) / [app #199](https://github.com/Iqra-platform/Iqra/pull/199)) · **Mega feature:** [Drive Gateway](README.md), [Sync](../sync/README.md) · **Last reviewed:** 23 December 2026

## Summary

Delivers `< 2–3 s` multi-device synchronization for subscribers when two or more of a reader's devices are active concurrently, while spending zero WebSocket, radio, or Durable Object compute resources during the `~95%` of sessions where only a single device is open. `ReaderLedger` tracks active device presence and upgrades concurrent devices to Cloudflare **Hibernatable WebSockets** that broadcast lightweight shard-invalidation hints—never raw reader content.

## Scope

- **In scope:** Active-peer presence tracking (`X-Iqra-Active-Peers`), short-lived single-use WebSocket upgrade tickets (`POST /v1/sync/live-ticket`), hibernatable WebSocket endpoint (`GET /v1/sync/live`), shard-commit invalidation broadcasts, auto-return to Solo Mode, calm non-jumping open-reader UX, and presence-gated adaptive-polling fallback.
- **Out of scope:** Storing or streaming shard JSON payloads over WebSockets (all data reads and writes continue through `/v1/sync/shards/*` and `/v1/sync/batch`), cross-account collaboration, and push notifications while the app is closed.

## Data model

No new SQLite tables are written on connect, ping, or broadcast (preserving zero row-write cost on the live path):

| Where | Field / Structure | Purpose and retention |
| --- | --- | --- |
| `ReaderLedger` memory + WS attachments | `recentPeers: Map<installId, { sid: string; lastSeenAt: number }>` + `ws.serializeAttachment({ sid, installId, connectedAt, frameMinute?, frames? })` | Distinct installs of this reader active within `sync.live.peerTtlSec` (`600 s`). Rehydrated after DO hibernation from `this.ctx.getWebSockets()` attachments so connected peers never vanish across isolate eviction; `frameMinute` / `frames` track inbound frame rate limiting. |
| `ReaderLedger` memory | `liveTickets: Map<ticketHash, { reference: SessionReference; expiresAt: number }>` | Single-use 60-second upgrade tickets (max `10` live entries per reader), stored only as SHA-256 hashes in ephemeral memory (cleared on hibernation; clients retry with a fresh ticket) to avoid Bearer JWTs in WebSocket URLs or logs. |
| Device memory (`LiveSyncService`) | `mode: 'solo' \| 'live' \| 'fallback-poll'`, `activePeers: number` | Ephemeral runtime coordination state; never persisted to `IndexedDB`. |

## Interfaces and APIs

### 1. Presence header on `/v1/sync/*`

Every authenticated response from `/v1/sync/state`, `/v1/sync/shards/*`, and `/v1/sync/batch`:

1. Updates `recentPeers` for the caller's `installId` (`now`) and prunes entries older than `sync.live.peerTtlSec`.
2. Sets `X-Iqra-Active-Peers: <N>`, where `N` is the count of **other** distinct active installs (`installId !== callerInstallId`), plus any currently open WebSockets belonging to other installs of this reader.
3. Exposes `Iqra-Request-Id`, `ETag`, `X-Iqra-Sync-Revision`, `X-Iqra-Active-Peers`, `Iqra-Config-Version`, and `Retry-After` in `Access-Control-Expose-Headers` on shard routes (emitting the matching client config version itself remains tracked in [backend #72](https://github.com/Iqra-platform/iqra-backend/issues/72)).

### 2. WebSocket ticket and upgrade

| Method and path | Request | Response / Behaviour |
| --- | --- | --- |
| `POST /v1/sync/live-ticket` | Authenticated with `Authorization: Bearer <access JWT>` and `Iqra-Install-Id` | `200 { ticket, expiresInSec: 60 }` if `sync.enabled`, `sync.live.switch`, account active/throttled, and plan limit `sync.live.maxSocketsPerReader > 0`; `403 plan_upgrade_required` on Free; `403 feature_disabled` if switch off. |
| `GET /v1/sync/live?ticket=<opaque>` | `Upgrade: websocket` | Worker validates `Origin` (allowing absent `Origin`, `https://localhost`, or `AUTH_WEB_ORIGINS`; else `403 csrf_failed`), requires a single valid ticket param (`401 session_revoked`), and routes to `ReaderLedger` by the `rk` prefix (`<rk>.<random>`). The ledger consumes the single-use ticket, re-checks authorization and limits, closes any prior socket for the same `installId` (`1000 reconnected`), checks `openSockets().length < sync.live.maxSocketsPerReader` (else `403 plan_upgrade_required`), calls `ctx.acceptWebSocket(server, [sid, installId])` with `serializeAttachment({ sid, installId, connectedAt })`, sends `hello`, broadcasts `peers.changed` to sibling sockets, and returns `101 Switching Protocols`. Inbound frames larger than 4096 bytes or over 20 frames/minute close with `1008 invalid_frames`. |

### 3. WebSocket frames (JSON UTF-8)

- **Keepalive (edge auto-response, zero DO wakeups):**  
  `ReaderLedger` configures `this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'))` in its constructor. Client sends `{"type":"ping"}` every `45 s` while open; Cloudflare's edge replies `{"type":"pong"}` without waking the hibernated Durable Object or billing a request.
- **Server → Client frames:**
  - `{"type":"hello","revision":65,"activePeers":1}` — sent immediately upon connect.
  - `{"type":"sync.changed","revision":66,"shards":["positions.json","book-9a.json"],"sourceInstallId":"dev-9c1e"}` — broadcast inside `commitShardWrite()` to all connected sockets of this reader whose session is still unrevoked and `installId !== sourceInstallId`.
  - `{"type":"peers.changed","activePeers":0}` — sent when another device connects or disconnects. When `activePeers` drops to `0` and no other install has been seen within `sync.live.soloGraceSec` (`120 s`), the client (or DO) closes the socket cleanly with code `1000` (`"solo_mode"`).
  - Close code `4401` (`"session_revoked"`) or `4403` (`"feature_disabled"`) if a session is revoked, account is suspended/blocked, or plan downgrades.

## Flows

```mermaid
sequenceDiagram
    participant Phone as Phone (Subscriber)
    participant GW as Gateway Worker
    participant RL as ReaderLedger DO
    participant Laptop as Laptop (Subscriber)

    Phone->>GW: GET /v1/sync/state (If-None-Match: "64")
    GW->>RL: getSyncState(install=phone)
    RL-->>Phone: 304 (X-Iqra-Active-Peers: 0) -> Phone stays in Solo Mode

    Laptop->>GW: Open app -> GET /v1/sync/state (If-None-Match: "64")
    GW->>RL: getSyncState(install=laptop)
    RL-->>Laptop: 304 (X-Iqra-Active-Peers: 1)
    Laptop->>GW: POST /v1/sync/live-ticket
    GW->>RL: issueLiveTicket(sid_laptop, install=laptop)
    RL-->>Laptop: 200 {ticket}
    Laptop->>RL: GET /v1/sync/live?ticket=… (Upgrade: websocket)
    RL-->>Laptop: 101 + {"type":"hello","revision":64,"activePeers":1}
    Note over RL: Hibernates at 0 GB-s cost until next shard write

    Phone->>GW: POST /v1/sync/batch (book-9a.json, positions.json)
    GW->>RL: lease -> Drive write -> commitShardWrite (revision 66)
    RL-->>Laptop: WS {"type":"sync.changed","revision":66,"shards":["book-9a.json","positions.json"]}
    RL-->>Phone: 200 {revision: 66} (X-Iqra-Active-Peers: 1) -> Phone also upgrades to Live Mode
    Laptop->>GW: GET /v1/sync/shards/book-9a.json & positions.json
    Laptop->>Laptop: Merge into IndexedDB (< 2-3 s end-to-end)
```

## Rules and edge cases

- **Invalidation-only safety:** WebSocket frames carry shard names and revision numbers, never content. Dropping a frame or losing the socket can never corrupt or lose data; the next focus check or reconnect reconciles from `revision`.
- **Tightened debounce only while Live:** While `LiveSyncService` is in `live` mode (`activePeers >= 1`), local class debounce tightens (`annotations`: `2 s`, `positions`: `5 s` settle while reading, `review`: `3 s`). As soon as the client returns to `solo` mode, normal `sync-policy.ts` class timers resume automatically.
- **Backgrounding immediately flushes and disconnects:** On `visibilitychange: hidden` (or Android pause), the device runs `flushPending()` and closes its WebSocket (`1000 "background"`), saving mobile battery and letting sibling devices return to `solo` mode once idle.
- **Calm open-reader UX (never auto-jump):**
  - Remote highlights, notes, and summaries arriving for an open book merge into `IndexedDB` and render smoothly in place.
  - Remote `positions` arriving for a **currently open** book update `IndexedDB` (`positions` table) without moving the viewport. If the remote page/location differs from the current position and has a newer `updatedAt`, `RemotePositionHintComponent` displays a non-intrusive dismissible hint in the reader chrome (RTL/LTR, keyboard accessible):
    - PDF: *"Reached page {page} on another device"* (`[Jump]` / `[Dismiss]`) · *"وصلت إلى صفحة {page} على جهاز آخر"* (`[انتقال]` / `[تجاهل]`).
    - EPUB: *"Reached section {page} on another device"* (`[Jump]` / `[Dismiss]`) · *"وصلت إلى القسم {page} على جهاز آخر"* (`[انتقال]` / `[تجاهل]`).
- **Restricted-network fallback:** If WebSocket upgrade or connection fails twice consecutively while `X-Iqra-Active-Peers >= 1`, `LiveSyncService` switches silently to `fallback-poll` (`GET /v1/sync/state` every `20 s` while visible and `activePeers >= 1`), showing no error banner to the reader.
- **Revocation, suspension & global switch:** Revoked sessions receive close code `4401` (`session_revoked`), and account-specific suspension/blocking closes promptly with `4403` (`feature_disabled`) after the ledger commits. The global `sync.live.switch = false` setting is currently enforced through the existing 60-second cached Control snapshot on the next authenticated activity or non-ping frame, closing sockets with `4403`; exact `{"type":"ping"}` keepalive frames are edge auto-responded so idle hibernating sockets are not proactively woken. Owner decision is pending on whether to keep bounded next-activity enforcement (preserving hibernation cost) or add active-ledger fanout for immediate idle-socket shutdown.

## Scenarios (acceptance)

1. **Solo zero-overhead:** Given a subscriber reading and turning 50 pages on one phone with no other device active in the last 10 minutes, then `X-Iqra-Active-Peers` is `0`, zero WebSocket connections are opened, and zero per-page network calls occur.
2. **Dual-device live highlight (`< 3 s`):** Given a subscriber with a book open on Device A and Notes Hub open on Device B, when Device A creates a highlight, then Device B receives `sync.changed`, pulls only `book-<id>.json`, and displays the highlight within 3 seconds.
3. **Calm open-reader position chip:** Given both devices have the same book open (Device A at page 40, Device B at page 12), when Device A settles at page 45, then Device B stays at page 12 and displays the jump chip for page 45 without auto-scrolling.
4. **Hibernation survival:** Given two connected devices and an evicted/rehydrated `ReaderLedger` isolate, when Device A commits a shard write, then `getWebSockets()` + `deserializeAttachment()` still delivers `sync.changed` to Device B.
5. **Free plan gating:** Given a Free reader with two devices open, then `X-Iqra-Active-Peers` does not trigger `/v1/sync/live-ticket` on the client, and a direct `POST /v1/sync/live-ticket` call returns `403 plan_upgrade_required` while normal automatic session/focus sync continues working.
6. **Clean return to Solo Mode:** Given Device B closes its tab (`visibilitychange: hidden`), then Device B flushes pending edits and closes its socket, and Device A transitions back to Solo Mode without errors.

## Configuration

- **Server limits (`@iqra/contracts/limits.ts`):** `sync.live.switch` (`true`, global kill switch), `sync.live.maxSocketsPerReader` (`free: 0`, `subscriber: 10`, range `0–20`; gates per-plan live sync eligibility without a separate boolean key), `sync.live.peerTtlSec` (`600`, range `60–3600`).
- **App remote config (`core/remote-config.ts`):** `sync.focusStaleSec` (`def: 15`, `min: 5`, `max: 300`), `sync.live.annotationDebounceSec` (`def: 2`, `min: 1`, `max: 60`), `sync.live.positionSettleSec` (`def: 5`, `min: 2`, `max: 120`), `sync.live.reviewDebounceSec` (`def: 3`, `min: 1`, `max: 30`), `sync.live.fallbackPollSec` (`def: 20`, `min: 10`, `max: 300`), `sync.live.soloGraceSec` (`def: 120`, `min: 30`, `max: 600`).

## Code and tests

- **Gateway (`iqra-backend`):** `gateway/src/http/index.ts` (`/v1/sync/live` upgrade routing and `Origin` check), `gateway/src/http/sync-shards.ts` (`/v1/sync/live-ticket` and `X-Iqra-Active-Peers`), `gateway/src/http/auth-runtime.ts`, `gateway/src/http/auth.ts` (CORS exposed headers), `gateway/src/adapters/cloudflare/ledger/live-tickets.ts`, `gateway/src/adapters/cloudflare/ledger/reader-ledger.ts`, `packages/contracts/errors.ts`, `packages/contracts/limits.ts`, `packages/contracts/openapi/gateway-public.yaml`, and Miniflare/workerd WebSocket tests in `gateway/test/sync-shards.test.ts`.
- **App (`Iqra`):** `app/src/app/sync/live-sync-state.ts`, `app/src/app/sync/live-sync.service.ts`, `app/src/app/sync/gateway-drive.ts`, `app/src/app/sync/sync-policy.ts`, `app/src/app/core/remote-config.ts`, `app/src/app/reader/remote-position-hint.component.ts` (mounted in `app/src/app/reader/reader.page.ts` and `app/src/app/epub/epub-reader.page.ts`); unit specs `live-sync.service.spec.ts`, `gateway-drive.spec.ts`, `sync-policy.spec.ts`, `remote-position-hint.component.spec.ts`, `reader/reader.page.spec.ts`; and two-device bilingual EPUB scenarios in `app/e2e/epub.spec.ts`.

## S6 preparation checkpoint

The Dev client uses the Gateway presence header, a bounded ticket exchange and visible/online capability checks to enter Live Mode. A burst of invalidations schedules one coalesced full revision reconciliation after any existing pass. Local position, note and review deadlines tighten while Live Mode is active and are recalculated on return to Solo Mode. Live and fallback checks use the Gateway's enforced budgets. The standard solo policy and automatic Free sync retain their existing device-side limits. A WebSocket or fallback failure returns to the regular sync path. PDF and EPUB readers show a small dismissible position hint in their chrome and move only after the reader chooses Jump. The prepared version requires S3–S5 integration, owner acceptance, and the live Gateway Dev deployment. Verify two active synthetic devices, hibernation and ping cost, native Access behavior, automatic annotation rendering, and position notification on open readers (including RTL, keyboard navigation and narrow phones).