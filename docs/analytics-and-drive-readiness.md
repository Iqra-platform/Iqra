# Analytics and Drive readiness

## Firebase Analytics

Iqra v1.6 uses the Firebase Web SDK on the web and the native SDK on Android. The toggle is under **Profile / About Iqra / Privacy policy**. Collection starts only after opt-in on that device. Advertising storage and personalization are disabled. The Firebase Web and Android client configurations are public app identifiers. No server credentials belong in the repository.

### Check the property

1. In **GA4 / Admin / Data streams**, verify the Web stream **G-CYPLV893LL** and the Android app **io.github.ibrahimdiab1.iqra** both belong to the intended property. Set the reporting time zone to **Africa/Cairo** if you want Today to follow Cairo time.
2. Turn **Enhanced measurement** off in the Web stream. The app logs its own events and supplies a fixed web page location. Leave Google Signals and advertising personalization off. Set **Reporting identity** to **Observed** to use the provided User-ID where available.
3. In **Admin / Custom definitions**, create event-scoped dimensions for **feature**, **action**, **open_kind**, **operation**, **reason**, and **iqra_version**. Use the built-in Platform dimension for Web and Android.
4. Exercise events with a test account. Check DebugView for app open, translation, saved review, practice, and an intentional failure. Turn the app's analytics switch off and confirm the explicit events stop. Re-enable on both devices and confirm the same User-ID with a signed-in account. Use a test Firebase property if a separate test rollout is needed.

[DebugView](https://firebase.google.com/docs/analytics/debugview) | [Reporting identity](https://support.google.com/analytics/answer/10976610) | [Enhanced measurement](https://support.google.com/analytics/answer/9216061)

### Events and reports

| Event | Meaning | Parameters |
| -- | -- | -- |
| iqra_app_open | First visible session after launch or opt-in, plus return after at least 5 seconds in the background | open_kind |
| iqra_feature | Listen requested, note opened or created, normal or area highlight saved, Review opened or item saved, practice started, translation shown, editor opened, Stats opened | feature, optional action |
| iqra_practice_done | Last practice grade saved | None |
| iqra_attempt | Tracked operation started | operation |
| iqra_failure | Tracked operation failed | operation, reason |

All explicit events include **iqra_version**. Failure labels are limited to named categories and exclude exception messages. No book titles, IDs, quotes, translations, notes, tags, raw reader URLs or email addresses are sent.

Use **Explore / Free form** with the filter **Event name exactly iqra_app_open** and the metric **Total users**. Change the date range at the exploration level for each of these windows. Custom date ranges stay fixed, so refresh them when revisiting the exploration.

| Metric | Date range |
| -- | -- |
| Opened today | Today in the GA4 property time zone |
| Opened in 3 days | Today and the preceding two calendar days |
| Opened in 7 days | Today and the preceding six calendar days |
| Opened in 30 days | Today and the preceding 29 calendar days |

Each range counts a measured user once for the entire window. Do not add daily distinct counts to get a weekly count. Keep the GA4 built-in **Active users** metric separate because it uses GA4's engagement criteria. For open frequency use **Event count** for iqra_app_open and divide by the corresponding **Total users**, with a breakdown by open_kind if useful. Use **feature** and **action** for usage, and compare iqra_failure counts to iqra_attempt counts for the same **operation**. Add filters for platform and app version.

For a dashboard that advances automatically, use the GA4 Data API with `today`, `2daysAgo`, `6daysAgo`, and `29daysAgo` as start dates, and `today` as the end date for each range. Query `totalUsers` with an `eventName` filter for `iqra_app_open` and keep the query in an authenticated reporting tool or backend.

Iqra creates a purpose-scoped SHA-256 digest of Google's opaque account subject and uses it as the GA4 User-ID. It excludes the email and does not send the original subject. Web and Android can match after consent on both and after the subject is available. Old installations pick up the subject after their next successful sign-in or account-verified refresh. Opted-out readers and unmeasured visits cannot be counted. Sign-out clears the User-ID. An exact lifetime count of accounts would require a first-party account registry.

[GA4 user metrics](https://support.google.com/analytics/answer/12253918) | [GA4 User-ID](https://support.google.com/analytics/answer/9213390) | [Explorations](https://support.google.com/analytics/answer/7579450) | [Data API date ranges](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/DateRange)

## Drive quota and performance audit

Google enforces per-project and per-user limits. Throttling can return HTTP 403 with a rate-limit reason or HTTP 429. Quota units vary by method. Google changed its limits in 2026, and older projects can retain different limits. In the live Google Cloud project, go to **APIs & Services → Google Drive API → Quotas & System Limits**. Track project and per-user usage, throttling and egress against the applicable quotas and billing thresholds.

**Current behavior.** Iqra reads from downloaded PDFs and local IndexedDB where possible. Within an app instance it shares one sync pass, debounces local edits by five seconds and backs off visible polling from two to five minutes after three idle passes. Each pass lists the private app-data folder, fetches changed shards and pushes dirty ones. The listing already uses a partial field mask. Extra listing for duplicate cleanup protects against deleting a remotely edited copy. Cloud-only PDF reads can generate range requests.

**Changes to test**

1. Measure requests per sync pass by method, response category, duration and bytes. Compare idle activity, dirty pushes and repeat PDF reads with project metrics.
2. Try the Drive Changes feed scoped to appDataFolder. Bootstrap with a full listing, persist the cursor per account, consume all pages and advance the cursor after committing local changes. Preserve full reconciliation for recovery. Changes requests also consume quota, so compare against existing listing on small and large libraries.
3. Coalesce foreground, Library and reader-exit triggers. Add jitter across installations and consider coordinating same-account browser tabs. Preserve prompt sync of edits and explicit Sync now.
4. Add bounded exponential backoff with jitter to rate-limited safe reads and a cooldown for automatic sync. Honor server retry guidance where provided. Preserve dirty state and avoid blind retries of creates that can duplicate files.
5. Verify offline and concurrent edits, undo, delete and recovery before altering the sync protocol. Measure bandwidth savings before adding PDF caching beyond the existing downloaded copies.

This release does not change Drive polling or merge behavior.

[Drive usage limits](https://developers.google.com/workspace/drive/api/guides/limits) · [Track Drive changes](https://developers.google.com/workspace/drive/api/guides/manage-changes)
