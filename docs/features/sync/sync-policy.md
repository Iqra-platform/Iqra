# Sync policy by data class

**Status:** approved by the owner on 9 December 2026 and implemented in deliverable 4 (`sync/sync-policy.ts`, `core/remote-config.ts`); S1 client efficiency changes implemented (reading-progress class, optimistic Gateway CAS, batch/304 and faster focus checks); further architectural refinements (`DR-03` through `DR-06`) approved on 20 December 2026 in the [Unified Sync ADR](../../system/decisions/adr-unified-sync-and-monetization.md) and scheduled in the [Sync v2 implementation plan](../../design/sync-v2/IMPLEMENTATION.md).
**Goal:** cut Drive writes to about 3 per active reader per day without losing edits, and make every timing remote-configurable within safe bounds. The 3-writes target keeps Drive free to about 11M MAU; see the [cost model](../../system/cost-model-and-billing-protection.md).

## How sync works

- Every edit is saved locally first, then its shard is marked dirty. The class deadline determines when it is due; a reader exit, app hide, sign-out or manual sync flushes pending shards.
- `Repo.update` can carry a sync class hint. Reader opening, advancing `lastPageReached` and the automatic `startedAt`/status update use `readingState`. Deliberate book metadata, status, imports and tombstones keep library timing. The library progress fields remain immediately visible offline.
- Gateway checks use the cached complete state revision (`If-None-Match`), so unchanged checks return `304` and cost zero Drive quota. Changed shards are pulled and merged; normal writes serialize the locally merged shard against its actual revision. Conflicts are pulled, merged and retried once. Multiple due shards are batched. See [Gateway sync API](../drive-gateway/sync-api.md).
- Direct Drive checks still list `appDataFolder`, and direct pushes read and merge the remote document before writing. Gateway focus and Library navigation check when the last sync is at least 15 seconds old; direct Drive retains 300 seconds. Visible polls default to five minutes and back off to 15 minutes after three idle passes.
- The previous 5-second per-change policy and the S0 measured library-progress storm are historical cost baselines. The 30-minute S0 synthetic Gateway benchmark recorded 27 mid-session library writes, 31 total shard writes and 29 pre-write reads. The S1 target permits a 15-minute library safety checkpoint and a final flush, with at most seven total shard writes and zero unconflicted pre-write reads.
## Policy per data class

**Shared rules for every class:**

- A **flush event** pushes every dirty shard at once, whatever its class timer says:
  - closing the reader;
  - the app going to the background or the tab hiding;
  - sign-out;
  - "Disconnect Drive";
  - a manual sync.
- A shard holding several classes, for example a book's annotations and its position, is due at the **earliest** deadline among its dirty classes.
- **Debounce** waits for quiet after the last change. **Max wait** caps the delay from the first unsent change, so continuous editing still uploads.

| Class | Tables (shard) | Saved locally | Debounce / max wait (default) | Pushed at once when | Original or derived |
|---|---|---|---|---|---|
| **Annotations**: highlights, notes, summaries | `annotations` (`book-<id>.json`) | Immediately on save | 2 min / **10 min** | Flush events | Original |
| **Reading state**: position, read marks, sessions, and forward-reading book progress (`Book.lastPageReached` / automatic `startedAt`) | `positions` (`positions.json` / `epub-positions.json` (S3; legacy book-shard read fallback)), `readMarks` (`book-<id>.json`); `sessions` (`sessions-YYYY-MM.json`); progress-only `books` updates (`library.json`) | Position 800 ms after a turn; marks immediately; a session when it ends | **15 min safety checkpoint** (`5 s` position settle in subscriber [live mode](../drive-gateway/live-sync.md) when `>= 2` devices are open) | Flush events. Leaving the reader is the normal path, so a crash loses at most 15 minutes of position, and forward page turns never trigger `10 s` library uploads (`DR-03`). | Original |
| **Library**: books (including ratings and written reviews), categories, Up Next | `books`, `categories`, `upNext` (`library.json`, `epub-library.json`) | Immediately | 10 s / 2 min | Book import or deletion: a 2 s debounce, so other devices stop downloading a deleted book | Original |
| **Settings and goals** | `settings`, `goals` (`library.json`) | Immediately | 5 s / 30 s | Flush events | Original |
| **Review queue**: spaced-repetition grades | `review` (`review.json`, `epub-review.json`) | Immediately after each grade | 2 min / 10 min | Leaving the Review screen; flush events | Original |
| **Reading imports** (Goodreads and similar) | `readingImports` (`reading-imports.json`) | On import | At once (the import already calls a sync) | Import finished | Original |
| **Badges and achievements** | None | Recomputed from sessions, read marks, review days and books. "Seen" markers live in settings. | Not synced on their own | — | **Derived**: recomputed, never uploaded |
| **Statistics** (time read, streaks, pages) | None | Recomputed from sessions and read marks | Not synced | — | **Derived** |
| **Device preferences** (`iqra.device.*`) | None | Local storage | Never synced (per device by design) | — | Device-local |
| **Book files** (PDF, EPUB) | Drive file per book | On import | Upload queue starts at once on Wi-Fi, or on mobile data if allowed | — | Original, the reader's own file |

**Pulling other devices' changes:**

| Setting | Today | Proposed default |
|---|---|---|
| Visible-tab poll | 120 s | **5 min** |
| Poll after idle passes | 300 s after 3 | **15 min** after 3 |
| Sync on return or Library when last pass older than | 60 s | **15 s Gateway / 5 min direct Drive** |
| App start, connection back, renewed token | Pass | Pass (unchanged) |

With the [Drive Gateway](../../system/decisions/adr-drive-gateway.md), the poll asks the reader ledger for its revision and costs no Drive quota. Until then each poll is one listing.

## Remote-configurable parameters

All values come from the [remote configuration](../platform/remote-config.md). The app clamps every value to its safe range, so a bad config cannot cause a request storm or delay data indefinitely. The bundled defaults apply when no config has ever loaded.

| Key | Default | Safe min | Safe max |
|---|---:|---:|---:|
| `sync.enabled` (kill switch: local saving continues, uploads pause) | true | — | — |
| `sync.class.annotations.debounceSec` / `.maxWaitSec` | 120 / 600 | 5 / 60 | 1,800 / 7,200 |
| `sync.class.readingState.maxWaitSec` (no debounce while reading) | 900 | 120 | 7,200 |
| `sync.class.library.debounceSec` / `.maxWaitSec` | 10 / 120 | 2 / 10 | 600 / 1,800 |
| `sync.class.library.urgentDebounceSec` (import or delete) | 2 | 1 | 60 |
| `sync.class.settings.debounceSec` / `.maxWaitSec` | 5 / 30 | 2 / 10 | 300 / 900 |
| `sync.class.review.debounceSec` / `.maxWaitSec` | 120 / 600 | 5 / 60 | 1,800 / 7,200 |
| `sync.poll.visibleSec` / `.idleSec` / `.idlePasses` | 300 / 900 / 3 | 60 / 300 / 1 | 3,600 / 7,200 / 10 |
| `sync.staleSec` (direct-Drive fallback) | 300 | 30 | 3,600 |
| `sync.focusStaleSec` (Gateway zero-Drive-cost check on focus, `DR-04`) | 15 | 5 | 300 |
| `sync.live.annotationDebounceSec` / `.positionSettleSec` / `.reviewDebounceSec` / `.fallbackPollSec` / `.soloGraceSec` (`DR-04`) | 2 / 5 / 3 / 20 / 120 | 1 / 2 / 1 / 10 / 30 | 60 / 120 / 30 / 300 / 600 |
| `sync.manual.cooldownSec` | 30 | 10 | 600 |
| `sync.manual.perHour` / `.perDay` | 6 / 30 | 1 / 5 | 60 / 500 |
| `sync.auto.passesPerHour` / `.perDay` | 30 / 200 | 5 / 30 | 120 / 2,000 |
| `sync.retry.baseSec` / `.factor` / `.maxSec` / `.jitter` | 2 / 2 / 300 / 0.3 | 1 / 1.5 / 30 / 0 | 60 / 4 / 3,600 / 0.5 |
| `transfer.uploads.enabled` / `transfer.downloads.enabled` (kill switches) | true / true | — | — |

## Limits that never lose data

**Client-side limits.** They protect against bugs (retry loops, runaway timers) and keep honest use efficient. A modified app can bypass them.

- **Manual sync.**
  - Within the cooldown or past the hourly or daily count, the button explains when it is available again.
  - Local data is already saved, and the next automatic pass still runs.
- **Automatic passes.** Past the hourly or daily budget, timers stretch to the next allowed slot.
  - Flush events still run, so a closed reader or a backgrounded app always uploads.
  - Flush events count toward the budget but are never refused.
  - A queued change is never dropped. It waits, and the pass status shows "Saved on this device".
- **Retries** back off exponentially with jitter up to `sync.retry.maxSec`. They honour `Retry-After` from Google or the Gateway.

**Server-side limits.** The Gateway's per-reader budgets and the project governor are the security boundary, as described in the [ADR](../../system/decisions/adr-drive-gateway.md#budgets-and-limits).

- They hold against a modified app.
- A `429` or `503` from the Gateway puts the client into backoff. Data stays queued locally.

## Expected consumption after the change

Estimates for a typical active day: one or two reading sessions of 30 minutes, about 15 annotations and a short review session.

| Class | Drive writes per day | Why |
|---|---:|---|
| Reading state and sessions | ≈ 2 | One flush when each session closes (book shard plus sessions shard, often in the same pass) |
| Annotations | ≈ 1 | Mostly carried by the reader-close flush; the max wait adds at most 3 per hour of continuous annotating |
| Library and settings | ≈ 0.5 | Infrequent edits |
| Review | ≈ 0.5 | One flush when leaving Review |
| **Total writes per active reader per day** | **≈ 3–4** (today ≈ 30) | |
| Listings until the Gateway exists | ≈ 8 (today ≈ 30) | Polls at 5 min while visible, plus starts and returns |
| Listings with the Gateway | ≈ 0 | The ledger answers change checks |

## Acceptance criteria for implementation (deliverable 4)

1. **Configurable timings.** Each class follows its debounce and max wait from configuration. Changing a value in config changes the behaviour without an app release. Out-of-range values are clamped.
2. **Reading does not sync per page.** A reading session uploads only on a flush event or after the reading-state max wait. Turning pages makes no pass.
3. **Flush events always upload.** Closing the reader, hiding the app, sign-out and manual sync push every dirty shard.
4. **Manual sync limits.** Manual sync obeys the cooldown and the hourly and daily counts. The button shows when it is available again. Automatic passes obey their budgets. In every case local data is kept and uploaded later.
5. **Kill switches.** `sync.enabled=false` stops uploads and downloads while local saving continues. Turning it back on syncs everything queued.
6. **Polling.** The visible-tab poll and the staleness rule use the configured values. They back off when idle.
7. **No regressions:**
   - merge behaviour and conflict handling unchanged;
   - offline behaviour unchanged;
   - Arabic and RTL copy for any new message;
   - existing tests pass;
   - new unit tests cover each class timer, max wait, flush events, clamping and the limits.
8. **Measurement.** A unit test simulates a 30-minute session: a page turn every 30 s and 15 annotations in three bursts. It allows at most 5 writes and 4 listings, against about 60 of each before the policy (`sync-engine.spec.ts`). A day with one or two sessions stays near the 3–4 writes estimated above.

### Position shard migration (S3)

Existing profiles seed the new position shards when they have local positions without new-shard bookkeeping. A first upgrade check reads legacy book shards even if the old revision was already known. A legacy position is merged by record timestamp/device ID and the destination becomes dirty when it needs an upload. Legacy copies remain in the original book file until the destination is acknowledged. Book/annotation writes then omit migrated positions; failed destination writes leave the old remote data intact. Backup JSON stays organized by table. Separate 15-minute and exit position checkpoints can add a shard write compared with S1 while avoiding annotation payload rewrites.

### Live timing (S6)

The approved annotation (2 s), position (5 s), review (3 s), fallback poll (20 s) and solo grace (120 s) timings apply to the visible, online, entitled Gateway reader when active peers are reported. Pending deadlines retain their initial and latest-change timestamps across Live and Solo transitions. The on-device automatic pass limit applies to solo sync; live and fallback traffic is limited by the Gateway's per-reader budgets. Silent fallback follows two unsuccessful socket attempts and polls only while another peer remains active. Free and solo readers retain normal automatic sync.

