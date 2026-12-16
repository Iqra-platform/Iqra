# Desktop web layout

**Status:** Live (v4, [#111](https://github.com/Iqra-platform/Iqra/issues/111); owner feedback rounds [#117](https://github.com/Iqra-platform/Iqra/issues/117) , [#119](https://github.com/Iqra-platform/Iqra/issues/119) and [#121](https://github.com/Iqra-platform/Iqra/issues/121)) · **Mega feature:** [Platform](README.md) · **Last reviewed:** 2026-12-11

## Summary

Browser windows at least 1024 CSS px wide get a desktop presentation of the same routes, data and copy. A sidebar holds the reading places and Settings, and the header avatar holds the account. Each page uses the extra width without dropping anything the phone shows. Android and narrower windows keep the phone layout.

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

- **Shell.** The sidebar shows Library, Notes, Review, Community, Stats and Settings in its navigation stack. The header avatar opens Settings, Profile, Reading stats, Badges, Theme, Language and Sign out. Theme and Language open keyboard-accessible choices backed by the same preferences as Settings. Privacy is available from Settings. Sign out opens the existing confirmation in Settings (`/settings?section=account&signout=1`).
- **Library.** A Resume hero (cover, chapter, page N of M, %, Resume, Details, and when and on which device it was last read) sits beside a "Recently read" card holding the other recent books (up to ten). The hero's cover sets the row height, and the Recently read card is exactly as tall, aligned top and bottom; its list scrolls inside with a thin scrollbar and gentle snapping. Below 1180 px the two stack, and the list shows about four and a half rows. The To read / Reading / Finished tabs hug their content, and each count is a pill inside its tab. In the grid the cover fills the card's width, and each book's ⋯ details button shows on hover or keyboard focus (always on touch screens).
- **Notes.** One 38 px toolbar row: Search, the Type control, a gap, then Sort (Newest, Oldest, Recently edited, Book title). A facet column lists Books (several can be picked; picked rows are highlighted, the heading shows how many are picked and a Clear action) and Tags. Cards stay grouped by book, and swipe actions become hover actions on the note itself (Add to Review, Open in book, Edit, Copy, Delete), with no ⋯ menu. Each passage and note shows at most two full lines, with Show more / Show less only when it overflows.
- **Review.** A Today panel shows the due count, overdue and due-now counts, "about N min" (20 s a card), a 7-day forecast (today includes overdue cards) and Practice. The Practice button is a "Practice" label plus a "<bdi>N</bdi> due" pill that never wraps, with the full sentence as its accessible name. Below it, one compact table row per card is grouped Overdue, Due now and Later; each group starts with its own heading (a coloured mark, larger type) after a band of page colour, so groups read as sections, not rows. Later starts collapsed, and rows show 50 at a time.
- **Stats.** One column: Overview, Goals, Reading activity, Breakdown. Each goal card shows a progress ring, the goal as a sentence, its scope and current value, a pace chip (to go today, On track, Behind with the daily amount needed, or Goal reached), when the period ends, and the last 7 finished periods as hit or miss squares. Periods before the goal was set are empty.
- **Breakdown (all layouts).** One switch, labelled with the current grouping, cycles By book → By category → By genre → By book. Genre is the book's optional subject from the fixed list (`books/subject/subjects.ts`); books without one show as "No genre". Tapping the "Other" legend row puts its groups into the pie and legend as slices of their own; "Group small ones" folds them back, and changing grouping, period, measure or filter folds them too. Book and genre slices, and categories when there are more than eight, take a 12-hue chart palette (`--chart-1…12`, light and dark) whose neighbours differ strongly; up to eight categories keep their own colour, as on the heat map. Every legend row follows the UI direction, with each label isolated in `<bdi>`, so mixed Arabic and English titles line up.
- **Profile.** The avatar and Settings gear flank the reader's name and email in one compact row. Mixed-direction identity text remains in the same column. The badges card is one grid of same-size tiles, one per earned badge (the best level of each track, and specials), newest first. Each tile shows the emblem, the name and when it was earned, and the three newest carry a Latest tag. An "All badges" link opens the full list.
- **Goal editor.** One calm sheet with a live sentence preview, a choice of what to track (Time, Pages, Books) and how often, a stepper with three quick targets, a suggestion from the last four periods, and which books it covers. The rules are unchanged: books can't be daily, and time or pages can't be yearly.

## Rules and edge cases

- The Notes Sort and book-source language controls share Iqra's dropdown styling. Browsers that support styling the open native picker show a themed list and selected row. Other browsers use their native list with the same styled closed control.

- Resizing across 1024 px keeps the route and page state. Only presentation changes.
- RTL mirrors the sidebar and every row. Numbers sit in `<bdi>`, and the play mark points right in both languages.
- An EPUB has no page number in the hero (its pages are spine items). Without a position it falls back to the furthest page opened.
- With no due cards, Practice reads "Practice all", or "Practice filtered cards" when filters are on.

## Scenarios (acceptance)

- Given a wide window, Settings appears in the sidebar stack and in the avatar menu. The arrow keys move between menu items. Escape returns from Theme or Language to the parent item, then closes the menu and returns focus to the avatar.
- Given a book read on this device, when the Library opens wide, then the hero shows its page of the total and "on this device", and Resume opens the reader.
- Given any Library tab, its count lies inside its own highlight.
- Given 1023 px, the phone tab bar with Profile comes back and the avatar menu is gone.
- Given a wide Stats page, Overview is above Goals, which is above Reading activity.
- Given a breakdown with more than four groups, when Other is tapped, then every group is its own slice, and Group small ones brings Other back.
- Given Notes on a wide window, when two books are picked in the Books filter, then only their notes show, the heading says "2 selected", and Clear shows all books again.

## Code and tests

- Shell: `app.ts`, `app.html`, `app.desktop.css`, `profile/account-menu.component.ts` (spec beside it), `settings/account.section.ts` (`signout` query).
- Library: `pages/library/resume-hero.component.ts` (`resumeFacts`, spec beside it), `top.component.ts`, `library.desktop.css`.
- Notes: `notes/notes.page.ts`, `notes/notes.desktop.css`.
- Review: `review/review-view.ts` (`dueForecast`, `minutesFor`, `dueDayOffset`, `pageGroups`), `review/review.page.ts`, `review/review.desktop.css`.
- Stats: `stats/goal-insight.ts` (spec beside it), `stats/stats.page.ts`, `stats/goal-editor.sheet.ts`, `stats/stats.desktop.css`, `stats/distribution.ts` (genre split, Other members) and `stats/donut.component.ts` (specs beside them).
- Shared: `ui/expandable-text.component.ts` (`clampLines`, spec beside it); `settings/clear-device.ts` (a blocked delete waits briefly for this page's own connection).
- Browser: [navigation.spec.ts](../../../app/e2e/navigation.spec.ts) covers wide and narrow; `e2e/shell.ts` opens Profile on either layout.
- Mockups: [web-desktop-v4](../../design/mockups/web-desktop-v4/README.md) (option A approved).

## Decisions and open questions

- The owner approved option A on every page on 2026-12-09: Stats in both the sidebar and the avatar menu, no "last highlight", and the forecast, pace and history in scope.
- The "0.9" Practice label the owner saw was not reproduced. The new markup can't wrap or clip whatever the cause.
