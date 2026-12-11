# E1 Auth and sessions (Lane A)

**After M0.** It can run in parallel with E2–E4, which use `FakeLedger` until E2.1 lands. [Master plan](../README.md)

Main specs: [Sign-in and sessions](../../../features/accounts/sign-in-and-sessions.md), [Reader ledger › schema](../../../features/drive-gateway/reader-ledger.md#schema), [Gateway API › auth](../../../features/drive-gateway/api.md#auth), [Drive Gateway ADR › refresh tokens](../../../system/decisions/adr-drive-gateway.md#google-refresh-tokens).

---

## E1.1 Google code exchange and the encrypted grant

**Effort** 6 · **Type** feature · **Depends on** E0.3, E2.1 for the real ledger (until then `FakeLedger`)

**Purpose.** The Gateway, not the app, redeems Google's authorization code and keeps the refresh token encrypted, so no Google token reaches a device.

**Scope:**

- `POST /v1/auth/google`:
  - validate `{code, platform, redirectUri, appVersion, codeVerifier}`;
  - exchange the code with the client secret;
  - verify the `id_token` (issuer, audience, expiry, signature from Google's JWKS, cached);
  - derive `rk` = HMAC(`ROUTING_SECRET`, sub), 22 characters;
  - `LedgerClient.signIn`.
- Grant storage: AES-256-GCM with a random 12-byte nonce; `key_version`; `access_enc` cached.
- `googleAccessToken()`: refresh 5 minutes before expiry; `invalid_grant` sets `status = invalid`.
- First sign-in writes the outbox message `account.created`, with `installHash` and `netHash` as salted hashes.
- The device sends `prompt=consent` only when the ledger has no refresh token: the Gateway answers `409 consent_required` and the app retries with consent.

**Out of scope:** sessions and JWTs (E1.2), cookies (E1.3).

**Touches:** `src/http/auth/google.ts`, `src/core/auth/*`, `src/adapters/google/oauth.ts`, `src/adapters/cloudflare/ledger/auth.repo.ts`, tests.

**Errors:**

| Status | Error | When |
| --- | --- | --- |
| 400 | `bad_request` | Missing field, or an unknown `redirectUri` |
| 401 | `reauth_required` | Google refused the code |
| 409 | `consent_required` | No refresh token stored and none returned |
| 502 | `google_error` | Google failed |

**Edge cases:**

- Two devices signing in at once: the ledger serialises them, and one grant is stored.
- An email change updates `email`.
- `scopes` are stored exactly as granted.

**Tests:**

- Unit: rk derivation vectors; encryption round trip and a wrong-key failure; id_token checks (bad audience, bad issuer, expired).
- Contract cases: `signIn` creates and updates.
- Integration: the full flow against a stubbed Google token endpoint.

**Manual review:**

1. On Dev, sign in with a test account in the browser.
2. In DevTools, confirm no response contains `ya29.` or `1//`.
3. `GET /internal/readers/{rk}` shows `grant.status = ok`.

**Done when:** scenarios 1 and 5 of the [sessions page](../../../features/accounts/sign-in-and-sessions.md#scenarios-acceptance) pass on Dev.

---

## E1.2 Iqra sessions: JWT, refresh rotation, device limit

**Effort** 6 · **Type** feature · **Depends on** E1.1 (in parallel against the fake)

**Purpose.** Give devices short-lived Iqra credentials whose theft is detectable and whose revocation is immediate.

**Scope:**

- **Ed25519 JWT** with claims `sub, rk, sid, iid, plan, iat, exp(3600), kid`; key rotation by `kid`; 60 s skew.
- **Refresh token** `<rk>.<sid>.<32 random bytes base64url>`. The ledger stores the SHA-256 only, rotates on every use, and keeps `prev_refresh_hash`.
- **Reuse** of the previous token revokes the session (`token_reuse`) and writes an outbox message.
- **Device limit** `session.maxDevices` (override-aware): the least recently used session is revoked with `device_limit`.
- **Idle expiry:** 60 days.
- `authorize(sid)` inside every ledger command (with E2.1).

**Touches:** `src/core/sessions/*`, `src/http/auth/refresh.ts`, `src/http/middleware/jwt.ts`, `adapters/cloudflare/ledger/sessions.repo.ts`.

**Errors:** `401 token_expired` (the app refreshes once), `401 session_revoked`.

**Edge cases:**

- Two refreshes racing from one device: the second presents the old token. Within 10 seconds of a rotation, from the same `install_id`, answer with the already-rotated pair instead of treating it as reuse. Keep that pair in memory only.
- Clock skew.
- A revoked session's JWT is refused at once.

**Tests:**

- Unit: rotation, reuse detection, the race window, device-limit choice, idle expiry.
- Contract cases for `refresh`.
- Scenario tests 2, 3, 4 and 8 from the [sessions page](../../../features/accounts/sign-in-and-sessions.md#scenarios-acceptance).

**Manual review:**

1. Sign in on two browsers.
2. Copy browser A's refresh cookie value into a script; refresh in A, then use the copy: the script gets `401`, and A is signed out at its next request.

**Done when:** those scenarios pass on Dev.

---

## E1.3 Web cookie, CORS and CSRF (G3)

**Effort** 3 · **Type** feature · **Depends on** E1.2

**Purpose.** Keep the web refresh token out of JavaScript, safely.

**Scope:**

- The `__Host-iqra_rt` cookie attributes;
- a CORS allowlist from `cors.appOrigins`;
- `Origin` plus `X-Iqra-Csrf: 1` checks on cookie endpoints;
- `403 csrf_failed`;
- cookie clearing on sign-out.

Rules: [web session security](../../../features/accounts/sign-in-and-sessions.md#web-session-security).

**Touches:** `src/http/middleware/cors.ts`, `src/http/middleware/csrf.ts`, `src/http/auth/*` (cookie helpers only).

**Tests:**

- A preflight for an allowed origin passes and an unknown origin is refused.
- A cookie request without the header gets `403`.
- `Set-Cookie` attributes are exact.
- Scenario 7.

**Manual review:** from a page on another origin, `fetch('https://api-dev…/v1/auth/refresh', {method: 'POST', credentials: 'include'})` fails, and no `Set-Cookie` is returned.

---

## E1.4 Sign-out, `/me`, devices

**Effort** 3 · **Type** feature · **Depends on** E1.2

**Scope:**

- `POST /auth/signout` and `/auth/signout-all`;
- `GET /me` (with `usageToday`, `usageMonth` and `limits` once E2.2 lands; zeros before);
- `DELETE /me/devices/{sid}`.

Spec: [API › auth](../../../features/drive-gateway/api.md#auth).

**Tests:**

- Sign-out of one device leaves others working.
- `signout-all` keeps the Google grant.
- Removing the current device from `/me/devices` behaves like sign-out.

**Manual review:** sign in on two browsers, remove one from the other's `/me` device list, and confirm it is signed out at its next call.

---

## E1.5 Android sign-in check (PoC)

**Effort** 4 · **Type** spike · **Depends on** E1.1 · **Repo** both

**Purpose.** Decide between native authorization and a Custom Tab ([ADR decision 6](../../../system/decisions/adr-drive-gateway.md#decisions-approved-9-december-2026)).

**Scope:**

- A minimal Dev build that requests a `serverAuthCode` through the native API.
- Inspect whether any Google access token reaches the device, through logcat, the plugin's return values and app storage.
- If one does, implement the Custom Tab flow with the web client and an app-link redirect.

**Output:** a short finding in [sign-in and sessions](../../../features/accounts/sign-in-and-sessions.md), and the chosen flow implemented in E5.2.

**Done when:** the owner has the finding with evidence (screenshots or logs, with tokens redacted).
