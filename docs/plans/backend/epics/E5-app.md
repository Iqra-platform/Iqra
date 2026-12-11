# E5 App integration (this repo)

[Master plan](../README.md) · Follows this repo's [working agreements](../../../../AGENTS.md): Angular code and unit tests in `app/src/app`, browser scenarios in `app/e2e`, Arabic/RTL and offline behaviour preserved.

**E5.1 can start now.** E5.2–E5.6 may develop against the contract mock server (`npm run mock -w contracts` in iqra-backend), but merge only after **M1**, behind the flag `gateway.enabled` (remote config, default off).

---

## E5.1 Remote config on Android (G6)

**Effort** 3 · **Type** feature · **Depends on** — · **Owner approval:** the Cloudflare header change is a production web Worker change

**Purpose.** Android doesn't fetch remote config today ([delivery today](../../../features/platform/remote-config.md#delivery-today)). G6 approved serving it from the production web Worker.

**Scope:**

- **New config variable** `IQRA_CONFIG_ORIGIN` (build-time, per environment) in the [configuration layer](../../../operations.md). Web leaves it empty (same origin); Android points at the production (or Dev) web origin.
- **`core/remote-config.ts`** fetches `${IQRA_CONFIG_ORIGIN}/config/v1.json`.
- **`app/public/_headers`** for `/config/*`: `Access-Control-Allow-Origin: https://localhost` (the Capacitor origin), `Vary: Origin`, keeping `Cache-Control: no-cache`.
- **Android build workflow** passes the variable.

**Touches:** `app/src/app/core/remote-config.ts` (+ spec), `app/public/_headers`, the env config files, the Android workflow, [remote config](../../../features/platform/remote-config.md), [operations](../../../operations.md).

**Tests:** unit tests for the origin join and the fallback to the bundled defaults when the fetch fails; an existing `remote-config.spec.ts` case for Android.

**Manual review:**

1. Install the Dev APK.
2. Change a harmless value in Dev's `config/v1.json`, for example `sync.poll.idleSec`.
3. Reopen the app after 15 minutes.
4. The value is applied: check `remoteConfig` in device prefs through Settings › About › diagnostics, or a debug log line.

**Done when:** the owner confirms on the Dev APK. The production header change is applied only after approval.

---

## E5.2 Gateway client and sign-in

**Effort** 7 · **Type** feature · **Depends on** M1 (E1), E1.5 finding

**Scope:**

- **A `GatewayApi` service:**
  - base URL from config;
  - JWT kept in memory;
  - one automatic refresh on `401 token_expired`;
  - `X-Iqra-Csrf` and credentials on web;
  - `Iqra-Install-Id` and `Iqra-App-Version` headers;
  - error mapping to the [API errors](../../../features/drive-gateway/api.md#conventions).
- **Web sign-in:** the GIS code client (`initCodeClient`, `ux_mode: popup`, PKCE) → `POST /auth/google`.
- **Android:** the flow chosen in E1.5.
- **Sign-out and device list** in Settings › Account.

**Touches:** `app/src/app/auth/*` (new `gateway-auth.service.ts`; existing services kept behind the flag), `app/src/app/core/gateway-api.ts`, `settings/account.section.ts`.

**Tests:**

- Unit: the refresh-once logic, and the error mapping.
- e2e against the mock server: sign in, refresh, signed out by another device.

**Manual review:** on the Dev app with `gateway.enabled`, sign in and confirm in DevTools that no Google token appears in storage or network. Sign out another device from Settings.

---

## E5.3 Sync transport on the Gateway

For reading changes replace the shard push in this card with a persistent outbox, settle and undo timers, hints, fallback polling, bootstrap and crash-safe cursor application. Verify with two installs. [Reading-change contract](../../../features/drive-gateway/reading-changes.md).


**Effort** 7 · **Type** feature · **Depends on** M1 (E3)

**Scope:**

- **A `GatewaySyncTransport`** implementing what `sync-engine.ts` needs:
  - state check with `If-None-Match`;
  - shard read;
  - `PUT` with `If-Match`;
  - batch.
- **Response handling:**
  - `409 conflict` → pull, merge (`merge.ts`), retry;
  - `409 shard_locked` → retry after;
  - clear dirty flags only after `200`.
- **The existing sync policy** (debounces, budgets) is unchanged.
- **`sync-core`:** the app's `merge.ts` and `shards.ts` move into `packages/sync-core`, consumed by both repos. Pin the version, and keep the tests in both.

**Touches:** `app/src/app/sync/*` (new transport and its wiring; `google-drive.ts` stays for the old path until E5.6), `sync-engine.spec.ts` (transport-agnostic cases).

**Tests:** the existing engine specs on the new transport; a two-device conflict e2e on the mock; offline for days, then back.

**Manual review:** [sync scenario 2](../../../features/drive-gateway/sync-api.md#scenarios-acceptance) on two Dev devices.

---

## E5.4 Books through the Gateway; import without a token (G4 option D)

**Effort** 5 · **Type** feature · **Depends on** M1 (E4)

**Scope:**

- **`upload-queue.ts`** uses `POST /books/uploads`, sends chunks to the `uploadUrl`, then calls `complete`.
- **Downloads** use `GET /books/files/{id}` with `Range` resume and `?restore=1` on a new device.
- **The web "Import from Google Drive"** is hidden while `gateway.enabled` is on, unless the owner picks G4 option B. Device import (file input, or Android's system picker, which lists Drive) stays.

**Touches:** `app/src/app/books/*` (upload queue, downloader, import menu), `app/e2e/books-*.spec.ts`.

**Tests:** resume after a drop, restore allowance, and the `429` reset time shown.

**Manual review:** on the Dev APK, import a book from Drive through the system picker. It uploads to the reader's Iqra folder and opens on a second device.

---

## E5.5 Calendar through the Gateway

**Effort** 3 · **Type** feature · **Depends on** M1 (E4.3)

**Scope:** `reminders/google-calendar.ts` calls `/v1/calendar/*`; enabling reminders uses `POST /auth/google/scopes`.

**Manual review:** turn reminders on and off on Dev; the event appears and disappears in Google Calendar.

---

## E5.6 Limit and state messages; remove direct Google tokens

**Effort** 5 · **Type** feature · **Depends on** E5.2–E5.5

**Scope:**

- **Messages, in Arabic and English, RTL-checked**, for:
  - `429` (what is limited and when it resets);
  - `403 account_suspended` (end date);
  - `403 feature_disabled`;
  - `503 busy`;
  - `reauth_required`.

  Local reading always continues.
- **After owner acceptance on Dev:**
  - remove the Google token code paths (`GoogleDrive` direct calls, GIS token client, Calendar token use);
  - keep the [sign-out › clear device](../../../features/settings/README.md) behaviour.

**Touches:** `app/src/app/core/i18n/*`, the affected components, and removal of `sync/google-drive.ts` and its token-based auth services.

**Tests:** e2e for each message in both languages; a bundle check that no `drive.googleapis.com` call remains.

**Done when:** **M4** prerequisite. The owner confirms that every message reads well in Arabic.
