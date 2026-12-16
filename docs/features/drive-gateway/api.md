# Gateway API

**Status:** Approved design; frozen as OpenAPI in `packages/contracts` at milestone M0 · **Mega feature:** [Drive Gateway](README.md) · **Base URL:** `https://api.<domain>/v1` (G2 approved) · **Last reviewed:** 10 December 2026

## Conventions

- JSON bodies, UTF-8. Every response carries `Iqra-Request-Id`; sync responses also carry `Iqra-Config-Version` so the app refetches [remote config](../platform/remote-config.md) when it changes.
- Authentication: `Authorization: Bearer <access JWT>` on every endpoint except `POST /auth/google`, `POST /auth/refresh` and the public config file.
- The app sends `Iqra-Install-Id` and `Iqra-App-Version` on every call.
- Errors use one shape:

```json
{ "error": "rate_limited", "message": "Too many sync writes", "retryAfterSec": 40, "limit": "sync.writes.perMinute" }
```

| HTTP | `error` | Meaning | App behaviour |
| --- | --- | --- | --- |
| 400 | `bad_request` | Malformed request | Report; do not retry |
| 401 | `token_expired` | JWT expired | Refresh once, retry |
| 401 | `session_revoked` | Session signed out, rotated away or over the device limit | Sign out this device; keep local data |
| 403 | `scope_required` | The reader hasn't granted the scope (Calendar) | Ask for incremental consent |
| 409 | `consent_required` | Sign-in: no Google refresh token is stored and none was returned | Retry sign-in with `prompt=consent` |
| 416 | `range_not_satisfiable` | Invalid `Range` | Report |
| 401 | `reauth_required` | Google grant invalid | Ask the reader to continue with Google |
| 403 | `account_suspended` | Suspended or blocked; body has `until` (or null) and `reasonCode` | Show the message; local reading continues |
| 403 | `csrf_failed` | Cookie request without an allowed `Origin` and `X-Iqra-Csrf: 1` | Bug; report |
| 403 | `feature_disabled` | A server kill switch is off | Show *paused for maintenance*; retry after `retryAfterSec` |
| 404 | `not_found` | Shard or file missing | Per endpoint |
| 409 | `conflict` | Shard revision moved; body has `rev` | Pull, merge, retry |
| 409 | `shard_locked` | Another write to this shard is in flight | Wait `retryAfterSec`, retry |
| 413 | `too_large` | Body over the limit | Report |
| 429 | `rate_limited` | Reader over a budget | Wait `Retry-After` |
| 502 | `google_error` | Google failed | Back off and retry |
| 503 | `busy` | Project governor is deferring this kind of work | Wait `Retry-After` |

## Auth

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /auth/google` | `{code, platform: "web"\|"android", redirectUri, appVersion}` | `{accessToken, expiresIn, refreshToken?, account: {id, email, name, picture}, plan, limits}`; on web with G3 the refresh token is a cookie |
| `POST /auth/refresh` | Android: `{refreshToken}`. Web: cookie `__Host-iqra_rt` plus `X-Iqra-Csrf: 1` ([web session security](../accounts/sign-in-and-sessions.md#web-session-security)) | `{accessToken, expiresIn: 3600, refreshToken?}`; web gets a new cookie instead of `refreshToken` |
| `POST /auth/google/scopes` | `{code, scopes: ["calendar"]}` | `{scopes}` |
| `POST /auth/signout` | — | `204`; this session revoked |
| `POST /auth/signout-all` | — | `204`; every session revoked, Google grant kept |
| `GET /me` | — | `{account, plan, state, until, devices: [{sid, platform, lastUsedAt, current}], usageToday, usageMonth, limits}` |
| `DELETE /me/devices/{sid}` | — | `204`; signs out that device |
| `DELETE /account` | `{confirm: true, wipeAppData: bool}` | `202`; see [account lifecycle](../accounts/account-lifecycle.md) |

## Sync

For reading records implement the mutation, pull, bootstrap, errors and response hints in the following contract. The original shard endpoints below apply to migration and other classes. [Reading-change contract](reading-changes.md).


Details and edge cases: [Sync API](sync-api.md).

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /sync/state` | `If-None-Match: "<revision>"` optional | `304`, or `{revision, shards: {"library.json": {rev, size}, …}}`. No Drive call |
| `GET /sync/shards/{name}` | — | Shard JSON streamed from Drive, `ETag: "<rev>"`; `404` if the shard does not exist |
| `PUT /sync/shards/{name}` | Shard JSON; `If-Match: "<rev>"` (`"0"` to create) | `{rev, revision}`; `409 conflict {rev}`; `409 shard_locked`; `413`; `429`. [Write protocol](sync-api.md#write-protocol) |
| `POST /sync/batch` | `{writes: [{name, baseRev, content}]}`, up to 10 shards, 8 MB total | `{results: [{name, status, rev?}], revision}` |

## Books

Details: [Book transfers](book-transfers.md).

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /books/uploads` | `{name, mimeType, sizeBytes, sha256, kind: "book"\|"cover"}` | `{uploadUrl, fileId?}`: a Drive resumable session URL; `429` if over the upload budget |
| `POST /books/uploads/{fileId}/complete` | `{sizeBytes}` | `{fileId}`; commits the bytes used |
| `GET /books/files/{fileId}` | `Range` optional; `?restore=1` on a new device | Bytes streamed from Drive; `206` for ranges |
| `DELETE /books/files/{fileId}` | — | `204` |
| `POST /books/picker-token` | — | Built **only if G4 option B is chosen** ([Drive Picker](book-transfers.md#drive-picker)) |

## Calendar

G5 approved. Mirrors the calls in `reminders/google-calendar.ts`, with a budget of 200 calls a day.

| Method and path | Purpose |
| --- | --- |
| `GET /calendar/calendars` | Calendars the reader can write to |
| `POST /calendar/events` · `PUT /calendar/events/{id}` · `DELETE /calendar/events/{id}` | Create, update or delete reminder events the app created |
| `GET /calendar/events?prefix=iqrar` | List the app's own reminder events |

## Public

| Path | Purpose |
| --- | --- |
| `GET /config/v1.json` | [Remote config](../platform/remote-config.md), no auth, CORS for the app origins |
| `GET /health` | `200 {ok, version}` for uptime checks |

## Internal

Called only by the control plane. Messages from the Gateway to the control plane go through the `cp-inbox` queue instead ([pipeline](../control-plane/usage-analytics.md#pipeline)). Each request is signed with an HMAC-SHA-256 over method, path, timestamp and body, using a key held as a secret on both sides. Requests older than 5 minutes are refused.

| Method and path | Purpose |
| --- | --- |
| `GET /internal/readers/{rk}` | Ledger summary: state, plan, sessions, usage today, 7 days and this month, recent events |
| `PUT /internal/readers/{rk}/plan` | `{plan, until}` |
| `PUT /internal/readers/{rk}/limits` | Per-reader overrides `{key: value}` with `reason` |
| `POST /internal/readers/{rk}/state` | `{state: "active"\|"suspended"\|"blocked", until?, reason}` |
| `POST /internal/readers/{rk}/sessions/revoke` | Sign out every device |
| `GET /internal/readers/{rk}/export` | `LedgerExportV1` ([state store contract](state-store-contract.md#export-and-portability-of-data)) |
| `PUT /internal/readers/{rk}/usage-seed` | `{days: [{day, driveUnits, downBytes, …}]}`: rebuild 7-day and monthly windows after a lost ledger |
| `PUT /internal/switches` | Server kill switches and the limits object |

**Dev-only endpoints** (refused unless `env.DEV_TOOLS = true`, which is never set in production): `POST /internal/dev/session` (a session for a synthetic `rk` backed by a fake Drive, for load tests), `POST /internal/dev/readers/{rk}/alarm` (run the alarm now).
