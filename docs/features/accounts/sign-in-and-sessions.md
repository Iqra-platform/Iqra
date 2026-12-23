# Sign-in through the Gateway and Iqra sessions

**Status:** Proposed · **Mega feature:** [Accounts](README.md) · **Last reviewed:** 9 December 2026

## Summary

The app gets a Google **authorization code**, never a Google token. The Gateway exchanges it with the client secret, keeps the refresh token encrypted in the reader ledger, and gives the device an **Iqra session**: a 15-minute access JWT and a rotating refresh token bound to that install.

## Scope

In: web and Android sign-in, session refresh, sign-out of one device or all, additional scopes. Out: the admin console's own login (Cloudflare Access).

## Data model

| Item | Where | Fields |
| --- | --- | --- |
| Access JWT | Device memory only | `sub` account ID, `rk` ledger routing key, `sid` session ID, `iid` install ID, `plan`, `iat`, `exp` (15 min), `kid`. Signed with Ed25519; private key in a Worker secret, rotated by `kid` |
| Refresh token | Web: `HttpOnly; Secure; SameSite=Strict` cookie on `api.<domain>` (needs G2) or IndexedDB (fallback). Android: Android Keystore-backed secure storage | Opaque: `<rk>.<sid>.<256-bit random>`. The prefix routes to the ledger without a lookup |
| Session row | Ledger `sessions` | See [reader ledger › sessions](../drive-gateway/reader-ledger.md#sessions-one-row-per-signed-in-device) |
| Google grant | Ledger `google_grant` | Refresh token encrypted with AES-GCM (key in a Worker secret, versioned), granted scopes, cached access token and expiry, `state` (`ok`, `invalid`) |

`installId` is the app's existing `DEVICE_ID`.

## Interfaces and APIs

See [Gateway API › auth](../drive-gateway/api.md#auth). Summary: `POST /v1/auth/google`, `POST /v1/auth/refresh`, `POST /v1/auth/signout`, `POST /v1/auth/signout-all`, `GET /v1/me`, `POST /v1/auth/google/scopes`.

## Flows

**Web sign-in**

```mermaid
sequenceDiagram
    actor Reader
    participant App
    participant Google
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    Reader->>App: Continue with Google
    App->>Google: consent popup (Iqra web client, offline access)
    Google-->>App: one-time code (no token)
    App->>Worker: POST /v1/auth/google {code, installId}
    Worker->>Google: code + client secret
    Google-->>Worker: access token, refresh token, id_token (sub)
    Worker->>Ledger: open ledger for rk(sub)
    Ledger->>Ledger: save encrypted refresh token, create session
    Ledger-->>Worker: accountId, session
    Worker-->>App: Iqra access JWT (15 min) + Iqra refresh token
    Note over App: The app never sees a Google token
```

**Android sign-in** is the same, except that the first two steps use Google's native authorization, which returns a `serverAuthCode`. The PoC checks that no Google access token reaches the phone this way; if one does, Android uses a Custom Tab with the web client instead.

**Refresh** (about every 14 minutes while the app is in use)

```mermaid
sequenceDiagram
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    App->>Worker: POST /v1/auth/refresh {refresh token}
    Worker->>Ledger: rk from the token prefix
    alt token matches the current hash
        Ledger->>Ledger: rotate: new token, old one becomes prev_refresh_hash
        Ledger-->>Worker: ok
        Worker-->>App: new JWT + new refresh token
    else token matches prev_refresh_hash (it was copied)
        Ledger->>Ledger: revoke the session, event token_reuse
        Worker-->>App: 401 session_revoked
    end
```

## Rules and edge cases

- **Offline:** an expired JWT does not stop local use. The app refreshes when back online and syncs afterwards.
- **Token reuse:** presenting the previous, already-rotated refresh token revokes that session (theft signal). An event is logged.
- **Device limit:** `5` active sessions on Free and `10` on Subscriber by default (`session.maxDevices`, range `1–20`). Signing in past the cap signs out the least recently used session; that device receives `401 session_revoked` on its next request and keeps local books and notes.
- **Idle expiry:** a session unused for 60 days expires. No absolute limit while in use.
- **Google grant invalid** (`invalid_grant`: the reader removed Iqra in their Google account, or the token expired unused): the ledger marks the grant `invalid`; Drive calls answer `401 reauth_required`; the app asks the reader to continue with Google again and keeps all local data.
- **Blocked or suspended reader:** sign-in still succeeds so the app can explain; Drive endpoints answer `403 account_suspended` with the end time, if any.
- **Two devices signing in at once:** the ledger is single-threaded per reader, so the grant is stored once and both sessions are created.
- **Scopes:** sign-in asks only for `drive.file` and `drive.appdata`. Calendar is requested later, when the reader turns Calendar reminders on, through `POST /v1/auth/google/scopes` (incremental consent, the same code exchange).
- **Clock skew:** JWT checks allow 60 seconds of skew.

## Scenarios (acceptance)

1. Given a new reader, when they sign in on web, then the ledger holds an encrypted refresh token, the browser receives no Google token, and `GET /v1/me` returns their account.
2. Given a signed-in device, when the JWT expires, then the app refreshes once and retries the request without the reader noticing.
3. Given a stolen refresh token used after the real device refreshed, then that session is revoked and the real device is asked to sign in again.
4. Given a plan at its `session.maxDevices` ceiling (`5` Free / `10` Subscriber by default), when an additional device signs in, then the least recently used device is signed out and its next request returns `401 session_revoked`.
5. Given the reader removed Iqra from their Google account, when the app next syncs, then it shows *Continue with Google* and loses no local data.
6. Given a suspended reader, when they sign in, then the app opens, shows the suspension message, and local reading works.

## Configuration

Server: `session.accessTtlSec` `3600` (confirmed by owner 23 December 2026 to match `packages/contracts/limits.ts`), `session.idleDays` 60, `session.maxDevices` `5` Free / `10` Subscriber (range `1–20`), `scopes.signIn`, `scopes.calendar`. Per-reader overrides allowed for `session.maxDevices`.

## Code and tests

To be written in [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`gateway/src/auth/`) and in the app (`auth/`). The proof of concept covers scenarios 1–3 and the Android token check.

## Decisions and open questions

- [G2 domain](../../system/target-architecture.md#decisions-waiting-for-the-owner) and [G3 web refresh-token storage](../../system/target-architecture.md#decisions-waiting-for-the-owner).

### Sync v2 device continuity (S5)

The protected Dev Gateway session caches the verified `/v1/me` plan, effective device/socket caps, global live switch and signed-in device list in memory. Settings › Sync and account shows the active sessions reported by the Gateway. An explicit `401 session_revoked` invalidates the Iqra session, pauses Gateway sync and keeps local data and Google sign-in. The account section shows the last known active-device cap and a bilingual Reconnect action. Reconnect obtains a fresh Iqra session and resumes sync. Free retains automatic sync and five active installs by default. Subscriber defaults to ten. The regular sync scheduler does not consult the live socket entitlement. Verify with synthetic Dev accounts after S5.1 deployment and after S4 migration acceptance.
