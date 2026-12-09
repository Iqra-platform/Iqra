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
| Session row | Ledger `sessions` | `sid`, `install_id`, `platform`, `app_version`, `refresh_hash` (SHA-256), `family_id`, `created_at`, `last_used_at`, `expires_at`, `revoked_at`, `revoke_reason` |
| Google grant | Ledger `google_grant` | Refresh token encrypted with AES-GCM (key in a Worker secret, versioned), granted scopes, cached access token and expiry, `state` (`ok`, `invalid`) |

`installId` is the app's existing `DEVICE_ID`.

## Interfaces and APIs

See [Gateway API › auth](../drive-gateway/api.md#auth). Summary: `POST /v1/auth/google`, `POST /v1/auth/refresh`, `POST /v1/auth/signout`, `POST /v1/auth/signout-all`, `GET /v1/me`, `POST /v1/auth/google/scopes`.

## Flows

```text
Web sign-in
  app ── Google Identity Services code client (popup, redirect_uri=postmessage, access_type=offline) ──▶ Google consent
  Google ── code ──▶ app ── POST /v1/auth/google {code, installId, platform, appVersion} ──▶ Worker
  Worker ── code + client secret ──▶ oauth2.googleapis.com/token ──▶ {access, refresh, id_token}
  Worker ── verify id_token (aud, iss, exp) → google sub ──▶ ledger idFromName(sub)
  ledger: first time? create account (outbox → control plane) · store grant · create session (device limit)
  Worker ──▶ app: {accessJwt, expiresIn, refreshToken | Set-Cookie, account, plan}

Android sign-in
  app ── Google AuthorizationClient.requestOfflineAccess(webClientId) ──▶ serverAuthCode ──▶ same POST
  PoC check: if the native API also returns a Google access token to the device, Android signs in
  through a Custom Tab with the Web client instead, so no token reaches the device.

Refresh (every ~14 minutes while in use, or on 401 token_expired)
  app ── POST /v1/auth/refresh {refreshToken, installId} ──▶ ledger
  ledger: hash matches the current token of the family? → rotate, new JWT
          matches an older token of the family (reuse) → revoke the whole family, 401 session_revoked
```

## Rules and edge cases

- **Offline:** an expired JWT does not stop local use. The app refreshes when back online and syncs afterwards.
- **Token reuse:** presenting an already-rotated refresh token revokes that session family (theft signal). An event is logged.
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
3. Given a stolen refresh token used after the real device refreshed, then both sessions of that family are revoked and the real device is asked to sign in again.
4. Given six devices, when the sixth signs in, then the least recently used device is signed out and its next request returns `401 session_revoked`.
5. Given the reader removed Iqra from their Google account, when the app next syncs, then it shows *Continue with Google* and loses no local data.
6. Given a suspended reader, when they sign in, then the app opens, shows the suspension message, and local reading works.

## Configuration

Server: `session.accessTtlSec` 900, `session.idleDays` 60, `session.maxDevices` 5, `scopes.signIn`, `scopes.calendar`. Per-reader overrides allowed for `session.maxDevices`.

## Code and tests

To be written in [iqra-backend](https://github.com/Iqra-platform/iqra-backend) (`gateway/src/auth/`) and in the app (`auth/`). The proof of concept covers scenarios 1–3 and the Android token check.

## Decisions and open questions

- [G2 domain](../../system/target-architecture.md#decisions-waiting-for-the-owner) and [G3 web refresh-token storage](../../system/target-architecture.md#decisions-waiting-for-the-owner).
