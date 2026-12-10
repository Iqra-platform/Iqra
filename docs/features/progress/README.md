# Progress: stats, goals, badges and profile

**Status:** Live · **Repo:** app · **Related:** [Reading sessions](../reading/README.md), [data model](../../system/data-model.md)

## Purpose and scope

Showing the reader how they are doing: reading stats, goals, badges and the profile hub. Everything here is derived from synced records; nothing here is stored on a server.

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Stats at `/profile/stats`: totals, distribution by book, category or genre (Other opens to its members), week, heat map | Live | Page pending | `stats/` | [stats.spec.ts](../../../app/src/app/../../e2e/stats.spec.ts) |
| Goals: time, pages or books per day, week, month or year | Live | Page pending | `stats/goal-*.ts`, `stats/aggregate.ts` | stats tests |
| Badges: nine tracks × six levels, six specials, celebration | Live | Page pending | `badges/` | [badges.spec.ts](../../../app/src/app/../../e2e/badges.spec.ts), `badge-rules.spec.ts` |
| Profile hub | Live | Page pending | `profile/` | [settings.spec.ts](../../../app/src/app/../../e2e/settings.spec.ts) |

## Data owned

`goals`, and badge markers on `settings` (`badgesIntroSeen`, `badgesCelebrated`, `badgesViewed`). Stats read `sessions`, `books`, `readMarks` and `review`.

## Cross-cutting rules

- Days are local days; a session counts on the day it started. The week starts on the reader's chosen day (Saturday by default).
