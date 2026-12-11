# Data retention and deletion

**Gateway rollout amendment.** The reader ledger stores current positions and annotation content until record/account deletion, and encrypted history for the configured journal window or through outstanding backup recovery. Apply deletion to that content, pending jobs and backups. Earlier metadata-only statements below describe the prior design. [Reading-change contract](../drive-gateway/reading-changes.md).


**Status:** Approved (G7, owner, 10 December 2026) · **Mega feature:** [Accounts](README.md) · **Last reviewed:** 10 December 2026

## Principles

- **The reader's books are never deleted by Iqra.** Book files and covers in the reader's own Drive stay, whatever happens to their Iqra account.
- **Iqra keeps the least it needs, for the shortest time.** Nothing on the server holds note text, book titles, file names or reading content.
- **Deletion means deletion.** The exceptions are an anonymous abuse marker and data held in time-limited backups. Both are listed below and stated in the privacy policy.

## What is kept, where, and for how long

| Data | Where | Kept while the account is active | On account deletion |
| --- | --- | --- | --- |
| Books and covers | Reader's Drive (`drive.file`) | The reader's | **Never touched** |
| Synced reading data (shards) | Reader's Drive `appDataFolder` | The reader's | Deleted only if the reader ticks *Also delete my synced data* (`wipeAppData`) |
| Local data | Reader's devices | The reader's | Stays on each device. Sign-out offers *clear this device* |
| Google refresh and access tokens | Reader ledger (encrypted) | Until sign-out-of-Google, or 180 days without use | **Revoked at Google and deleted** |
| Sessions | Reader ledger | 60 days idle; revoked rows 7 more days | Deleted |
| Usage counters | Reader ledger `usage_day` | 40 days | Deleted with the ledger |
| Shard pointers (Drive IDs, revisions) | Reader ledger `shards` | While the account exists | Deleted |
| Account register | Postgres `accounts` | While the account exists | Row anonymised: `email` cleared, `deleted_at` set; `id` kept so audit rows stay consistent |
| Per-reader usage | Postgres `reader_usage_daily` / `_monthly`, `usage_threshold_events` | 90 days / 25 months / 13 months | **Deleted** (cascade) |
| Aggregates (rollups) | Postgres `usage_rollup`, `limit_rollup` | Indefinitely | Kept: they contain no account IDs |
| Audit log | Postgres `audit_log` | 2 years | Kept for 2 years with the account ID only (no email) |
| Abuse cases | Postgres `abuse_cases` | 1 year after closing | Kept for 1 year, without email |
| Abuse marker | Postgres `abuse_markers`: salted hash of the Google `sub`, state, until | Only while a suspension or block is active | Kept until the suspension ends (at most 90 days for suspensions; for blocks, until an admin lifts them), so deleting cannot reset a suspension |
| Install and network signals | Ledger events → `account.created` payload (salted hashes) | 30 days | Deleted |
| Operational logs | Cloudflare and Cloud Run logs | Platform retention, set to 30 days or less | Expire on their own; they hold account IDs and request IDs only |
| Backups | Neon point-in-time history (7 days on Launch, 30 on Scale); Durable Object point-in-time recovery (30 days) | Rolling | **Expire within 30 days.** Deleted data can't be restored from them except to fix an incident, and is never restored into a live account |

## Deletion flow

1. The reader confirms *Delete my account* (and optionally *Also delete my synced data*). The app calls `DELETE /v1/account {confirm: true, wipeAppData}`.
2. The ledger sets `state = deleting` and revokes every session, so other devices are signed out at their next request. It then answers `202`.
3. The ledger's alarm does the work, retrying each step until it succeeds:
   1. If `wipeAppData`, delete the shard files in `appDataFolder`.
   2. Revoke the Google grant (`oauth2.googleapis.com/revoke`).
   3. Write the outbox message `account.deleted`.
   4. Once it's sent, delete all ledger storage (`deleteAll()`).
4. The control plane anonymises `accounts`, deletes per-reader usage, and keeps an abuse marker if a suspension is active.
5. **Done within 24 hours** in normal operation. The ledger itself is gone as soon as the message is accepted.

Signing in again later creates a new account, unless an abuse marker applies.

## Other end-of-life cases

| Case | What happens |
| --- | --- |
| No session used for 180 days | Google grant deleted; account and pointers kept; the next sign-in asks for consent |
| Reader removes Iqra in their Google account | Grant becomes `invalid`; the app asks them to continue with Google; nothing else changes |
| Admin block | Sessions revoked; Google grant revoked and deleted; account kept, with the reason, for review |

## Scenarios (acceptance)

1. Given *Delete my account* without wiping, then the books and the `appDataFolder` shards remain in Drive, the Google grant no longer works, the ledger is empty, and the control plane holds no email for the account.
2. Given a revoke failure at Google, then deletion still completes and the revoke is retried until it succeeds.
3. Given a suspended reader who deletes and signs up again within the suspension, then the new account starts suspended until the original end time.
4. Given a deletion, then 31 days later no live or restorable store except the audit log and abuse records holds the account's data.
