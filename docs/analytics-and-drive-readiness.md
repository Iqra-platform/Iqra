# Analytics and Drive readiness

## GA4 setup

**Project owner**

1. Create or choose a Firebase production project, enable Google Analytics, and link the GA4 property you control. Set its time zone and dashboard access. Keep test events in a separate Firebase project or property.
2. Register a Web app for GitHub Pages and the PWA. Provide its Firebase web configuration and measurement ID. Register an Android app with package **io.github.ibrahimdiab1.iqra** and provide its matching **google-services.json**. The app needs no service-account key.
3. Approve the privacy disclosure, opt-in control, reporting access, and retention. Keep advertising features off. For Play distribution, update Data safety.
4. Register GA4 event-scoped custom dimensions such as **screen_name**, **feature**, **area**, **operation**, **reason**, and **launch_type**. Use built-in platform and version dimensions where available.

**Implementation**

- Use Firebase's web SDK for the PWA and native Android SDK through a Capacitor bridge. Enable one telemetry path per platform. Keep collection off until opt-in. Disable ad IDs, stop collection on opt-out, and keep test data out of production.
- Use a defined event and parameter allowlist. Disable automatic web page-view capture and send safe screen names. Test outgoing data for dynamic reader URLs, queries, referrers, emails, Google IDs, titles, selected text, notes, tags and raw error details. Remove any SDK context that leaks those fields.
- Emit success or terminal failure once per operation. Keep telemetry away from the critical path. Use DebugView to test event names, opt-in and opt-out, signed Android and installed PWA. Analytics starts with the instrumented release.

[Firebase Analytics](https://firebase.google.com/docs/analytics) · [Android collection controls](https://firebase.google.com/docs/analytics/android/configure-data-collection) · [DebugView](https://firebase.google.com/docs/analytics/debugview)

| Event | When to record | Extra fields |
| --- | --- | --- |
| app_opened | Cold launch or return after at least 30 minutes | launch_type |
| app_screen_view | Enter a main screen or the reader | screen_name from a fixed list |
| sign_in_started, sign_in_succeeded | Interactive sign-in starts and completes | None |
| book_import_started, book_imported | Import begins and the library entry is saved | source from a fixed list |
| book_open_started, book_opened, reading_session_started | Reader opens and reading begins | access_mode such as downloaded or streamed |
| feature_used | Listen, apply filters, save annotation, save to Review, or enable reminders | feature, area |
| translation_requested, translation_succeeded | Translation starts and a result is shown | None |
| review_started, review_completed | Practice starts and reaches its end | None |
| sync_started, download_started, feedback_started | Operation starts | None |
| operation_failed | Sign-in, sync, import, PDF open, download, translation or feedback reaches a terminal failure | operation, reason from a fixed list |

**Reports**

- **Total and active users.** Use GA4 Total users and Active users for the selected period. Add separate 7- and 30-day active reader reports using **reading_session_started**. Label counts as measured users or app/browser instances. One reader can appear twice across platforms, and opted-out readers are excluded. If needed later, assign an opaque first-party account ID for consented cross-device User-ID. Clear it on sign-out. An exact lifetime account count requires a first-party account registry.
- **Open frequency.** Track app opens per measured user, sessions per user and weekly returning readers. Define the 30-minute threshold and split Web and Android.
- **Feature use.** Rank total uses and unique users by feature. Build sign-in → import → first-read and translation request → success → saved-to-Review funnels.
- **Failures.** Use failures per corresponding attempts, by reason, app version and platform. Avoid counting individual retries. Keep crash reporting separate and sanitize diagnostics.

[GA4 user metrics](https://support.google.com/analytics/answer/12253918) · [GA4 User-ID](https://support.google.com/analytics/answer/9213390) · [Funnel exploration](https://support.google.com/analytics/answer/9327974)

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
