# Five-tab navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tabs Profile · Library · Notes · Review · Stats with Library · Notes · Review · Community · Profile. Profile becomes a hub, Settings moves behind a gear, and Community and Badges show "Coming soon".

**Architecture:** Routing and the tab list live in `app.routes.ts` and `app.ts`. Today's Profile page (the settings sections) moves to a new `SettingsPage` at `/settings`. A new `ProfilePage` shows identity, an overview summary and a Badges placeholder. The Stats page is reused unchanged at `/profile/stats`, with a back arrow added. Two pure functions are pulled out of existing code so Profile and Stats share them: `todayOverview` from `StatsPage.todayTiles`, and `nextGoal` from `greeting.ts` `goalLine`.

**Tech Stack:** Angular (standalone, signals, OnPush), Vitest unit tests next to the code, Playwright e2e in `app/e2e`.

**Spec:** [docs/work-in-progress/13-navigation/README.md](../../work-in-progress/13-navigation/README.md). Mockup: `mockups/round2-profile-a-community-2.png`.

## Global Constraints

- **Tab order:** Library, Notes, Review, Community, Profile. Library stays the landing route (`''` redirects to `library`). Review keeps its due badge.
- **Copy:** every new string goes through `translate(en, ar)`. RTL mirrors through existing logical CSS. Use no new colours; only existing tokens (`--surface`, `--surface-2`, `--accent`, `--muted`, `--line`).
- **Offline:** Community and Badges make no network calls and have no working controls.
- **Profile summary:** the Overview only, with unfiltered data. That is today time and today pages (with daily-goal bars), current streak and longest streak, plus one **next goal**.
- **Next goal:** the first unreached goal, ordered by period `day → week → month → year` (`GOAL_PERIODS`). Goals whose category is deleted are skipped. If every goal is reached, show the first one marked reached. If there are no goals, show a "Set a goal" link to `/profile/stats`.
- **No Downloads row on Profile.** Downloads lives under Settings › Storage at `/settings/downloads`.
- **Avatar:** the existing picture or initial. No upload.
- **Old links still work:** `/stats` → `/profile/stats`, `/profile/downloads` → `/settings/downloads`, `/profile/privacy` → `/settings?legal=privacy`, `/profile/terms` → `/settings?legal=terms`.
- **Settings page:** keeps today's inline sections, in the same order, plus the "Show intro again" button. It does not split into the per-section panels from the round 1 sketch; that's my call to limit risk, and it's flagged in the handoff.

## Review Focus

1. **Android Back with no history** (a deep link to `/settings/downloads`, `/settings` or `/profile/stats`) should step up one level: Downloads → Settings → Profile, and Stats → Profile. It should not jump to Library.
2. **Arabic at 320px** with five tabs: labels must not clip or overflow sideways. "المجتمع" and "الملف الشخصي" are the long ones, so the tab label for Profile in Arabic uses `الملف` if it overflows. Pinned by an e2e test.
3. **Goals whose category was deleted**, or with `target <= 0`, must not become the next goal.
4. **A new reader with no sessions and no goals**: Profile shows zeros, "0 days" and the "Set a goal" link, not an empty card or an error.
5. **The onboarding tour's last step** must point at a tab that exists. Today it targets `stats`, which is removed.

---

### Task 1: Shared `nextGoal` and `todayOverview`

**Files:**
- Create: `app/src/app/stats/next-goal.ts`, `app/src/app/stats/next-goal.spec.ts`
- Create: `app/src/app/stats/overview.ts`, `app/src/app/stats/overview.spec.ts`
- Modify: `app/src/app/pages/library/greeting.ts` (`goalLine` uses `nextGoal`)
- Modify: `app/src/app/stats/stats.page.ts` (`todayTiles` uses `todayOverview`; drop `dailyTarget`)

**Interfaces:**
- Produces:
  ```ts
  export interface GoalInput { goals: Goal[]; categories: Category[]; sessions: ReadingSession[]; books: Book[]; now: number; weekStartsOn: WeekStartsOn }
  export interface NextGoal { goal: Goal; period: GoalPeriod; value: number; pct: number; reached: boolean }
  export function nextGoal(i: GoalInput): NextGoal | null
  export interface OverviewTile { key: 'time' | 'pages'; label: string; value: string; sub: string; pct: number | null }
  export function todayOverview(sessions: ReadingSession[], goals: Goal[], now: number, weekStartsOn: WeekStartsOn): OverviewTile[]
  ```

- [ ] **Step 1: Write the failing tests** in `next-goal.spec.ts`:
  - `returns null with no goals`
  - `prefers an unreached daily goal over a weekly one`: day goal with 10/30 pages and week goal with 0/100. Expect `period === 'day'`.
  - `skips a reached daily goal and returns the weekly one`
  - `returns the first goal with reached: true when all are reached`
  - `ignores goals whose category is deleted and goals with target 0`
  - `pct is clamped to 100 and rounded`

  Also write `overview.spec.ts`: `today tiles show time and pages with no goal` (`sub === L.overview.noGoal`, `pct === null`), and `a daily time goal of 60 with 30 minutes read gives pct 50`.
- [ ] **Step 2: Run them and check they fail.** Run `npx vitest run src/app/stats/next-goal.spec.ts src/app/stats/overview.spec.ts` from `app/`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement both functions** by moving the logic out of `greeting.ts` `goalLine` (the period loop) and `StatsPage.todayTiles`/`dailyTarget` unchanged. Then make `goalLine` call `nextGoal`, and make `StatsPage.todayTiles` call `todayOverview(this.sessions(), goals, this.now(), this.weekStartsOn())`. This keeps the filtered sessions, as today.
- [ ] **Step 4: Run the new specs plus `greeting.spec.ts` and `stats.page.spec.ts`.** Expected: all PASS, with existing behaviour unchanged.
- [ ] **Step 5: Commit** with the message "Extract nextGoal and todayOverview for reuse".

### Task 2: Settings page and route moves

**Files:**
- Create: `app/src/app/settings/settings.page.ts` (+ `settings.page.spec.ts`). Move `SECTIONS`, `SectionHost`, the section markup and styles, and the "Show intro" button from `profile/profile.page.ts`. Add a header with `<a class="back" iqraBack="/profile">` and an `<h1>` showing `SETTINGS_COPY.title`.
- Modify: `app/src/app/app.routes.ts`. Make `settings` load `SettingsPage`. Add `settings/downloads` → `DownloadsPage`. Point `profile/downloads` → `/settings/downloads`, and `profile/privacy|terms` → `/settings?legal=…`.
- Modify: `app/src/app/settings/downloads.page.ts`, changing `iqraBack="/profile"` to `"/settings"`.
- Modify: `app/src/app/settings/storage.section.ts`, changing `routerLink` to `/settings/downloads`.
- Modify: `app/src/app/app.ts` `onNativeBack`, replacing the fallback with `backFallback(route)`. That function returns `/settings` for `/settings/downloads…`, `/profile` for `/settings…` and `/profile/stats…`, and otherwise `/library`.
- Tests: `app/e2e/settings.spec.ts` and `app/e2e/navigation.spec.ts`.

**Interfaces:**
- Produces: `export function backFallback(url: string): string`, in `app/src/app/ui/back-fallback.ts`.

- [ ] **Step 1: Write the failing tests:**
  - `back-fallback.spec.ts` cases: `'/settings/downloads'→'/settings'`, `'/settings?legal=terms'→'/profile'`, `'/profile/stats'→'/profile'`, `'/notes'→'/library'`.
  - Rewrite the e2e test `/settings still opens the Profile page` as `/settings opens Settings with a back arrow to Profile`.
  - Rewrite `Manage downloads' back arrow returns to the Profile page` as `…returns to Settings`.
  - Add `deep link /profile/downloads lands on /settings/downloads`.
- [ ] **Step 2: Run** `npx vitest run src/app/ui/back-fallback.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the changes listed under Files.
- [ ] **Step 4: Run the unit specs** for `back-fallback`, `settings.page` and `app`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Move settings to /settings behind Profile".

### Task 3: Profile hub

**Files:**
- Rewrite: `app/src/app/profile/profile.page.ts`. It has:
  - A header with the avatar, name and email, plus a gear `<a routerLink="/settings" data-testid="open-settings">` labelled `SETTINGS_COPY.title`, using `icon('gear')`.
  - Then `<iqra-profile-summary>`, then the Badges card.
- Create: `app/src/app/profile/profile-summary.component.ts` (+ spec). It shows:
  - An "Overview" card heading with an `All stats` link to `/profile/stats` (`data-testid="all-stats"`).
  - Four tiles: the two from `todayOverview` with unfiltered sessions, then current and longest streak from `streaks()`.
  - A next-goal row (`data-testid="next-goal"`) showing the goal text, its scope line and a progress bar. With no goal, a `Set a goal` link (`data-testid="set-goal"`) to `/profile/stats`.
  - The goal text reuses the wording of `StatsPage.goalRows`. Move that text builder to `stats/goal-text.ts` as `goalText(goal, value, categories): { text: string; scope: string }`.
- Create: `app/src/app/profile/profile-copy.ts`, with these strings:
  - `overview` (reuse `STATS_COPY.overview.title`)
  - `allStats: translate('All stats', 'كل الإحصاءات')`
  - `nextGoal: translate('Next goal', 'الهدف التالي')`
  - `setGoal: translate('Set a goal', 'حدّد هدفًا')`
  - `badges: translate('Badges', 'الأوسمة')`
  - `soon: translate('Coming soon', 'قريبًا')`
  - `badgesBody: translate('Earn badges for streaks, finished books and reviews.', 'اكسب أوسمة على الاستمرار وإنهاء الكتب والمراجعات.')`
  - `allReached: translate('Goal reached', 'تحقق الهدف')`
- Modify: `app/src/app/app.routes.ts`. Add `profile/stats` → `StatsPage`, and make `stats` redirect to `/profile/stats`.
- Modify: `app/src/app/stats/stats.page.ts`. Add `<a class="back" iqraBack="/profile">` before the `<h1>`, styled like the downloads header. Nothing else changes.

- [ ] **Step 1: Write the failing tests** in `profile-summary.component.spec.ts`, using a fake DB the way `stats.page.spec.ts` does:
  - `shows 0 values and Set a goal for a new reader`
  - `shows the daily goal as next goal before a weekly one`
  - `All stats links to /profile/stats`

  In `profile.page.spec.ts`: `gear links to /settings`, `shows a Badges card marked Coming soon`, and `has no Downloads link`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** The summary uses the same `repo.liveResult` queries as `StatsPage` for sessions, books, categories and goals. Tiles use a 2×2 grid. The Badges card has four dashed circles with `aria-hidden="true"`, the "Coming soon" pill, and the body text. It has no buttons.
- [ ] **Step 4: Run the specs.** Expected: PASS.
- [ ] **Step 5: Commit** with the message "Add Profile hub with overview, next goal and badges placeholder".

### Task 4: Community page and the new tab bar

**Files:**
- Create: `app/src/app/community/community.page.ts` (+ spec), plus `community-copy.ts`. The page has:
  - An `<h1>` reading Community.
  - A two-option segmented control (`role="tablist"`, buttons with `role="tab"` and `aria-selected`) for Circles | Leaderboard, defaulting to Circles.
  - A panel per tab with a "Preview" label, two faded example rows (`aria-hidden="true"`), a "Coming soon" pill, a title and a body.
  - A privacy note under the panels.
- Copy:
  - Circles body: `Small groups reading the same book, sharing notes and keeping each other going.` / `مجموعات صغيرة تقرأ الكتاب نفسه وتتشارك الملاحظات ويشجّع بعضها بعضًا.`
  - Leaderboard body: `See how your reading time compares with friends each week.` / `قارن وقت قراءتك بأصدقائك كل أسبوع.`
  - Privacy note: `Nothing is shared until you choose to join.` / `لا تتم مشاركة أي شيء حتى تختار الانضمام.`
  - Preview label: `Preview` / `معاينة`.
  - Example rows (illustrative): Circles shows `Book club · 6 readers` and `Weekend reading circle · 12 readers`. Leaderboard shows ranks 1–3 with `Reader` names and minutes.
- Modify: `app/src/app/ui/icons.ts`. Add `community` (two-person outline, matching the mockup).
- Modify: `app/src/app/ui/copy.ts` `nav`. Add `community: translate('Community', 'المجتمع')` and remove `stats` only if nothing else uses it. `StatsPage.title` uses it, so keep it.
- Modify: `app/src/app/app.ts` `tabs`, in this order: `/library` (library), `/notes` (notes), `/review` (cards), `/community` (community), `/profile` (user).
- Modify: `app/src/app/app.routes.ts`. Add `community` with `loadComponent` and `signedInGuard`.
- Modify: `app/src/app/onboarding/onboarding-copy.ts`. Change the last step's `id` to `'profile'`, with title `Profile` / `الملف الشخصي` and body `Your stats, goals and settings.` / `إحصاءاتك وأهدافك وإعداداتك.`
- Modify: `app/src/app/app.css`. Only if needed, so five labels fit at 320px: allow `.tab span` to ellipsis with `max-width: 100%`.
- Tests:
  - New `app/e2e/community.spec.ts`: switches tabs, has no links or buttons other than the tab switch, and shows "Coming soon" offline (`context.setOffline(true)`).
  - Update `app/e2e/resilience.spec.ts`: open Stats via Profile › All stats, and `/stats` redirects to `/profile/stats` with the Stats heading.
  - Update `app/e2e/library.spec.ts`: add a check that the 320px no-sideways-scroll test passes in Arabic with the five tabs.
  - Update `app/e2e/navigation.spec.ts`: tabs in order, and Android Back from `/profile/stats` deep link → `/profile`.

- [ ] **Step 1: Write the failing tests.**
  - `community.page.spec.ts`: `defaults to Circles`, `switching to Leaderboard shows its panel`, `has no controls besides the two tabs`.
  - `app.spec.ts`: `tabs are Library, Notes, Review, Community, Profile in order`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the changes listed under Files.
- [ ] **Step 4: Run** `npx vitest run` (whole unit suite) and `npx playwright test e2e/community.spec.ts e2e/navigation.spec.ts e2e/settings.spec.ts --trace off`. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Add Community tab and reorder the tab bar".

### Task 5: Docs and release notes

**Files:** `docs/features.md` (Navigation, Profile, Settings, Stats, Community entries and their entry points and tests), `CHANGELOG.md` under Unreleased, and `docs/work-in-progress/13-navigation/README.md` (progress and verification).

- [ ] **Step 1: Update the docs.** Add this CHANGELOG line: "New tab bar: Library, Notes, Review, Community and Profile. Profile shows today's reading, your streaks and your next goal, with all stats one tap away; Settings now opens from the gear on Profile. Community and Badges are coming soon."
- [ ] **Step 2:** Run `npm run build` from `app/`. Expected: success with no budget errors.
- [ ] **Step 3: Commit, push, and open a PR to `develop`.** Record the tested commit and the pending checks (Android Back on a device, Arabic at 360px, and the owner's acceptance on the Dev build).
