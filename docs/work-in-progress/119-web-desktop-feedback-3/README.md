# Desktop web: third feedback round

- Issue [#119](https://github.com/Iqra-platform/Iqra/issues/119), after [#117](https://github.com/Iqra-platform/Iqra/issues/117) / PR #118. The PR to `develop` is linked from the issue.
- Assignee: Claude Code. Branch `claude/web-desktop-feedback-3`, from `develop` at `467e802`.
- Worktree: `G:/Projects/Iqra/.claude/worktrees/web-desktop-redesign-b7ec8b`, reused.
- Stage: In progress. It moves to In review once merged to `develop`; the coordinating session merges it and builds the APK.

## Requirements

The owner's feedback came via the coordinating session on 2026-12-11; the six items are on the issue. Items 3 to 5 (the Stats breakdown) apply to every layout. The others apply to the wide web layout only.

Decisions taken here:

- **Width (item 1).** The two cards already shared the full page row. They are now equal columns, stay side by side down to 1100 px (it was 1180), and the hero cover is slightly larger. The list now holds up to ten recent books on wide; the phone row keeps five.
- **Scroller (item 2).** About four and a half rows are visible, so the next row shows there is more. It has a thin scrollbar, `scroll-snap-type: y proximity`, and keyboard focus.
- **Switch (item 3).** The order is book → category → genre. The automatic first grouping (by book when only one category was read) is unchanged.
- **Other (item 4).** Tapping it calls `distribution(..., maxSlices = Infinity)`. "Group small ones" folds the groups back, and so does any change of grouping, period, measure, filter or navigation.
- **Palette (item 5).** Twelve hues per theme, checked numerically: neighbours differ by ΔE ≥ 39, and each hue has ≥ 3:1 contrast on the surface. The palette avoids grey, which stays for Other. Up to eight categories keep their own `--cat-*` colour so the pie matches the heat map and filter chips; with more, categories use the palette.
- **Badges (item 6).** Earned shows the best level of each track, then specials, up to 12. Latest shows the three most recent from `board.earned`, with relative times. The phone card is unchanged.

## Subtasks

- [x] Library: equal widths and the scrolling Recently read list.
- [x] Stats: cycling switch, Other expansion, palette.
- [x] Profile: wide badges card.
- [x] Tests: `stats/donut.component.spec.ts`, `stats/distribution.spec.ts`, `stats/stats.page.spec.ts`, `e2e/stats.spec.ts`, and the wide check in `e2e/badges.spec.ts`.
- [x] Docs: feature page, features index, changelog.
- [ ] PR CI green, then merge to `develop` (the coordinating session merges).

## Verification

- **Unit, local.** The profile, library, stats, badges and app suites pass (279 tests). The two `stats/heatmap.spec.ts` tests fail outside UTC on `develop` too.
- **Production build, local.** It passes. Its only warnings were already on `develop`.
- **Playwright.** CI only.
