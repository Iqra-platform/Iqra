# Reader ledger

**Status:** Proposed; backend approved in principle by the owner on 10 December 2026 · **Mega feature:** [Drive Gateway](README.md) · **Last reviewed:** 10 December 2026

## Summary

One small SQLite database per reader, living inside a Cloudflare Durable Object. It is the Gateway's memory about that reader: who they are, which devices are signed in, their encrypted Google key, the version of each sync file, how much they used today, and whether they are limited or blocked.

A Durable Object handles one request at a time per reader. Two devices of the same reader can therefore never race each other on a counter or a sync file, while different readers run fully in parallel.

All values in the examples below are invented.

## Addressing: how a request finds the right ledger

Every reader has exactly one ledger. The Gateway must find it on every request without asking a central database, because a central lookup would be a bottleneck and a cost.

1. **Google gives a permanent ID.** At sign-in, Google's `id_token` contains `sub`, a number that never changes for that Google account, for example `109876543210987654321`. Email can change; `sub` cannot.
2. **The Gateway turns it into a routing key (`rk`).** `rk = base64url(HMAC-SHA-256(secret routing key, sub))`, cut to 22 characters, for example `k3Jd9xQ2mP8sLw4ZbT1vYa`. The HMAC secret is a Worker secret. Without it, nobody can work out which Google account an `rk` belongs to, so `rk` can appear in logs and in the control plane safely.
3. **Cloudflare maps the name to the object.** `READER_LEDGER.idFromName("k3Jd9xQ2mP8sLw4ZbT1vYa")` always returns the same Durable Object, anywhere in the world. Cloudflare creates it the first time.
4. **Every later request carries `rk`.**
   - The access JWT has a claim `"rk": "k3Jd9xQ2mP8sLw4ZbT1vYa"`.
   - The refresh token starts with it: `k3Jd9xQ2mP8sLw4ZbT1vYa.s_7f3c.Xq9…`. The Worker splits at the first dot.

   Either way the Worker reaches the ledger in one step.

`accountId` (for example `5b1e…9d2a`, a UUID) is a separate, friendly ID created on first sign-in. The app, the control plane and the admin console use it. `rk` is only for routing.

```mermaid
sequenceDiagram
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger (rk)
    App->>Worker: GET /v1/sync/state (JWT with rk)
    Worker->>Worker: check JWT signature and expiry
    Worker->>Ledger: idFromName(rk) → this reader's ledger
    Ledger-->>Worker: revision 64
    Worker-->>App: 304 Not Modified
```

## Tables, with examples

### `account`: one row, who this reader is

| Column | Example | Meaning |
| --- | --- | --- |
| `account_id` | `5b1e…9d2a` | Iqra's ID for the reader |
| `rk` | `k3Jd9xQ2mP8sLw4ZbT1vYa` | Routing key (above) |
| `email` | `reader@example.com` | For support only; refreshed at each sign-in |
| `created_at` | 2026-12-09 10:00 | First sign-in |
| `plan`, `plan_until` | `subscriber`, 2027-01-09 | Which budgets apply, and until when |
| `state`, `state_until`, `state_reason` | `throttled`, 2026-12-11 14:06, `ladder_step_2` | `active`, `throttled`, `suspended` or `blocked` ([limits](limits-and-abuse.md#protection-ladder)) |

### `google_grant`: one row, the reader's Google key

Google gives two keys at sign-in:

- **Refresh token:** long-lived, until the reader removes Iqra or it goes unused for 6 months. Its only use is to ask Google for new access tokens. It is the most sensitive value Iqra holds.
- **Access token:** valid for 1 hour. It is the key sent with every Drive call.

| Column | Example | Meaning |
| --- | --- | --- |
| `refresh_enc` | `AQ7x…` (base64) | The refresh token, encrypted with AES-GCM. Never stored or logged in plain text |
| `key_version` | `2` | Which of Iqra's encryption keys encrypted it. During a key change, version 1 and version 2 both exist, and each ledger re-encrypts with version 2 on its next write |
| `scopes` | `drive.file drive.appdata` | What the reader allowed. `calendar.app.created` is added if they turn on Calendar reminders |
| `access_enc` | `AQ9b…` | The current access token, encrypted, cached so most requests need no call to Google |
| `access_expires_at` | 2026-12-10 14:55 | The Gateway refreshes 5 minutes before this |
| `granted_at` | 2026-12-09 10:00 | When the reader gave consent |
| `last_refresh_at` | 2026-12-10 13:55 | Last time the Gateway got a new access token |
| `status` | `ok` | `invalid` after Google answers `invalid_grant`. The app then asks the reader to continue with Google again |

### `sessions`: one row per signed-in device

A session is "this phone is signed in". The device holds two Iqra keys, never Google's:

- **Access JWT:** lives 15 minutes and goes with every request.
- **Refresh token:** used to get a new JWT. It changes on every use (rotation).

| Column | Example (phone) | Example (old laptop) | Meaning |
| --- | --- | --- | --- |
| `sid` | `s_7f3c` | `s_21aa` | Session ID |
| `install_id` | `dev-9c1e` | `dev-4b80` | The app's existing per-install `DEVICE_ID` |
| `platform`, `app_version` | `android`, `1.11.5` | `web`, `1.11.3` | Shown in *Signed-in devices* |
| `refresh_hash` | `3b9a…` | `e01c…` | SHA-256 of the current refresh token. The token itself is never stored, so a leaked ledger cannot be used to sign in |
| `prev_refresh_hash` | `77d2…` | `90fe…` | The token before the last rotation. If someone presents it again, it was copied: the session is revoked (`token_reuse`) |
| `created_at` | 2026-12-09 10:00 | 2026-10-01 09:12 | Sign-in time |
| `last_used_at` | 2026-12-10 14:01 | 2026-11-02 20:40 | Last refresh |
| `expires_at` | 2027-02-08 14:01 | 2027-01-01 20:40 | `last_used_at` + 60 days; moves forward with every use |
| `revoked_at`, `revoke_reason` | — | 2026-12-09 10:00, `device_limit` | Why it ended: `signed_out`, `signed_out_all`, `device_limit`, `token_reuse`, `admin`, `expired` |

### `shards`: one row per sync file

The app does not keep one big file in Drive. It splits the reader's data into several JSON files, called **shards**, in Drive's hidden app folder (`appDataFolder`):

- `library.json` holds books, categories, Up next, goals and settings.
- S3: `positions.json` (and `epub-positions.json`) hold per-device reading positions across books (`DR-03`, separated so page updates never rewrite large annotation files).
- `book-<bookId>.json` holds notes and read marks. S3 reads legacy positions from old book shards and only drops the old copies once their destination shard has been acknowledged.
- `sessions-2026-12.json` holds one month of reading sessions.
- `review.json` holds Review cards.

A change to one note rewrites only that book's file, not the whole library.

| Column | `library.json` | `book-3f9a….json` | Meaning |
| --- | --- | --- | --- |
| `name` | `library.json` | `book-3f9a2c….json` | The file name in `appDataFolder` |
| `drive_file_id` | `1AbCdEf…` | `1XyZ98…` | Drive's ID, so the Gateway never has to search for it |
| `rev` | `42` | `7` | Version counter, +1 on every write. A device writes with "I based this on version 42"; if it is no longer 42, someone else wrote first, so the answer is `409` and the device merges and retries |
| `size` | `18532` | `4210` | Bytes, for limits |
| `lease_until`, `lease_sid` | — | 14:03:30, `s_7f3c` | A 30-second "I am writing this file now" lock taken by the phone's write. It expires by itself if the write dies |
| `updated_at` | 2026-12-10 13:58 | 2026-12-10 14:03 | Last write |

### `meta`: one row, small facts

| Column | Example | Meaning |
| --- | --- | --- |
| `revision` | `64` | Goes up by one on every shard write. `GET /sync/state` compares it with the device's last value: equal means `304`, nothing to pull, no Drive call |
| `books_folder_id` | `1Fold…` | The reader's Iqra folder in My Drive, where books are uploaded |
| `adopted_at` | 2026-12-09 10:01 | When the Gateway first recorded the reader's existing shards |

### `usage`: counters per time window

Budgets are "N per minute", "N per day", "N per week" or "N per month", so the ledger keeps one row per window and adds to it on every request. Month rows also give the control plane each reader's monthly totals for cost review and plan limits.

| `bucket` | `writes` | `checks` | `drive_units` | `down_bytes` | `up_bytes` | `restore_bytes` | `calendar_calls` | `limit_events` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `m:2026-12-10T14:05` (that minute) | 1 | 2 | 250 | 0 | 0 | 0 | 0 | 0 |
| `d:2026-12-10` (that day) | 4 | 38 | 1,450 | 12 MB | 0 | 0 | 2 | 0 |
| `w:2026-W50` (that ISO week) | 19 | 260 | 7,900 | 220 MB | 35 MB | 0 | 9 | 1 |
| `mo:2026-12` (that calendar month, UTC) | 61 | 1,020 | 29,400 | 1.1 GB | 140 MB | 640 MB | 31 | 2 |

`drive_units` are Google's quota units: a write costs 50, a read or download 200, a listing 100. Minute rows are deleted after 2 hours, day rows after 35 days, week rows after 8 weeks, and month rows after 13 months, so a full year can be compared with the same month last year. At the start of each month, `alarm()` puts last month's row in the outbox as a `usage.monthly` message, and the control plane stores it in `usage_monthly_totals`.

### `restore_grants`: one row per new device

A new phone may need the whole library at once, which would blow the daily download budget. Each install gets one 2 GB restore allowance per 30 days that does not count against the daily cap.

| `install_id` | `granted_at` | `bytes_used` | Meaning |
| --- | --- | --- | --- |
| `dev-77aa` | 2026-12-10 09:00 | 640 MB | New phone; 1.36 GB of restore allowance left until 2027-01-09 |

### `overrides`: per-reader exceptions set by an admin

| `key` | `value` | `reason` | `set_by` | `set_at` |
| --- | --- | --- | --- | --- |
| `books.down.bytesPerDay` | `2 GB` | Teacher with a large scanned-PDF library, support ticket 12 | owner | 2026-12-10 11:20 |
| `session.maxDevices` | `8` | Family tablet setup | owner | 2026-12-10 11:25 |

An override beats the plan's value for that one reader. Every change is also written to the control plane's audit log.

### `events`: what happened, for review and support

| `at` | `kind` | `detail` |
| --- | --- | --- |
| 2026-12-10 10:00 | `signin` | `{"sid":"s_7f3c","platform":"android"}` |
| 2026-12-10 14:06 | `limit_hit` | `{"limit":"sync.writes.perMinute","count":11}` |
| 2026-12-10 14:20 | `state_change` | `{"from":"active","to":"throttled","rule":"ladder_step_2"}` |
| 2026-12-10 15:02 | `token_reuse` | `{"sid":"s_21aa"}` |

No note text, book titles or file names, only what is needed to explain a limit or a block. Kept 90 days.

### `outbox`: messages for the control plane, sent later

The control plane (Cloud Run + Neon) may be asleep or down. The reader must never wait for it, so the ledger writes what the control plane needs to know here and sends it in the background, retrying until it is accepted.

| `id` | `kind` | `payload` | `attempts` | `next_at` | Meaning |
| --- | --- | --- | --- | --- | --- |
| 31 | `account.created` | `{"accountId":"5b1e…","rk":"k3Jd…","createdAt":"…"}` | 2 | 14:10 | The control plane was cold twice; next try at 14:10 |
| 32 | `abuse.flag` | `{"accountId":"5b1e…","rule":"ladder_step_2"}` | 0 | now | Opens a case in the admin console |

A row is deleted once the control plane answers `200`. Retries wait 1, 2, 4… minutes, up to 1 hour.

## Operations

| Operation | What the ledger does |
| --- | --- |
| `reserve(kind, cost)` | Rejects if the reader is suspended or blocked, a switch is off, or a budget would be exceeded; otherwise counts the request |
| `commit(reservation, actual)` | Replaces the estimate with the real units and bytes |
| `googleAccessToken()` | Returns the cached token or refreshes it. On `invalid_grant` it sets `google_grant.status = invalid` |
| `shardLease(name, baseRev, sid)` | The compare-and-swap check for a shard write; takes the 30-second lease |
| `shardCommit(name, fileId, size)` | `rev` +1, `revision` +1, lease cleared; broadcasts `sync.changed` over connected [Hibernatable WebSockets](live-sync.md) (staged in S6 PR #75) |
| `observeSync(reference)` | Updates in-memory `recentPeers` presence for the install (zero SQLite writes) and returns the count of other active installs (staged in S6 PR #75) |
| `issueLiveTicket(reference)` | Mints a 60-second single-use SHA-256-hashed WebSocket ticket in memory when `sync.enabled`, `sync.live.switch`, and `sync.live.maxSocketsPerReader > 0` permit (`DR-04`; staged in S6 PR #75) |
| `alarm()` | Sends the outbox, prunes usage and events, ends expired suspensions, and deletes the Google token after 180 idle days |

## Rules and edge cases

- **Lost ledger** (a bug, or storage lost): the reader signs in again, and the first `GET /sync/state` re-adopts the shards with one Drive listing. No reading data is lost, because Drive and the devices hold it.
- **Key rotation:** see `key_version` above.
- **Email change at Google:** `email` updates at the next sign-in; `rk` does not change.
- **A script hammering one reader:** budgets reject the excess requests before any Drive call, and one Durable Object handles about 1,000 requests a second.
- **Size budget:** under 8 KB per active reader after pruning, so 1M readers need about 8 GB. The PoC measures this.
