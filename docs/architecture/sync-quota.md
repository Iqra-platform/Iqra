# Drive sync: when it runs and what it costs

Every change is saved on the device first, in the same IndexedDB transaction that marks its Drive shard dirty. Drive is a copy. This page describes when the copy happens, how a device learns that another device wrote, and what that costs in Google Drive API quota. Approved by the owner on 8 December 2026 ([issue #102](https://github.com/Iqra-platform/Iqra/issues/102), [decision record](adr-backend-direction.md)).

## Moments and the Drive work they cause

| Moment | Local | Drive |
| --- | --- | --- |
| Any edit (note, highlight, page turn, setting) | Saved at once, shard marked dirty | Nothing yet. A flush is armed |
| Note, highlight, book, library or settings change | — | Quick pass within `contentFlushMs` (15 s) |
| Position, read pages or reading session change | — | Quick pass within `progressFlushMs` (3 min) |
| Reader closed, app hidden, page closing | — | Flush now if anything is dirty (best effort) |
| App start, new token after a lapse | — | Full pass |
| Back to the app or the Library after `staleMs` (1 min), connection back | — | Quick pass |
| Tab visible | — | Quick pass every `pollMs` (5 min), `slowPollMs` (15 min) after three quiet passes |
| Settings › Sync now | — | Full pass, at most once per `manualCooldownMs` (30 s) |
| Drive rate limit (429, `rateLimitExceeded`, `userRateLimitExceeded`) | Changes stay saved | Automatic passes and checkpoints wait `rateLimitBackoffMs` (2 min), doubling up to 32× |

A later change never postpones an armed flush, so a stream of page turns still reaches Drive within the progress delay, and a new note brings the flush forward. Nothing runs offline, signed out or, for the poll, in a hidden tab.

## Quick and full passes

**Full pass.** List `appDataFolder` (100 units), download only the shards whose `modifiedTime` changed (200 each), merge, write dirty shards (50 each), then write the change marker if anything was written.

**Quick pass.** Read the change marker's metadata (`sync-manifest.json`, 5 units). If its `modifiedTime` equals the one this device saw when it last caught up, no other device has written, so the dirty shards are written straight to their known files. No listing and no download. Otherwise the pass becomes a full pass. A quick pass is also refused, and runs in full, when no marker is known (every app start), a full pass is due (`fullCheckMs`, 30 min), a shard is in error, or Drive deletes are queued.

**No download before a write.** When the listed file is the version this device last merged, its records are already in the local tables, so the shard is written from local data without reading it again. That was about 59% of the earlier quota use.

**The marker** counts as seen only after a pass that pulled and pushed everything. A failed or partial pass forgets it, so the next pass is full.

## Several devices

Records merge by stable ID, last writer wins by `updatedAt`, ties by device ID ([merge.ts](../../app/src/app/sync/merge.ts)). Tombstones keep deletions for 90 days. Drive v3 has no conditional write. Two devices writing the same shard at the same moment can overwrite each other. The overwritten device still holds its records. It sees the other device's marker on its next pass, finds its records missing or older on Drive and writes them again. [A unit test](../../app/src/app/sync/sync-engine.spec.ts) covers this convergence. A change is lost only if its device disappears for good before its next pass.

## Remote configuration

[`sync-config.ts`](../../app/src/app/sync/sync-config.ts) holds the defaults above. Each build reads `config/sync.json` beside the web app, or `IQRA_SYNC_CONFIG_URL` when set at build time, at start and when the app becomes visible, at most hourly after a success. The last good file is kept for offline starts. Every number is clamped, so a mistaken or hostile file can slow sync down, but never flood Drive or leave changes off Drive for hours.

| Key | Default | Bounds | Effect |
| --- | --- | --- | --- |
| `autoSync` | `true` | — | `false`: no timed flushes, polls or stale checks. Checkpoints and manual sync go on |
| `uploads` | `true` | — | `false`: PDF and cover uploads pause |
| `contentFlushMs` | 15 s | 5 s – 10 min | Notes, highlights, library, settings |
| `progressFlushMs` | 3 min | 30 s – 30 min | Position, read pages, sessions. **The main lever on cost** |
| `pollMs` / `slowPollMs` | 5 / 15 min | 1–60 / 1–120 min | Checking for other devices' changes |
| `staleMs` | 1 min | 15 s – 30 min | Re-check when returning to the app |
| `fullCheckMs` | 30 min | 5 min – 24 h | Safety listing |
| `manualCooldownMs` | 30 s | 5 s – 10 min | Sync now |
| `rateLimitBackoffMs` | 2 min | 30 s – 30 min | First rate-limit pause |

These limits run in the client. They protect Drive quota from honest clients and bugs, not from a modified client. Abuse limits belong to Google's per-user quota and, later, to the token broker ([decision record](adr-backend-direction.md)).

## Expected use per reader

A "regular reader" reads one hour a day with two annotations, opens the app three times and keeps it visible for 90 minutes. The earlier figures come from the Drive cost model drafted against `8729b35`. Both are estimates, to be replaced by measurements from the Google Cloud quota dashboard.

| Per regular reader | Before | After (defaults) |
| --- | ---: | ---: |
| Drive quota units per day | ~59,000 | ~5,000 |
| Drive requests per day | ~500 | ~130 |
| Requests per 30 days | ~15,000 | ~3,900 |
| Units per minute while reading | ~990 | ~55 |
| Listings per day | ~155 | ~3 (starts) + 1 every 30 min of use |
| JSON downloads per day | ~175 | Only shards another device changed |

The requests by billing bucket, after: about 95 writes (Medium), 30 metadata reads and downloads (Light) and 3 listings (Plus) a day. Writes now dominate. Each flush writes the position shard, the session shard and the marker. Raising `progressFlushMs` to 10 minutes cuts them to about 30.

**Capacity on the Standard tier**, keeping half of the 1,000,000 units per minute in reserve: about 9,000 readers in the same minute. That is roughly 36,000 daily readers if a quarter of them read in the same peak minute, or 90,000 if a tenth do (before: about 2,000). **On the Scaled tier**, the free 7 million Medium requests a day cover about 70,000 such readers. Beyond that, writes cost $0.20 per 1,000, about $0.57 per reader per month at the default delay, or about $0.18 at 10 minutes. Set the delay before enrolling in Scaled.

No backend, database or Cloudflare request is involved. The remote file is a static asset served with the web app.

## Limits and trade-offs

- A reading position can take up to `progressFlushMs` to reach another device while the first one stays open. Closing the book or leaving the app sends it at once.
- A device that is killed without a hidden or page-hide event keeps its changes locally and sends them on its next start.
- `syncNow()` joins a pass already running. Callers that need their own change sent should call it twice, as the browser tests do.
- The marker is an optimization. A device that wrote shards but crashed before writing the marker is caught by the 30-minute full check or the next app start.
- Client-side limits are not a security boundary.
