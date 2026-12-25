# Settings and reminders

**Status:** Live · **Repo:** app

## Purpose and scope

The settings index with search, each settings section, reading and review reminders, privacy and analytics consent, downloads, updates and the account section.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Settings index, search and sections | Live | Page pending | `settings/settings.page.ts` | [settings.spec.ts](../../../app/src/app/../../e2e/settings.spec.ts) |
| Reading defaults | Live | See [Reading](../reading/README.md) | `settings/reading.section.ts` | reading-preferences tests |
| Review preferences (daily card limit, delete linked review card) | Live | See [Review](../review/README.md) | `settings/review.section.ts` | `review.section.spec.ts` |
| Appearance and themes | Live | See [Platform](../platform/README.md) | `settings/appearance.section.ts` | settings tests |
| Reminders: Reading and Review; phone and Google Calendar | Live | Page pending | `reminders/`, `settings/reminders.section.ts` | `reminders/*.spec.ts` |
| Privacy and analytics consent | Live | Page pending | `analytics/`, `/settings/privacy` route | settings tests |
| Account section: Sync now, sign out, clear device | Live | [Manual sync limits](../sync/README.md) | `settings/account.section.ts` | `account.section.spec.ts` |

App language rows align labels at the reading edge of the Settings interface. Each label keeps its own language and text direction for rendering and pronunciation.

## Data owned

`settings` (one record, `library.json`), device preferences in `localStorage`, and on Google Calendar the reminder events the app creates (`calendar.app.created` scope).

## Open questions

- Calendar calls move behind the Gateway: [decision G5](../../system/target-architecture.md#decisions-waiting-for-the-owner).
