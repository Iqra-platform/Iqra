# Account lifecycle

**Status:** Proposed · **Mega feature:** [Accounts](README.md) · **Last reviewed:** 9 December 2026

## Summary

An account is created on first sign-in, lives in the reader ledger and in Postgres, and ends only when the reader deletes it or after long inactivity. Reading data always stays with the reader: on their devices and in their Drive.

## States

| State | Set by | Effect |
| --- | --- | --- |
| `active` | Default | Normal budgets for the plan |
| `throttled` | Automatic protection ladder, step 2 | Half budget for 24 hours |
| `suspended` | Automatic step 3 (72 hours) or admin | Drive endpoints answer `403 account_suspended` |
| `blocked` | Admin only, with a recorded reason | As suspended, no end time; Google grant revoked and deleted |
| `deleted` | Reader | Ledger cleared, Postgres row anonymised, Google grant revoked |

Transitions and limits are in [limits and abuse](../drive-gateway/limits-and-abuse.md).

## Flows

```text
First sign-in
  ledger creates account (accountId UUID) → outbox: "account.created" → control plane POST /internal/accounts
  If the control plane is cold or down, the outbox retries with backoff using Durable Object alarms.
  The reader is never kept waiting for the control plane.

Plan change (purchase, refund, admin)
  control plane → Gateway PUT /internal/readers/{rk}/plan → ledger updates plan and budgets at once

Account deletion (Settings › Account › Delete account)
  app → DELETE /v1/account {confirm: true, wipeAppData: bool}
  ledger: if wipeAppData, delete every appDataFolder shard (books in My Drive are never touched)
          → revoke Google grant (oauth2.googleapis.com/revoke) → delete sessions, grant, counters
          → outbox "account.deleted" → control plane anonymises the row and keeps the audit trail
  app: signs out; local data stays unless the reader also clears the device

Inactivity
  No session used for 180 days → ledger deletes the Google refresh token (data minimisation);
  the account and settings stay; the next sign-in asks for consent again.
```

## Rules and edge cases

- Deleting an account deletes Iqra's data about the reader, not the reader's books or reading data in their own Drive, unless they chose `wipeAppData`.
- A deleted reader who signs in again gets a new account. Abuse records keep a salted hash of the Google `sub` for 90 days, so deleting and recreating an account does not reset a suspension.
- If Google revoke fails (network), deletion continues and the revoke is retried from the outbox.
- An admin can see that an account was deleted and when, but not its content.

## Scenarios (acceptance)

1. Given a first sign-in while the control plane is down, the reader signs in normally and the control plane receives `account.created` once it is back.
2. Given *Delete account* with *Also delete synced data in my Drive*, then the appDataFolder shards are gone, the book files remain, and the Google grant no longer works.
3. Given a suspended reader who deletes and recreates their account within 90 days, then the new account starts suspended until the original end time.

## Decisions and open questions

[G7 account deletion](../../system/target-architecture.md#decisions-waiting-for-the-owner).
