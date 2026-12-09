# Remote configuration across platforms

**Status:** proposed for owner approval (9 December 2026).
**Builds on:** the earlier decision to serve a static configuration file from Cloudflare.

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
  - It clamps every number to the safe range compiled into that release; see the parameter table in the [sync policy](sync-policy.md#remote-configurable-parameters).
  - A file that fails to parse is ignored as a whole.
  - HTTPS from Iqra's own domain is the integrity guarantee. Signing the file is unnecessary while it only tunes behaviour within safe bounds.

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
| Offline, or Cloudflare unreachable | Last-known-good from local storage (IndexedDB on web and Android) |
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
- A CI check validates the file against the schema and the safe ranges before deploy.
