# Reader ledger

**Status:** Proposed · **Mega feature:** [Drive Gateway](README.md) · **Last reviewed:** 9 December 2026

## Summary

One SQLite-backed Durable Object per reader. It is the Gateway's memory for that reader: who they are, which devices are signed in, their encrypted Google grant, the revision of every sync shard, their usage, budgets and state. Durable Objects run one request at a time per reader, so checks and counters never race.

## Addressing

- `rk` (routing key) = base64url(HMAC-SHA-256(routingKey, Google `sub`)), 22 characters. The key is a Worker secret, so `rk` cannot be linked back to a Google account without it.
- Ledger = `READER_LEDGER.idFromName(rk)`. Refresh tokens start with `rk`, and JWTs carry it, so every request reaches the right ledger without a lookup.
- `accountId` is a UUID minted on first sign-in. It is the ID shared with Postgres and the app.

## Tables

| Table | Columns | Notes |
| --- | --- | --- |
| `account` (1 row) | `account_id`, `rk`, `email`, `created_at`, `plan`, `plan_until`, `state`, `state_until`, `state_reason`, `config_version` | `state`: active, throttled, suspended, blocked |
| `google_grant` (1 row) | `refresh_enc`, `key_version`, `scopes`, `access_enc`, `access_expires_at`, `granted_at`, `last_refresh_at`, `status` | AES-GCM, 96-bit random nonce per write. The access token is cached until 5 minutes before expiry |
| `sessions` | `sid` PK, `family_id`, `install_id`, `platform`, `app_version`, `refresh_hash`, `created_at`, `last_used_at`, `expires_at`, `revoked_at`, `revoke_reason` | At most `session.maxDevices` active |
| `shards` | `name` PK, `drive_file_id`, `rev`, `size`, `lease_until`, `lease_sid`, `updated_at` | `rev` starts at 1 when adopted or created |
| `meta` | `revision` (sum of shard changes), `books_folder_id`, `adopted_at` | `revision` is what `GET /sync/state` compares |
| `usage` | `bucket` (`m:<minute>`, `d:<day>`, `w:<iso-week>`), `writes`, `checks`, `drive_units`, `down_bytes`, `up_bytes`, `restore_bytes`, `calendar_calls`, `limit_events` | Minute rows kept 2 hours, day rows 35 days, week rows 8 weeks |
| `restore_grants` | `install_id` PK, `granted_at`, `bytes_used` | One 2 GB restore burst per install per 30 days |
| `overrides` | `key` PK, `value`, `reason`, `set_by`, `set_at` | Per-reader limit overrides from the admin console |
| `events` | `id`, `at`, `kind`, `detail` (JSON, no content) | Sign-ins, limit hits, state changes, token reuse, reauth. Kept 90 days |
| `outbox` | `id`, `kind`, `payload`, `attempts`, `next_at` | Messages to the control plane, retried by DO alarm with backoff |

**Size budget:** under 8 KB per active reader after pruning, which keeps 1M readers within about 8 GB of Durable Object storage. The PoC measures this.

## Operations

| Operation | What the ledger does |
| --- | --- |
| `reserve(kind, cost)` | Rejects if the reader is suspended or blocked, a switch is off, or a budget would be exceeded; otherwise counts the request and returns a reservation |
| `commit(reservation, actual)` | Replaces the estimate with the real units and bytes |
| `googleAccessToken()` | Returns the cached token or refreshes it with the stored refresh token. On `invalid_grant` it marks the grant invalid |
| `shardLease(name, baseRev, sid)` | Compare-and-swap check for a shard write; holds a 30-second lease |
| `shardCommit(name, fileId, size)` | Increments `rev` and `revision`, clears the lease |
| `alarm()` | Retries the outbox, prunes usage and events, expires suspensions, deletes the Google token after 180 idle days |

## Rules and edge cases

- **Lost ledger** (bug, or storage lost): the reader signs in again (new grant), and the first `GET /sync/state` re-adopts shards from `appDataFolder` with one `files.list`. No reading data is lost, because Drive and the devices hold it.
- **Key rotation:** `key_version` lets the Worker hold the old and new encryption keys during rotation. Each ledger re-encrypts on its next write.
- **Email changes** at Google update `email` on the next sign-in; `rk` does not change, because it comes from `sub`.
- **Hot reader** (a script): one Durable Object handles about 1,000 requests a second. The reader's own budgets reject excess requests long before that, and rejections cost no Drive quota.
