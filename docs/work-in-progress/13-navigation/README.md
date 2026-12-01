# #13 Five-tab navigation: Library, Notes, Review, Community, Profile

- Issue: [#13](https://github.com/Iqra-platform/Iqra/issues/13). PR: not opened yet.
- Assignee: Claude Code (agent), for Ibrahim Diab. Branch: `feature/nav-five-tabs`, from `develop` at `13a85b1`.
- Worktree: `../Iqra-nav`.
- Effort: 5/10. Type: enhancement.
- Status: round 2 mockups ready. **Next action:** the owner confirms the open questions below and approves the acceptance criteria. No app code changes before that.

## Requirements (draft, awaiting owner approval)

Scope (the owner confirmed on 2026-12-01): the new navigation structure only. That means the tab bar, a new Profile, Settings behind a gear, and the Community and Badges placeholders. Library, Notes and Review screens are not redesigned.

**Today:** the tabs are Profile, Library, Notes, Review and Stats, with Profile first. Profile is really the Settings page, and `/settings` redirects to it.

**Proposed:**
1. **Tab bar.** Tabs in this order: Library, Notes, Review, Community, Profile. Library is first and stays the landing screen. Review keeps its due-count badge.
2. **Profile.** Shows the avatar or initial, the name and the sync status. A gear opens Settings. Reading stats and a Badges "Coming soon" card follow; the layout depends on which option the owner picks.
3. **Stats.** All existing stats features stay: goals, overview, activity charts, heat map and categories. With option A, the full stats page moves to `/profile/stats`, and `/stats` redirects there.
4. **Settings.** A real route again (`/settings`), with a back button to Profile. It keeps the current sections: Account, Appearance, Storage, Reminders, Data and About. Downloads moves to `/settings/downloads`, and the old `profile/*` links redirect.
5. **Community.** A "Coming soon" screen for Circles and Leaderboard. It has no working controls, needs no network calls and works offline.
6. **Badges.** "Coming soon" only, until [#14](https://github.com/Iqra-platform/Iqra/issues/14) lands.
7. **Copy.** English and Arabic copy for every new label, with RTL mirroring.

Owner picks (2026-12-01): **Profile A** and **Community 2**. Profile A changes: no Downloads row; the summary shows the Overview tiles only (today time, today pages, current streak, longest streak) plus the next goal; "All stats" opens the current Stats page unchanged. Round 2 mockup: [mockups/round2-profile-a-community-2.png](mockups/round2-profile-a-community-2.png).

Round 1 mockups: [mockups/navigation-options.png](mockups/navigation-options.png) (source: `navigation-options.html`).
- Profile A: a hub with a weekly summary and "All stats" (recommended).
- Profile B: a Stats | Badges switch.
- Profile C: one long scroll.
- Community 1: an overview screen (recommended).
- Community 2: Circles | Leaderboard tabs with a faded preview.

### Draft acceptance criteria
- [ ] All five tabs open the intended screens, in the order above, and the active tab is highlighted.
- [ ] The gear on Profile opens Settings, and Back returns to Profile. Every existing settings action is still reachable.
- [ ] Every existing stat and goal action can be found from Profile.
- [ ] Community and Badges show "Coming soon" with no broken or dead controls, including offline.
- [ ] Deep links keep working (`/stats`, `/settings`, `/profile/downloads`, `/profile?legal=privacy`), redirecting where needed.
- [ ] On Android, Back from Settings or Stats returns to Profile, and Back from a tab root follows the current app behaviour.
- [ ] Arabic/RTL: the tab order, chevrons and layout mirror correctly, and there are no clipped labels with five tabs on a 360px-wide screen.
- [ ] The onboarding tour targets (`data-tour-target`) still point at valid tabs.

### Open questions for the owner
1. Which goal counts as the "next goal": the unfinished goal whose period ends soonest (proposed), or the one closest to being done? With no goals, show a "Set a goal" link.
2. Where does Downloads go: a row in Settings > Storage (proposed), or remove it?
3. Should Profile show the display name and an avatar initial only, with photo upload left for later?

## Plan and progress
- [x] Worktree and branch; mockups.
- [ ] The owner approves the options and the acceptance criteria.
- [ ] Implementation plan, then the tab bar and routes, Profile, Settings route, Community page, copy, and unit and e2e updates.
- [ ] Update `docs/features.md` and the CHANGELOG under Unreleased.

## Verification and release
Not started.
