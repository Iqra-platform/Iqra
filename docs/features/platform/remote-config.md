# Remote configuration across platforms

**Status:** Live on web. Android client URL, static asset CORS and Gateway version-hint handling implemented in Sync v2 S2 for `develop`; public production CORS rollout and native-device acceptance remain pending. See [delivery today](#delivery-today).
**Mega feature:** [Platform](README.md) · **Code:** `app/src/app/core/remote-config.ts`, `app/src/environments/deployment.ts`, `app/src/app/sync/gateway-drive.ts`, `app/public/config/v1.json`, `app/public/_headers` · **Tests:** `core/remote-config.spec.ts`, `sync/gateway-drive.spec.ts`

## Requirements

Change Iqra's behaviour on web, Android and a future desktop app **without an app release**. This covers:

- sync timings and limits;
- kill switches;
- feature flags.

Kill switches must reach running apps quickly. The app must never stall or misbehave when the file is missing, stale or wrong.

## Design

- **Config delivery.** Web reads the same-origin relative URL `/config/v1.json`. Android builds use the public production web origin over HTTPS, so installed apps can fetch new values without an app update. The configuration origin is independent of APK distribution.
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
| **Android** | The installed WebView runs at `https://localhost` (Capacitor default). `configUrl()` uses `IQRA_CONFIG_ORIGIN` if configured, otherwise `https://iqra.ibrahim0diab.workers.dev/config/v1.json`. Both Dev and release APKs use the public origin; the protected Dev web preview is unsuitable for native anonymous fetches. The native request omits credentials and rejects redirects. | Client implemented; public CORS rollout and installed-device verification pending |

**Decision G6 (S2).** `IQRA_CONFIG_ORIGIN` is an optional HTTPS origin build variable validated by `app/scripts/build.mjs` and passed by both Android workflows. Leave it unset to use the current public production Worker. `IQRA_ANDROID_ORIGIN` remains dedicated to optional APK/update hosting. The `/config/*` asset rule includes `Cache-Control: no-cache`, `Access-Control-Allow-Origin: https://localhost` and `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`.

The public production file was verified on 20 December 2026 to return JSON and an ETag with `no-cache`, without Android CORS. Deploy the S2 static asset headers to the public origin through owner-approved production promotion before accepting native delivery. Do not make protected Dev previews public for this purpose.

`GatewayDrive` observes `Iqra-Config-Version` or `X-Iqra-Config-Version` on any response, including `304` and errors. A differing nonempty hint schedules a background refresh immediately when eligible, or coalesces until 30 seconds after the last attempt. Equal versions do not fetch. Concurrent start, visibility and hint refreshes share one in-flight request; successful revalidation cancels a redundant pending hint. Fetch failures retain the last-known-good config. Existing Gateway backend shard routes do not currently emit or expose this header. The backend must emit and expose the same version as the public client config document before the fast hint path works across shard sync on deployed devices ([backend follow-up #72](https://github.com/Iqra-platform/iqra-backend/issues/72)).
Rejected options: R2 (another upload step and a public bucket to manage), and Firebase Remote Config (a Google SDK and a second config system).

## When the app fetches it

| Moment | Behaviour |
|---|---|
| App start | Apply last-known-good at once, then fetch in the background with a 3 s timeout. Startup never waits for the network. |
| Every 15 minutes while open and visible | Revalidate (normally a `304`) |
| Returning to the app after 15 minutes or more | Revalidate |
| A Gateway response carries a differing client config version | Fetch asynchronously, coalescing repeated hints to at most one refresh per 30 seconds |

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
| Running app, visible | Periodic interval (15 min by default), or a prompt version-triggered refresh once the Gateway emits the matching client config version |
| App in the background | Applied at the next return or start |
| Gateway-side switches (pause uploads, block a reader, change server budgets) | **Immediate**: enforced on the server, independent of app config |

The real emergency brake is the Gateway: it enforces server-side kill switches on the next request. App config tunes honest clients. Server switches stop everything.

## Changes and audit

- The file changes only through a reviewed commit to `develop` or `main`. Git history is the audit log.
- The admin console's server-side switches are recorded in the control-plane audit log.
- A unit test (`remote-config.spec.ts`) validates the deployed file against the schema and the safe ranges, so CI fails before a bad file can deploy.
