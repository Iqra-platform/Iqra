# Feature index

Paths below are relative to [app/src/app](../app/src/app). Routes are registered in [app.routes.ts](../app/src/app/app.routes.ts). Unit tests are colocated as `*.spec.ts`. Browser tests live in [app/e2e](../app/e2e).

| Feature | Entry points and implementation |
| --- | --- |
| CI verification and Android builds | [Verify app](../.github/workflows/verify.yml), [Android](../.github/workflows/android.yml), [operations](operations.md#android-signing-and-public-delivery) |
| Navigation: Library, Notes, Review, Community and Profile tabs; Android Back fallbacks | `app.ts` (`tabs`, `onNativeBack`), `ui/back-fallback.ts`, `app.routes.ts` (`/stats` → `/profile/stats`, `/profile/downloads` → `/settings/downloads`), [browser scenario](../app/e2e/community.spec.ts) |
| Onboarding and Google sign-in | `pages/welcome.component.ts`, `onboarding/`, `auth/auth.service.ts`, `auth/native-google.ts`, `auth/scope-grant.ts` |
| Library, book import and organization | `pages/library/library.page.ts`, `books/import/`, `books/` |
| Where to find books at `/library/sources`: curated legal sources by book language and price, linked from Library’s Add sheet and empty state | `books/sources/book-sources.ts` (list, labels, verified dates, filters), `books/sources/book-sources.page.ts`, `pages/library/library.page.ts` (Add sheet, Google Drive entry and empty state), [unit tests](../app/src/app/books/sources/book-sources.spec.ts), [browser scenario](../app/e2e/book-sources.spec.ts), [mockup](design/mockups/book-sources/) |
| Book details, rating slider and category strip | `books/details/book-details.sheet.ts`, `books/details/book-details.sheet.spec.ts` |
| Book subject (optional, one per book; fixed list) and the finish prompt | `books/subject/subjects.ts`, `books/subject/subject-prompt.service.ts`, `books/subject/subject-prompt.sheet.ts`, `books/details/book-details.sheet.ts`, `data/backup.ts` |
| PDF and EPUB readers | `reader/reader.page.ts`, `reader/page-view.component.ts`, `reader/reflow-view.component.ts` (PDF Reading Mode and page navigation), `epub/`; supported variants in [format support](format-support.md) |
| Interactive corner page turning for PDF and EPUB | `reader/reading-settings.sheet.ts`, `reader/page-curl.ts`, `reader/pager.component.ts`, `epub/epub-pages.ts`, [EPUB browser tests](../app/e2e/epub.spec.ts) |
| First-use reader guide and replay | `reader/reader-guide.component.ts`, `reader/reading-settings.sheet.ts`, `reader/reader-toolbar.component.ts`, [browser scenario](../app/e2e/reader.spec.ts) |
| Highlights, bookmarks and notes | `annotations/`, `reader/highlight-layer.component.ts`, `notes/` |
| Reading history migration | `data/reading-imports/`, [formats and behavior](reading-import.md), [browser tests](../app/e2e/reading-import.spec.ts) |
| Review, progress and reminders | `review/`, `progress/`, `stats/`, `reminders/`, `settings/reminders.section.ts` (invitation when off, one card with reminder method, day circles and time), `reminders/review-reminder.service.ts` (Android-only Review notification schedule) |
| Reading goals (time, pages, books finished; day/week/month/year) | `stats/goal-editor.sheet.ts`, `stats/goal-period.ts`, `stats/aggregate.ts` (`goalProgress`), `stats/goal.service.ts`, `stats/next-goal.ts`, `stats/goal-text.ts`, `pages/library/greeting.ts`, [browser scenario](../app/e2e/stats.spec.ts) |
| Reading stats at `/profile/stats`: totals, books read, category/book distribution, week and heat map day lists | `stats/stats.page.ts`, `stats/overview.ts`, `stats/distribution.ts`, `stats/donut.component.ts`, `stats/chart.component.ts`, `stats/heatmap.ts`, [browser scenario](../app/e2e/stats.spec.ts) |
| Backups, offline storage and sync | `data/backup.ts`, `core/`, `sync/sync-engine.ts`, `sync/merge.ts`, `sync/google-drive.ts` |
| Profile hub: identity, today and streak overview, next goal, link to Badges | `profile/profile.page.ts`, `profile/profile-summary.component.ts`, [browser scenario](../app/e2e/settings.spec.ts) |
| Reading session summary and background pause | `reader/session.service.ts`, `reader/session-tracker.ts`, `badges/badge-celebration.ts`, `settings/reading-session.section.ts` |
| Badges at `/profile/badges`: nine tracks × six levels and six specials, derived from synced data; celebrated once after a reading session; New markers; optional image per badge | `badges/badge-catalog.ts` (names, image URL, hide, order), `badges/badge-rules.ts` (rules and thresholds), `badges/badge-art.ts` (drawn badges), `badges/badges.service.ts`, `badges/badges.page.ts`, `badges/badge-celebration.ts`, `Settings.badgesIntroSeen/badgesCelebrated/badgesViewed`, `ReviewItem.reviewDays`, `Goal.createdAt`, [unit tests](../app/src/app/badges/badge-rules.spec.ts), [browser scenario](../app/e2e/badges.spec.ts), [mockups](design/mockups/badges/) |
| Reading preferences, session summary switch and bulk application | `settings/reading.section.ts` (preview, PDF/EPUB rows with choice sheets, separate apply-to-existing section), `core/reading-preferences.ts`, `core/settings.service.ts`, `books/import/import.service.ts`, [browser scenario](../app/e2e/reading-preferences.spec.ts) |
| Settings index and search at `/settings`, sections at `/settings?section=…`, Privacy at `/settings/privacy`, Downloads, consent and updates | `settings/settings.page.ts`, `settings/`, `analytics/`, `core/app-update.ts`, [Settings browser scenarios](../app/e2e/settings.spec.ts) |
| Community (Circles and Leaderboard, coming soon) | `community/community.page.ts`, [browser scenario](../app/e2e/community.spec.ts) |
| Desktop web layout | `app.ts`, `app.desktop.css`, `core/viewport-layout.ts`, feature-level desktop styles, Profile’s Overview and Goals, the Notes list/detail view, the shared Privacy controls and shared `ui/sheet.component.ts`. Verify wide and narrow layouts in [navigation browser tests](../app/e2e/navigation.spec.ts). |
| Shared bottom sheets and Android Back | `ui/sheet.component.ts`, `ui/sheet-stack.service.ts`, `app.ts` |
| App themes (Modern, Calm, Dark, System) and the black selection toolbar | `ui/tokens.css`, `settings/appearance.section.ts`, `app.ts` (`data-theme`, `data-light-theme`), `reader/selection-toolbar.component.ts`, [palette](design/palette-warm-paper-olive.md) |

See [product screenshots](../brand/product/README.md) for visual examples.
