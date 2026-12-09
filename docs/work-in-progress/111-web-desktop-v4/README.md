# Desktop web v4: option A for every page

- Issue [#111](https://github.com/Iqra-platform/Iqra/issues/111); PR to `develop` linked from the issue.
- Assignee: Claude Code. Branch `claude/web-desktop-redesign-b7ec8b`, from `develop` at `ab57ff3`.
- Worktree `G:/Projects/Iqra/.claude/worktrees/web-desktop-redesign-b7ec8b`.
- Stage: In progress → In review once merged to `develop`.

## Requirements

The owner approved option A of the [v4 mockups](../../design/mockups/web-desktop-v4/README.md) for every page on 2026-12-09. Answers to the open questions:

- Stats goes in both the sidebar and the avatar menu.
- No "last highlight" in the Library hero.
- The 7-day forecast, "about N min", goal pace chips and the hit/miss history are in scope.
- The new-goal editor mockup was rejected. A redesign is wanted without another mockup round.

Constraints: wide web (≥ 1024 px) only. Phone and Android unchanged. Arabic/RTL, offline and localization preserved. No changes in `sync/` or `auth/`, where a parallel session is adding a Dev debug panel.

Behaviour and acceptance: [Desktop web](../../features/platform/desktop-web.md).

## Plan and progress

- [x] Shell: sidebar of reading places, avatar account menu, Sign out through the Settings confirmation.
- [x] Library: Resume hero and Also reading, tab highlight fix.
- [x] Notes: one toolbar row with Sort, facet column, hover actions. Removed the old wide list/detail pane.
- [x] Review: Today panel (due, forecast, minutes, split Practice button), compact grouped rows, Later collapsed, paging at 50.
- [x] Stats: one column with a separate Breakdown card on wide, rich goal cards, the calm wide goal editor.
- [x] Unit tests for the new helpers and the menu. Browser scenarios updated for the wide default viewport (1280 px) and `e2e/shell.ts`.
- [x] Docs: feature page, feature index, Unreleased.
- [ ] PR CI (unit, build, Playwright), merge to `develop`, owner review on Dev.

## Verification and release

Local checks:

- 160 focused unit tests pass across the app shell, Library, Review, Notes, Stats, Profile and Settings account.
- `ng build` passes. The initial bundle grew by about 1 kB, and its budget warning already appears on `develop`.
- `stats/heatmap.spec.ts` fails in a UTC+2 local timezone and passes in UTC. It is pre-existing and unrelated.

Playwright browsers aren't installed locally, so PR CI runs the browser suites. Retest on Dev:

- Wide 1024 and 1440 px, in English and in Arabic: the avatar menu (keyboard too), Sign out cancel and confirm, the Library hero with a PDF and an EPUB, tab counts, Notes facets, Sort and hover actions, the Review Today panel and Later/Show more, Stats order, goal cards, and creating and editing goals.
- Below 1024 px and on Android: unchanged.
