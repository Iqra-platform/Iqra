# Build personal badges and the badges page

- Issue: [#40](https://github.com/Iqra-platform/Iqra/issues/40), sub-issue of [#14 Badges](https://github.com/Iqra-platform/Iqra/issues/14). Depends on [#39 subject](https://github.com/Iqra-platform/Iqra/issues/39) (PR #43). This branch is based on `claude/book-subject`.
- Assignee: Claude Code. Branch: `claude/badges`
- Worktree: `G:/Projects/Iqra-badges`
- Status: In progress. Next action: owner review of the preview and the proposed thresholds.

## Requirements

Approved by the project owner on 2026-12-02.

- Tracks, in order. Each track is named after its sixth level. Names are masculine for now.
  - What you read: Broad-Minded Reader, Specialist, Monument to Knowledge.
  - How you study: Researcher, Knowledge Keeper.
  - How you keep going: Lifelong Reader, A Thousand Hours, Persistent Reader, Unshakable Resolve.
- Six independent special badges, shown last in one row: Fresh Start, Dawn Reader, Night Reader (9 PM to midnight), Thousand-Page Summit, Active Reader, Balanced Reader.
- Look: the eight-point star (style C in [badges-v2](../../design/mockups/badges/badges-v2.html)).
  - Level 1: simple bronze, clear glyph.
  - Level 2: simple silver.
  - Level 3: gold with studs.
  - Level 4: gold with a silver back star.
  - Level 5: gold laurel and ruby gems.
  - Level 6: wings, glow and a large gem.
  - Specials: obsidian with gold and a gem.
- Badges page: one card per track with six levels side by side.
  - Earned badges are lit, the next level is faded with a progress bar, and the rest are dark silhouettes with a lock.
  - Tapping a badge opens its details: names, level, date earned, how to earn it, progress and the ladder.
- An info (!) button beside the title opens the badges message. There is no "philosophy" heading. The first visit opens it automatically, with a summary of the badges earned from earlier reading.
- A new badge is celebrated once, when the reader closes, never inside the reader. It shows **New** on the Badges page until the reader sees it there. The marker clears on the next visit.
- Badges derive from synced data, so earlier reading counts and syncing never duplicates or loses one.
- Artwork: one image per badge and language with the title drawn on its ribbon, bundled in `app/public/badges/{ar,en}/` (440 × 400 WebP, about 30 KB each, 2.3 MB per language). The service worker caches them when first shown.
- Configurable now: Arabic and English names, an optional image URL per badge and language (it falls back to the drawn badge if it is missing or fails), hide and order. These live in `badges/badge-catalog.ts`, which the future admin dashboard (#41) will serve. The owner does not want a separate config file for values: thresholds are code constants in `badges/badge-rules.ts`.

### Rules and proposed thresholds (to review)

| Track | Measure | Levels 1–6 |
| --- | --- | --- |
| Broad-Minded | distinct subjects among finished books (not Other) | 2, 3, 5, 7, 10, 13 |
| Specialist | finished books in one subject | 2, 4, 7, 12, 20, 30 |
| Monument of Knowledge | finished books | 1, 5, 15, 30, 60, 100 |
| Researcher | points: highlight 1, note 3, summary 10 | 10, 50, 150, 400, 1000, 2500 |
| Guardian of Knowledge | days with a review | 3, 10, 30, 60, 120, 250 |
| Lifelong Companion | reading days (5 min or 3 pages), not consecutive | 7, 30, 60, 120, 250, 500 |
| Thousand-Hour Journey | active hours, overlapping sessions counted once | 1, 10, 50, 100, 500, 1000 |
| Persevering | finished PDFs of 500+ pages | 1, 3, 5, 10, 20, 35 |
| Unwavering | goal periods achieved, each once, from the goal's creation | 1, 5, 15, 30, 60, 100 |

Specials:

| Badge | How to earn it |
| --- | --- |
| Fresh Start | Back after 14+ days without reading, then 3 reading days within a week. |
| Dawn Reader | 25+ minutes of reading between 4 and 7 AM, device time, on 20 different days. |
| Night Reader | 25+ minutes of reading between 9 PM and midnight on 20 different days. |
| Thousand-Page Summit | Finish a 1000+ page PDF. |
| Active Reader | Reading, a note, a summary and a review within one week. |
| Balanced Reader | Level 2 in five tracks. |

Open questions for the owner:
- Thresholds above.
- EPUB books count for page-length badges only once EPUB has real page counts, because its `pageCount` is the number of spine items.
- Share was left out of this first version.

## Plan and progress

- [x] Catalog, rules and thresholds, drawn badges, service, page, detail sheet, intro and info dialog
- [x] Celebration after a reading session, once per badge across devices (`Settings.badgesCelebrated`). The first check sets a baseline from badges earned more than a day earlier.
- [x] New markers (`Settings.badgesViewed`)
- [x] Data: `ReviewItem.reviewDays` (logged on each grade), `Goal.createdAt`, backup schema
- [x] Profile card links to Badges and shows the top badges
- [x] "Add subjects" prompt for finished books without a subject (Broad-Minded and Specialist)
- [ ] Owner review and threshold approval

## Verification and release

- Unit: `badges/badge-rules.spec.ts` (15 rules). Updated `profile/profile.page.spec.ts`. Full local run: everything passes except 3 existing timezone failures in `stats/heatmap.spec.ts`.
- Browser: `e2e/badges.spec.ts` covers the tracks, introduction, details, New markers, Add subjects and the one-time celebration. `e2e/settings.spec.ts` was updated. Run locally against Chrome.
- Checked by screenshot: English Calm, Arabic RTL Calm and Arabic Dark on a 390 px phone width.
- Pending: CI, the owner on the preview, Android.
- Review days are logged from this version on. Earlier reviews have no dates, so Guardian of Knowledge starts from zero.
