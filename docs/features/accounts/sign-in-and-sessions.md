# Sign-in through the Gateway and Iqra sessions

**Status:** Approved design (G2, G3 approved 10 December 2026); not built · **Mega feature:** [Accounts](README.md) · **Last reviewed:** 10 December 2026

## Summary

The app gets a Google **authorization code**, never a Google token. The Gateway exchanges it with the client secret, keeps the refresh token encrypted in the reader ledger, and gives the device an **Iqra session**: a 60-minute access JWT and a rotating refresh token bound to that install.

## Scope

In: web and Android sign-in, session refresh, sign-out of one device or all, additional scopes. Out: the admin console's own login (Cloudflare Access).

## Data model

| Item | Where | Fields |
| --- | --- | --- |
| Access JWT | Device memory only | `sub` account ID, `rk` ledger routing key, `sid` session ID, `iid` install ID, `plan`, `iat`, `exp` (60 min), `kid`. Signed with Ed25519; private key in a Worker secret, rotated by `kid` |
| Refresh token | Web: cookie `__Host-iqra_rt` on `api.<domain>`, `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=5184000` ([web session security](#web-session-security)). Android: Android Keystore-backed secure storage | Opaque: `<rk>.<sid>.<256-bit random>`. The prefix routes to the ledger without a lookup |
| Session row | Ledger `sessions` | See [reader ledger › sessions](../drive-gateway/reader-ledger.md#schema) |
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
    Worker-->>App: Iqra access JWT (60 min) + Iqra refresh token
    Note over App: The app never sees a Google token
```

**Android sign-in** is the same, except that the first two steps use Google's native authorization, which returns a `serverAuthCode`. The PoC checks that no Google access token reaches the phone this way; if one does, Android uses a Custom Tab with the web client instead.

**Refresh** (about every 55 minutes while the app is in use)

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

## Web session security

G3 is approved: the refresh token lives in an `HttpOnly` cookie, never in JavaScript.

| Control | Rule |
| --- | --- |
| Cookie | `__Host-iqra_rt`, set only by `api.<domain>`: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, no `Domain`. `app.` and `api.` are the same site, so it travels on the app's own calls |
| Access JWT | Kept in memory only; lost on reload, then obtained again through `POST /auth/refresh` |
| CORS | `Access-Control-Allow-Origin` is exactly `https://app.<domain>` (plus the Dev and preview origins listed in config), with `Allow-Credentials: true`. No wildcard |
| CSRF | Every cookie-authenticated endpoint (`/auth/refresh`, `/auth/signout`, `/auth/signout-all`) requires both an `Origin` header in the allowlist and the custom header `X-Iqra-Csrf: 1`. The custom header forces a CORS preflight, so another site's form cannot send it. Otherwise `403 csrf_failed` |
| Other endpoints | Use `Authorization: Bearer`, never the cookie, so they are not exposed to CSRF |
| Sign-out | Clears the cookie (`Max-Age=0`) and revokes the session |
| Android | Same endpoints with the refresh token in the body (`{refreshToken}`); no cookie, no CSRF header needed |

## Rules and edge cases

- **Immediate revocation despite a 60-minute JWT:** every Gateway request reaches the reader's ledger, which checks that the `sid` is live and the account state allows the request. Sign-out, device removal, a block or token reuse therefore takes effect on the next request, not when the JWT expires.

- **Offline:** an expired JWT does not stop local use. The app refreshes when back online and syncs afterwards.
- **Token reuse:** presenting the previous, already-rotated refresh token revokes that session (theft signal). An event is logged.
- **Refresh race:** two refreshes from the same install within 10 seconds of a rotation (for example, two tabs) get the already-rotated pair instead of a reuse verdict. The pair is held in the ledger's memory only, for 10 seconds. From another install it is reuse.
- **Device limit:** 5 active sessions. A sixth sign-in signs out the least recently used session and tells the reader which device was signed out. Free and subscriber plans share this limit.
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
4. Given six devices, when the sixth signs in, then the least recently used device is signed out and its next request returns `401 session_revoked`.
5. Given the reader removed Iqra from their Google account, when the app next syncs, then it shows *Continue with Google* and loses no local data.
6. Given a suspended reader, when they sign in, then the app opens, shows the suspension message, and local reading works.
7. Given a page on another site that posts to `/auth/refresh` with the reader's cookie, then the Gateway answers `403 csrf_failed` and issues no token.
8. Given a signed-out device whose JWT has 50 minutes left, when it calls `/sync/state`, then it gets `401 session_revoked`.

## Configuration

Server: `session.accessTtlSec` 3600, `cors.appOrigins`, `session.idleDays` 60, `session.maxDevices` 5, `scopes.signIn`, `scopes.calendar`. Per-reader overrides allowed for `session.maxDevices`.

## Code and tests

To be written in [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`gateway/src/auth/`) and in the app (`auth/`). The proof of concept covers scenarios 1–3 and the Android token check.

## Decisions and open questions

- G2 (buy a domain) and G3 (cookie with CSRF protection) are approved ([decisions](../../system/target-architecture.md#decisions)).
