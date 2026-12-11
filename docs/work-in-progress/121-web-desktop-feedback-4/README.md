# Desktop web: fourth feedback round

- Issue [#121](https://github.com/Iqra-platform/Iqra/issues/121), after [#119](https://github.com/Iqra-platform/Iqra/issues/119) / PR #120. The PR to `develop` is linked from the issue.
- Assignee: Claude Code. Branch `claude/web-desktop-feedback-4`, from `develop` at `96d11cd`.
- Stage: In progress. It moves to In review once merged to `develop`; the coordinating session merges it and builds the APK.

## Decisions

- **Library height.** The hero cover is `clamp(92px, 8.4vw, 120px)` wide, about 20% larger than the `clamp(76px, 7vw, 100px)` cover before #120, with a little more vertical padding, so the cover drives a taller hero. The row uses `align-items: stretch`. Side by side (≥ 1181 px), the Recently read card has `contain: size`, so its list length never adds to the row height; it stretches to the hero's height and its list fills the card and scrolls. When the cards stack, the list keeps its 270 px cap.
- **Library width.** The #120 width changes are reverted: the columns are back to 1.2fr / 1fr, the gap to 14 px and the breakpoint to 1180 px. The list still holds up to ten books on wide.
- **Badges.** The badges are one `auto-fill` grid of same-size vertical tiles: emblem, name (two lines at most) and when it was earned. They are ordered newest first, and the three newest are tinted and tagged "Latest". The tag doesn't say "New", because the Badges page already uses New for unseen badges. There are 12 tiles at most, and "All badges" opens the rest. The phone card is unchanged.

## Verification

- **Unit, local.** The profile, library, badges and app suites pass (81 tests).
- **Production build, local.** It passes.
- **Playwright.** CI only. `e2e/badges.spec.ts` checks that the first wide tile is tagged Latest.
- **Owner on Dev.** Check the hero and Recently read heights match with 2 and with 10+ recent books.
