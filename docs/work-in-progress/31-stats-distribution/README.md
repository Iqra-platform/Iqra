# Books read and reading distribution in Reading activity

- Issue: https://github.com/Iqra-platform/Iqra/issues/31 · PR: to `develop` (see issue)
- Assignee: Claude Code (agent) · Branch: `feature/stats-distribution`
- Worktree: `../Iqra-stats-distribution`
- Status: In progress → merged to `develop` for owner testing on the Dev build

## Requirements

Approved by the owner on 2026-11-30 (option A, refined). See the issue for the full list and acceptance criteria.

- Pages · Time · Books tiles; each line stays on one line and truncates.
- Books = distinct books read in the period, "N finished" = finish date in the period. Follows filters.
- Donut + up to four legend rows (top three + Other). Follows Pages/Time, period and filters. The title toggles By category / By book; opens by book when one category is filtered or read.
- Week bars open the same day list as month and year.
- Owner follow-up (2026-11-30): All time becomes a fourth period (Pages, Time, Books + pie; no comparison, no chart, no navigation) and replaces the All time card. The month heat map is a horizontal calendar (weekdays across, weeks down) with smaller blocks.

## Plan and progress

- [x] `stats/distribution.ts` (+ spec): books read/finished, split by category or book, whole percents.
- [x] `stats/donut.component.ts`: SVG ring + legend, RTL mirrored.
- [x] `stats/chart.component.ts`: optional interactive bars (`interactive`, `selected`, `pick`).
- [x] `stats/stats.page.ts`: Books tile, distribution section, week day selection; copy in `stats-copy.ts`.
- [x] Unit tests in `stats.page.spec.ts`, browser scenario in `e2e/stats.spec.ts`.
- [x] Feature index and CHANGELOG.
- [x] All time period in `stats.page.ts`; All time card removed.
- [x] Month heat map as a calendar in `heatmap.component.ts` (arrows: Left/Right by day, Up/Down by week).
- [ ] CI green, then merge PR #32 to `develop`.

## Verification and release

- Local: `tsc` and `ngc` type/template checks pass; `distribution.spec.ts` passes with vitest. The full `ng test` and Playwright runs were not possible locally (Node 22.16 is below the Angular CLI minimum) and rely on PR CI.
- Owner to test on the Dev build: week/month/year Books tile; pie by category and by book, with Pages/Time and filters; tap week bars; 360 px width in English and Arabic, light and dark.
