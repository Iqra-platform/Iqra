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

**First sign-in while the control plane is asleep**

```mermaid
sequenceDiagram
    participant App
    participant Ledger as Reader ledger
    participant CP as Control plane
    App->>Ledger: first sign-in
    Ledger->>Ledger: create account + outbox row account.created
    Ledger-->>App: signed in (no waiting)
    Ledger->>CP: POST /internal/accounts
    CP--xLedger: no answer (cold or down)
    Note over Ledger: alarm retries after 1, 2, 4… minutes
    Ledger->>CP: POST /internal/accounts (retry)
    CP-->>Ledger: 200
    Ledger->>Ledger: delete outbox row
```

**Plan change** (purchase, refund or admin)

```mermaid
sequenceDiagram
    participant CP as Control plane
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    CP->>Worker: PUT /internal/readers/{rk}/plan (signed)
    Worker->>Ledger: set plan and plan_until
    Ledger-->>CP: 200, new budgets apply on the next request
```

**Account deletion**

```mermaid
sequenceDiagram
    actor Reader
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    participant Google as Google OAuth
    participant CP as Control plane
    Reader->>App: Delete account (+ optionally delete synced data)
    App->>Worker: DELETE /v1/account {wipeAppData}
    opt wipeAppData
        Worker->>Drive: delete appDataFolder shards (books are never touched)
    end
    Worker->>Google: revoke the refresh token
    Worker->>Ledger: delete grant, sessions, counters; outbox account.deleted
    Ledger->>CP: account.deleted (anonymise, keep audit)
    Worker-->>App: 202
    App->>App: sign out; local data stays unless the reader clears the device
```

**Inactivity:** no session used for 180 days → the ledger deletes the Google refresh token. The account stays; the next sign-in asks for consent again.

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
