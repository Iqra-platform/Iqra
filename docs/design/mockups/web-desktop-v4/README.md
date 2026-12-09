# Desktop web layout v4 — options to compare

Mockups only, with no app code changes. English only, wide web layout (≥ 1024 px), drawn at 1440 × 900 with the app's Calm light tokens from `app/src/app/ui/tokens.css`. All book titles, authors, notes and the reader "Noor" are invented.

Open the HTML files in a browser. Each page stacks its options with a short rationale. PNGs are at deviceScaleFactor 2. `mock.js` draws the shared header and nav, and `books.js` holds the fake data.

| Page | File | Screenshots |
| --- | --- | --- |
| App shell / profile entry | `shell.html` | `shell-a/b/c.png` |
| Library | `library.html` | `library-a/b/c.png` |
| Notes | `notes.html` | `notes-a/b/c.png` |
| Review | `review.html` | `review-a/b/c.png` |
| Stats, Goals, Profile | `stats.html` | `stats-a/b/c.png`, `stats-editor.png`, `stats-profile.png` |

## Recommendations

| Page | Recommended | Runner-up | Why |
| --- | --- | --- | --- |
| Shell | **A**: sidebar for reading places, avatar menu for the account | B, icon rail | The Notion, Linear and GitHub convention. Profile is reachable only from the header avatar. Settings, Privacy and Badges move into the avatar menu. Stats stays in the sidebar. |
| Library | **A**: Resume hero + "Also reading" list | B, phone shelf | Restores everything the phone has: Resume button, current page, %, and 5 recent books. It also uses the extra width for chapter, last device and your latest highlight. B is the cheapest strict-parity option. |
| Notes | **A**: grouped cards + facet sidebar | C, aligned list + detail | Closest in spirit to the phone (cards grouped by book). Facets replace the picker sheet. Swipe actions become hover actions. |
| Review | **A**: Today panel + compact rows | B, browser + preview | Leads with the due count, Practice and a 7-day forecast. Rows fit about 3× more than today's cards and keep the Overdue / Due now / Later groups. Later is collapsed, and rows page at 50. |
| Stats / Profile | **A**: one column, Overview → Goals → Activity → Breakdown | B, 12-column grid | Overview comes first (top-left), in the same order as the phone. Goals get a full row of richer cards and a new sentence-style editor. |

## Owner complaints and where each is addressed

1. **Profile shown twice.** In every `shell.html` option the header avatar is the only way to Profile. Option A's menu holds Profile, Reading stats, Badges, Settings, Privacy and Sign out. The sidebar keeps only Library, Notes, Review, Community and Stats. `stats.html#profile` shows the Profile page itself, with Overview top-left.
2. **Library: Continue reading and the tab highlight.**
   - All options bring back the phone's featured book (larger, **Resume**, **p. N**) and the 5 recent books. Today's desktop hides `.go` and shrinks covers in `recent-card.component.ts`.
   - Tab highlight cause: on desktop `.seg` is `width: fit-content`, but each `.seg-tab` keeps the phone rule `flex: 1; min-width: 0; padding: 8px 4px; white-space: nowrap`. The tabs are therefore equal-width slices of the shared width. Longer labels ("To read 6", "Finished 1") overflow their own button, so the count sits partly outside the selected background.
   - Fix: on desktop make tabs hug their content (`flex: none; padding-inline: 12px`) and show the count as a pill inside the tab.
3. **Notes toolbar.** One row at one height (38 px), in a fixed order: Search, then the Type segmented control, then a gap, then Books / Tags / Sort. In option A, Books and Tags move to a facet column. Cards stay grouped by book, as on the phone.
4. **Review density and "0.9".**
   - Density: one-line rows, grouped by due bucket, with Later collapsed and paging at 50. A preview pane (B) or decks (C) are the alternatives.
   - "0.9": **cause not yet confirmed.** The label is one concatenated string (`review.page.ts:179`). I rendered it with the exact desktop CSS (`review.desktop.css` `.practice-row` inside the wrapping `.review-head`) at 1024 px, 1280 px and 1440 px, and the full label appeared every time. So the review CSS alone doesn't produce "0.9". I didn't inspect the deployed Dev build, because driving a browser against the app needs your OK.
   - Next step: a screenshot, or permission to inspect the button on Dev.
   - Proposed fix either way: split the label into "Practice" plus a "9 due" pill, give the button `flex: none; white-space: nowrap`, put the full sentence in `aria-label`, and wrap the number in `<bdi>`.
5. **Stats ordering and Goals.**
   - Option A stacks Overview first. Option B puts Overview top-left in a 12-column grid. Option C splits Stats into tabs.
   - New goal card: progress ring, the goal as a sentence, scope, current value, a pace chip (On track / N to go / Behind), period end and the last 7 periods as hit/miss squares.
   - New editor: a sentence builder with quick targets and a suggestion based on your history. It keeps the existing rules: books can't be daily, and time or pages can't be yearly.

## Comparable products consulted

These are design references only; nothing is copied.

- Kindle web and Kindle Notebook
- Apple Books (Continue reading, Notes)
- Readwise and Readwise Reader (highlights, notebook)
- Goodreads and StoryGraph (top nav, stats)
- Anki (deck overview, Browse) and Quizlet decks
- Duolingo and Apple Fitness goal pickers
- Linear, Notion and GitHub (avatar menu, sidebar)
- Material 3 navigation rail

## Open questions for the owner

- Shell: is Stats in both the sidebar and the avatar menu acceptable, or should it live in only one?
- Library A shows "last highlight" and "last device". Last device needs position metadata we already sync, but it is a new UI surface. Keep or drop?
- Review A adds a 7-day forecast and "about N min". Both derive from existing SRS due dates. Is that in scope, or a follow-up?
- Goals: are pace chips and the hit/miss history wanted in the first release, or should the first release ship only the new layout?
