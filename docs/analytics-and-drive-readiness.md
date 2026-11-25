# Analytics and Drive readiness

## Firebase Analytics

Iqra uses the Firebase Web SDK on the web and the native SDK on Android. Collection is on by default and can be turned off under **Profile / About Iqra / Share usage analytics**. Existing opt-outs are preserved. Advertising storage and personalization are disabled. The Firebase Web and Android client configurations are public app identifiers. No server credentials belong in the repository.

### Check the property

1. In **GA4 / Admin / Data streams**, verify the Web stream **G-CYPLV893LL** and the Android app **io.github.ibrahimdiab1.iqra** both belong to the intended property. Set the reporting time zone to **Africa/Cairo** if you want Today to follow Cairo time.
2. Turn **Enhanced measurement** off in the Web stream. The app logs its own events and supplies a fixed web page location. Leave Google Signals and advertising personalization off. Set **Reporting identity** to **Observed** to use the provided User-ID where available.
3. In **Admin / Data display / Custom definitions**, confirm the existing **feature**, **action**, **open_kind**, **operation**, **reason**, and **iqra_version** event-scoped dimensions. Add the v1.7 definitions listed below.
4. Exercise events with a test account. Check DebugView for app open, translation, saved review, practice, and an intentional failure. Turn the app's analytics switch off and confirm the explicit events stop. Re-enable on both devices and confirm the same User-ID with a signed-in account. Use a test Firebase property if a separate test rollout is needed.

[DebugView](https://firebase.google.com/docs/analytics/debugview) | [Reporting identity](https://support.google.com/analytics/answer/10976610) | [Enhanced measurement](https://support.google.com/analytics/answer/9216061)

### Events and reports

| Event | Meaning | Parameters |
| -- | -- | -- |
| iqra_app_open | First visible session after launch or opt-in, plus return after at least 5 seconds in the background | open_kind |
| iqra_activity | Every minute Iqra is visible and focused, plus the remaining time on leaving the foreground | foreground_seconds (numeric elapsed seconds), session_minute (completed minutes, e.g. m00300) |
| iqra_feature | Listen requested, note opened or created, normal or area highlight saved, Review opened or item saved, practice started, translation shown, editor opened, Stats opened | feature, optional action |
| iqra_practice_done | Last practice grade saved | None |
| iqra_attempt | Tracked operation started | operation |
| iqra_failure | Tracked operation failed | operation, reason |

Iqra 1.7.0 began the foreground and app-surface reporting baseline on **23 November 2026**. Explicit events include **iqra_version**, **app_surface** (web, pwa, android), and **delivery_mode** (live or offline_replay). Failure labels contain only named categories. Analytics payloads exclude book titles, IDs, quotes, translations, notes, tags, raw reader URLs and email addresses.

The browser/PWA queue saves events locally for up to 24 hours or 2,000 events and drains them in groups of 20. GA4 can date replayed web events by upload time, so exclude offline_replay from reports labeled **recently active**. Android uses Firebase's native queue and Google applies its late-arrival window. Abrupt closure can lose the last partial minute. Foreground time includes quiet reading and is separate from Iqra's personal book-reading statistics.

### Update the existing Iqra Product Dashboard

1. In **Admin / Data display / Custom definitions / Custom dimensions**, create the following with scope **Event**. Reuse a definition if its event parameter already exists.

   | Display name | Event parameter |
   | -- | -- |
   | Iqra app surface | app_surface |
   | Iqra delivery mode | delivery_mode |
   | Iqra session minute | session_minute |

2. In **Custom metrics / Create custom metric**, use name **Iqra foreground time**, parameter **foreground_seconds**, and unit **Seconds**.
3. Open **Reports / Library / Iqra Product Dashboard** or its entry in the Reports sidebar. Edit the existing dashboard. Keep the existing card filters and apply the changes below. In the chart filter picker use **Event name** when available. If only the custom fields appear, use the indicated field and include its known values. Choose **Exclude (not set)** only if the picker offers that value and the filter field belongs exclusively to the intended event.

   | Card | Visualization and metric | Chart dimension | Chart filter |
   | -- | -- | -- | -- |
   | Unique app openers | Scorecard, Total users | — | iqra_app_open or Iqra open kind = launch, resume |
   | App opens | Scorecard, Event count | — | Same as Unique app openers |
   | Total foreground time | Scorecard, Iqra foreground time | — | Metric is supplied by iqra_activity |
   | Daily unique openers | Daily line, Total users | Date | Same as Unique app openers |
   | App opens by surface | Bar, Event count | Iqra app surface | Same as Unique app openers |
   | Feature usage | Bar, Event count | Iqra feature | iqra_feature or populated Iqra feature values |
   | Unique users by feature | Bar, Total users | Iqra feature | Same as Feature usage |
   | Tracked failures | Scorecard, Event count | — | iqra_failure or populated Iqra failure reason values |
   | Failures by operation | Table, Event count | Iqra operation | Same as Tracked failures |
   | Failures by app surface | Table, Event count | Iqra app surface | Same as Tracked failures |

4. Click **Save**, then **Publish** if needed. Select the date window in the upper-right picker. Historical rows without app_surface appear as **(not set)**. New fields can take 24–48 hours to appear after registration and receipt.

[GA4 dashboard editor](https://support.google.com/analytics/answer/17217303) · [Custom definitions](https://support.google.com/analytics/answer/14239696) · [Custom metrics](https://support.google.com/analytics/answer/14239619)

### Advanced reports in Explore

Use **Explore / Free form**. Import the dimensions and metrics first and use a separate exploration for a separate time window.

| Exploration | Configuration and calculation |
| -- | -- |
| Time per weekly opener | Set the window to today plus the preceding six days. Add a user segment including users with Event name exactly iqra_app_open during the window. In one tab, report Iqra foreground time for that segment. In another tab filter to iqra_app_open and report Total users. Divide the first total by the second. |
| Longest observed session | Filter to iqra_activity. Use Iqra session minute in Rows and Event count in Values. Sort session minute descending if available, or filter the session-minute range and inspect the highest observed value. m00300 represents 300 completed foreground minutes. Row limits and GA4 cardinality can affect the observed maximum. |
| Seen in 90 days, inactive for 30 | Use Event name matching regex <code>^iqra_(app_open&#124;activity)$</code>, and Total users. Use the grand total across both events for each window. Compare last 90 days and last 30 days with the same end date and subtract the 30-day count. Treat the result as partial until the first 90-day baseline completes. If the property retains less than 90 days of Exploration data, read the equivalent date windows through GA4 Data API instead. |
| Attempts versus failures | Filter Event name to iqra_attempt or iqra_failure. Put Iqra app surface and Iqra operation in Rows, Event name in Columns, and Event count in Values. Divide failures by attempts for the same slice when attempts are positive. In a failure-only tab add Iqra failure reason to Rows. Filter both tabs by Iqra app version when investigating a release. |
| Practice completion | Compare Event count for iqra_feature with Iqra feature = practice against Event count for iqra_practice_done in the same window. This is a count ratio, since sessions can finish in a different reporting window. |

Use GA4 Realtime for recent opens and activity. When using an event-level report for presence, filter to iqra_app_open or iqra_activity and delivery_mode = live. The official Analytics MCP server can read GA4 property metadata and run reports. Layout, saving, and publishing use the GA4 dashboard editor.

[Explorations](https://support.google.com/analytics/answer/7579450) · [Offline processing](https://support.google.com/analytics/answer/11198161) · [Google Analytics MCP](https://developers.google.com/analytics/devguides/MCP)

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
