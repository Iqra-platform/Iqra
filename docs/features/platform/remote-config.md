# Remote configuration across platforms

Reading-sync timers and polling use bounded app config. Checkpoint schedule, journal retention and admission limits use server config. [Reading-change contract](../drive-gateway/reading-changes.md).


**Status:** Live on web (1.11.5-dev, 9 December 2026). Android does not fetch it yet: see [delivery today](#delivery-today). [G6](../../system/target-architecture.md#decisions) (production web Worker with CORS) is approved and scheduled as task E5.1 in the [plan](../../plans/backend/epics/E5-app.md).
**Mega feature:** [Platform](README.md) · **Code:** `app/src/app/core/remote-config.ts`, `app/public/config/v1.json`, `app/public/_headers` · **Tests:** `core/remote-config.spec.ts`

## Requirements

Change Iqra's behaviour on web, Android and a future desktop app **without an app release**. This covers:

- sync timings and limits;
- kill switches;
- feature flags.

Kill switches must reach running apps quickly. The app must never stall or misbehave when the file is missing, stale or wrong.

## Design

- **One URL for every platform:** `https://<app domain>/config/v1.json`.
  - The Android app bundles its web code. It calls this absolute URL over the network, so installed apps read the newest file without an update.
  - A future desktop app uses the same URL.
- **Hosting.** The file is a static asset deployed with the web app from this repository (`app/public/config/v1.json`).
  - Changing it means a reviewed commit and a deploy, which takes a few minutes and needs no app store.
  - Static asset requests are free and unlimited on Cloudflare, so frequent checks cost nothing.
- **Caching.** An `app/public/_headers` rule serves `/config/*` with `Cache-Control: no-cache`, and an `ETag`.
  - The app revalidates on every check. An unchanged file returns `304` with no body.
  - A deploy replaces the asset immediately, so CDN caching adds no delay.
- **Contents.** A versioned JSON document. An illustrative example follows. The real file holds only values that differ from the bundled defaults.

```json
{
  "schema": 1,
  "version": "2026-12-09.1",
  "values": {
    "sync.enabled": true,
    "sync.class.annotations.maxWaitSec": 600,
    "sync.manual.perHour": 6
  },
  "rules": [
    { "platform": "android", "maxAppVersion": "1.11.9", "values": { "sync.class.annotations.maxWaitSec": 1200 } }
  ]
}
```

- **Targeting.** `rules` apply in order on top of `values`. They can match `platform` (`web`, `android`, `desktop`) and `minAppVersion` or `maxAppVersion`. This allows switching off a feature only in a broken release.
- **Validation.**
  - The app ignores unknown keys and keys of the wrong type.
  - It clamps every number to the safe range compiled into that release; see the parameter table in the [sync policy](../sync/sync-policy.md#remote-configurable-parameters).
  - A file that fails to parse is ignored as a whole.
  - HTTPS from Iqra's own domain is the integrity guarantee. Signing the file is unnecessary while it only tunes behaviour within safe bounds.

## Delivery today

**No credentials are involved.** The config file is public and read-only: it holds only tuning values and switches, never secrets, so anyone may read it and nobody needs access to Cloudflare to fetch it.

| Platform | How the app reaches the file | Works today? |
| --- | --- | --- |
| **Web** | The file is part of the web app's static assets (`app/public/config/v1.json`). Cloudflare Workers Builds deploys it with every build of `main` (production) and `develop` (Dev preview). The app fetches the relative URL `/config/v1.json`, which is the same site it was loaded from. Cloudflare serves it with `Cache-Control: no-cache`, so every check revalidates. On the Dev preview the browser is already through Cloudflare Access, so the same request passes. | **Yes** |
| **Android** | The app's web code is bundled inside the APK and runs from `https://localhost`, so a relative URL would read the copy bundled in the APK, which never changes. The code therefore needs an absolute URL. It builds one from the build variable `IQRA_ANDROID_ORIGIN`, and that variable is not set in either GitHub environment. With no origin, `configUrl()` returns `null`, and Android runs on the defaults compiled into the release. | **No.** Kill switches do not reach Android yet |

**Proposed fix (G6, needs approval).** Fetch the production file from Android too:

1. Add a build variable `IQRA_CONFIG_ORIGIN` = the production web origin, used by `configUrl()` on native builds. Dev APKs read production config as well, because the Dev preview is behind Cloudflare Access, which an app cannot pass.
2. Add `Access-Control-Allow-Origin: https://localhost` to the `/config/*` rule in `app/public/_headers`, so the Android WebView may read the response.
3. When the Gateway is live, the file moves to `https://api.<domain>/config/v1.json` and the Gateway also returns the current config version on every sync response.

Rejected options: R2 (another upload step and a public bucket to manage), and Firebase Remote Config (a Google SDK and a second config system).

## When the app fetches it

| Moment | Behaviour |
|---|---|
| App start | Apply last-known-good at once, then fetch in the background with a 3 s timeout. Startup never waits for the network. |
| Every 15 minutes while open and visible | Revalidate (normally a `304`) |
| Returning to the app after 15 minutes or more | Revalidate |
| A sync response carries a newer config version (once the Gateway exists) | Fetch now, so kill switches apply within one sync pass |

The fetch interval is itself a config value, clamped between 5 and 60 minutes.

## Fallbacks

| Situation | Behaviour |
|---|---|
| First run, offline | Bundled defaults |
| Offline, or Cloudflare unreachable | Last-known-good from the device preference `remoteConfig` (`localStorage`) |
| File invalid | Keep last-known-good; record the failure in local diagnostics |
| A value outside its safe range | Clamped to the range |

Last-known-good is stored with its `version` and fetch time. It never expires: a stale-but-valid config is safer than the defaults, because it may hold a kill switch.

## How fast changes reach readers

| Mechanism | Worst-case delay |
|---|---|
| Deploy of the file | A few minutes (CI build and Cloudflare deploy) |
| Running app, visible | ≤ 15 min, or one sync pass once the Gateway carries the version |
| App in the background | Applied at the next return or start |
| Gateway-side switches (pause uploads, block a reader, change server budgets) | **Immediate**: enforced on the server, independent of app config |

The real emergency brake is the Gateway: it enforces server-side kill switches on the next request. App config tunes honest clients. Server switches stop everything.

## Changes and audit

- The file changes only through a reviewed commit to `develop` or `main`. Git history is the audit log.
- The admin console's server-side switches are recorded in the control-plane audit log.
- A unit test (`remote-config.spec.ts`) validates the deployed file against the schema and the safe ranges, so CI fails before a bad file can deploy.
