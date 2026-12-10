# Desktop web layout

**Status:** Live (v4 in development, [#111](https://github.com/Iqra-platform/Iqra/issues/111)) · **Mega feature:** [Platform](README.md) · **Last reviewed:** 2026-12-09

## Summary

Browser windows at least 1024 CSS px wide get a desktop presentation of the same routes, data and copy. A sidebar holds the reading places, and the header avatar holds the account. Each page uses the extra width without dropping anything the phone shows. Android and narrower windows keep the phone layout.

## Scope

In scope: the shell (sidebar, header and avatar menu) and the wide variants of Library, Notes, Review, Stats and the goal editor. Out of scope: the reader, Community and Settings, which only widen, and any change to data or sync.

## Data model

There is no new data. Each wide view derives everything from records that already sync:

- The Library hero reads `positions` (newest live position, whose `id` ends in the device id) and `books.outline`, `lastPageReached` and `lastOpenedAt`.
- The Review forecast and time estimate read `reviewItems.srs.due`.
- Goal pace and history read `goals`, `sessions` and `books`, through the same `goalProgress` that Stats uses.

## Flows

```text
ViewportLayout.wideWeb (matchMedia ≥ 1024 px, never on native)
  └─ App host [data-wide-web] → page CSS under :host-context([data-wide-web])
     and wide-only markup where the structure differs (@if (wide()))
```

- **Shell.** The sidebar shows Library, Notes, Review, Community, a divider and Stats, then the app version. The header avatar opens a menu: Profile, Reading stats, Badges, Settings, Privacy and Sign out. Sign out opens the existing confirmation in Settings (`/settings?section=account&signout=1`), so the device-wipe choice stays in one place.
- **Library.** A Resume hero (cover, chapter, page N of M, %, Resume, Details, and when and on which device it was last read) sits beside an "Also reading" list of the other recent books (up to four). The To read / Reading / Finished tabs hug their content, and each count is a pill inside its tab.
- **Notes.** One 38 px toolbar row: Search, the Type control, a gap, then Sort (Newest, Oldest, Recently edited, Book title). A facet column lists Books (single choice, with counts) and Tags. Cards stay grouped by book, and swipe actions become hover actions (Add to Review, Open in book, Edit), with ⋯ for the rest.
- **Review.** A Today panel shows the due count, overdue and due-now counts, "about N min" (20 s a card), a 7-day forecast (today includes overdue cards) and Practice. The Practice button is a "Practice" label plus a "<bdi>N</bdi> due" pill that never wraps, with the full sentence as its accessible name. Below it, one compact table row per card is grouped Overdue, Due now and Later. Later starts collapsed, and rows show 50 at a time.
- **Stats.** One column: Overview, Goals, Reading activity, Breakdown. Each goal card shows a progress ring, the goal as a sentence, its scope and current value, a pace chip (to go today, On track, Behind with the daily amount needed, or Goal reached), when the period ends, and the last 7 finished periods as hit or miss squares. Periods before the goal was set are empty.
- **Goal editor.** One calm sheet with a live sentence preview, a choice of what to track (Time, Pages, Books) and how often, a stepper with three quick targets, a suggestion from the last four periods, and which books it covers. The rules are unchanged: books can't be daily, and time or pages can't be yearly.

## Rules and edge cases

- Resizing across 1024 px keeps the route and page state. Only presentation changes.
- RTL mirrors the sidebar and every row. Numbers sit in `<bdi>`, and the play mark points right in both languages.
- An EPUB has no page number in the hero (its pages are spine items). Without a position it falls back to the furthest page opened.
- With no due cards, Practice reads "Practice all", or "Practice filtered cards" when filters are on.

## Scenarios (acceptance)

- Given a wide window, when the avatar menu opens, then it lists the six account items, the arrow keys move focus, and Escape closes it and returns focus to the avatar.
- Given a book read on this device, when the Library opens wide, then the hero shows its page of the total and "on this device", and Resume opens the reader.
- Given any Library tab, its count lies inside its own highlight.
- Given 1023 px, the phone tab bar with Profile comes back and the avatar menu is gone.
- Given a wide Stats page, Overview is above Goals, which is above Reading activity.

## Code and tests

- Shell: `app.ts`, `app.html`, `app.desktop.css`, `profile/account-menu.component.ts` (spec beside it), `settings/account.section.ts` (`signout` query).
- Library: `pages/library/resume-hero.component.ts` (`resumeFacts`, spec beside it), `top.component.ts`, `library.desktop.css`.
- Notes: `notes/notes.page.ts`, `notes/notes.desktop.css`.
- Review: `review/review-view.ts` (`dueForecast`, `minutesFor`, `dueDayOffset`, `pageGroups`), `review/review.page.ts`, `review/review.desktop.css`.
- Stats: `stats/goal-insight.ts` (spec beside it), `stats/stats.page.ts`, `stats/goal-editor.sheet.ts`, `stats/stats.desktop.css`.
- Browser: [navigation.spec.ts](../../../app/e2e/navigation.spec.ts) covers wide and narrow; `e2e/shell.ts` opens Profile on either layout.
- Mockups: [web-desktop-v4](../../design/mockups/web-desktop-v4/README.md) (option A approved).

## Decisions and open questions

- The owner approved option A on every page on 2026-12-09: Stats in both the sidebar and the avatar menu, no "last highlight", and the forecast, pace and history in scope.
- The "0.9" Practice label the owner saw was not reproduced. The new markup can't wrap or clip whatever the cause.
