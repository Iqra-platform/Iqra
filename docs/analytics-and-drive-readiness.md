# Analytics and Drive readiness

## Firebase Analytics (Event Taxonomy v2)

Iqra uses the Firebase Web SDK on the web and the native SDK on Android. Collection is on by default for **production builds and production hosts only** and can be turned off under **Profile / About Iqra / Share usage analytics**. Existing opt-outs are preserved. Advertising storage and personalization are disabled. No server credentials belong in the repository.

### Production-only environment gating

To prevent inflated user counts from testing, previews, and local development:
- **Web:** `isProductionAnalyticsHost()` in `app/src/app/analytics/analytics-web.ts` blocks GA4 initialization whenever `DEBUG_TOOLS` is true, `navigator.webdriver` is true (automated browsers), or the hostname is `localhost`, `127.0.0.1`, `[::1]`, `*.local`, `*.workers.dev`, or `*.pages.dev`.
- **Android:** `nativeTransport()` in `app/src/app/analytics/analytics-native.ts` is a no-op when `DEBUG_TOOLS` is true (Dev APKs).

### Check the property

1. In **GA4 / Admin / Data streams**, verify the Web stream **G-CYPLV893LL** and the Android app **io.github.ibrahimdiab1.iqra** both belong to property **565491170**. Set the reporting time zone to **Africa/Cairo**.
2. Turn **Enhanced measurement** off in the Web stream. Leave Google Signals and advertising personalization off.
3. Set **Reporting identity** to **Observed** so signed-in users sharing the same hashed `User-ID` merge cleanly across web and Android devices.
4. In **Admin / Data display / Custom definitions**, confirm the Event-scoped dimensions below.

### Events (Taxonomy v2)

Every event carries `app_surface` (`android` | `pwa` | `web`), `iqra_version`, `user_state` (`signed_in` | `guest`), and `delivery_mode` (`live` | `offline_replay`). Payloads exclude book titles, filenames, IDs, quotes, translations, notes, tags, raw URLs, and email addresses.

| Event | When fired | Parameters |
| --- | --- | --- |
| `iqra_session` | App launch/resume (`launch`/`resume`) and once on exit/blur (`end`, skips `< 3s`) | `action`, `duration_sec` (on `end`, max `86400`) |
| `iqra_activation` | Deduplicated once per device/account per funnel step | `step`: `sign_in` \| `drive_connected` \| `first_book_added` \| `first_book_opened` \| `first_annotation` |
| `iqra_reading` | Book added, opened, or reading milestone crossed (`25%` / `50%` / `100%`) | `action` (`book_added` \| `book_opened` \| `milestone`), `format` (`pdf` \| `epub`), optional `source` (`local` \| `drive` \| `sample`), optional `milestone` (`25` \| `50` \| `100`) |
| `iqra_feature` | Meaningful feature usage (no duplicate `attempt` event) | `feature` (`highlight`, `area_highlight`, `note`, `translate`, `listen`, `review`, `practice`, `edit`, `stats`, `search`, `backup_export`), optional `action` (`open` \| `save` \| `complete`) |
| `iqra_operation` | Real async I/O outcome (`sync_auto` logs failures only) | `operation` (`sign_in`, `sync_manual`, `sync_auto`, `import`, `book_open`, `download`, `translate`, `listen`), `outcome` (`ok` \| `fail`), `reason` (on `fail`) |
| `iqra_community` | Ready namespace for Reading Circles & Community rollout | `action` (`tab_open` \| `circle_create` \| `circle_join` \| `share_quote` \| `club_post` \| `reaction`) |

First-party daily activity (`POST /v1/me/activity`) is preserved independently inside `AnalyticsService`: `ForegroundSession` fires its internal 10-second threshold callback once per foreground run without emitting per-minute GA4 spam.

### Required GA4 Custom Dimensions (Event scope)

| Display name | Event parameter |
| --- | --- |
| Iqra operation | `operation` |
| Iqra outcome | `outcome` |
| Iqra failure reason | `reason` |
| Iqra feature | `feature` |
| Iqra activation step | `step` |
| Iqra user state | `user_state` |
| Iqra app surface | `app_surface` |
| Iqra app version | `iqra_version` |
| Iqra delivery mode | `delivery_mode` |

`AdminGa4Controller` merges legacy `iqra_attempt` / `iqra_failure` records with `iqra_operation` during the 28-day transition window and uses `today..today` for true 1-day `DAU`.

## Drive quota and performance audit

Google enforces per-project and per-user limits. Throttling can return HTTP 403 with a rate-limit reason or HTTP 429. Quota units vary by method. In the live Google Cloud project, go to **APIs & Services → Google Drive API → Quotas & System Limits**. Track project and per-user usage, throttling and egress against the applicable quotas and billing thresholds.

**Current behavior.** Iqra reads from downloaded PDFs and local IndexedDB where possible. Within an app instance it shares one sync pass, debounces local edits by five seconds and backs off visible polling from two to five minutes after three idle passes. Each pass lists the private app-data folder, fetches changed shards and pushes dirty ones. The listing already uses a partial field mask. Extra listing for duplicate cleanup protects against deleting a remotely edited copy. Cloud-only PDF reads can generate range requests.

[Drive usage limits](https://developers.google.com/workspace/drive/api/guides/limits) · [Track Drive changes](https://developers.google.com/workspace/drive/api/guides/manage-changes)
