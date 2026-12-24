# Admin dashboard: workflow-based redesign

- Issue: [#213](https://github.com/Iqra-platform/Iqra/issues/213). PR: pending (planning only, no code).
- Assignee: agent (Antigravity). Branch: `admin_dashboard_ux_redesign` in its own worktree.
- Status: **Requirements updated after owner review, awaiting final approval.** No implementation, environment or provider changes.
- Next action: owner reviews the updated [prototype.html](prototype.html) and the acceptance criteria below, then approves Phase 1.

## Requirements

### Goal

Turn the admin console from a list of reports and settings into a daily tool that answers, in about 30 seconds: is anything waiting for me, are readers having problems, is capacity at risk, and is cost growing faster than revenue. Every number must say where it comes from.

### Owner decisions (24 December 2026)

- **Tone and language:** Arabic UI copy must be clear, professional Modern Standard Arabic (not colloquial Egyptian), alongside English.
- **Usage lab:** stays as it is under **Operations**. No changes in this work.
- **Revenue page:** stays visible and is labelled **Not connected** until a payment system is built. No placeholder figures.
- **Roles from the start:** owner, support, viewer, enforced by the server.
- **Pagination and filtering:** every list/table (Readers, Protection accounts, Messages, Subscriptions, Coupons, Audit log, Reader timeline, Reader errors, Autopilot decisions) must support server-side filtering, sorting where relevant, numbered pagination, page-size selector, and direct page jump (reusing the existing bounded seek/pagination pattern).
- **Protection drill-down:** every KPI card in Protection (Pending review, Denied in last 7 days, Throttled, Suspended, Potential false positives) and every row in Limit Fit must be clickable and open/filter the exact list of affected accounts.
- **Settings organization & Profiles:** numeric configuration keys live under **Advanced settings** (grouped and searchable), while day-to-day tuning happens via **Settings profiles** (named bundles of deltas, e.g., Early Growth, Balanced, Saver, Emergency) that can be previewed (with diff), applied atomically with a reason, optionally scheduled/auto-reverted, and rolled back from the audit log.
- **Capacity Autopilot (staged, not overengineered):**
  - Phase 1 ships **Settings profiles** (manual apply + rollback) — high value, low complexity.
  - Phase 2 (once daily provider snapshots exist) adds **Autopilot in Recommendation mode** (evaluates provider usage against thresholds like 70%/90%, suggests switching profile in Today + email, owner approves in one click).
  - Phase 2.5 / optional toggle: **Autopilot Automatic mode** with strict guardrails (monthly paid-spend budget cap defaulting to `$0`, hysteresis to prevent flapping, manual override pause, and full audit trail). Real-time per-minute protection remains in the existing Gateway Governor.
- **Provider credentials:** Cloudflare Analytics Read, GCP Monitoring Viewer, Neon API key are approved **in principle for Phase 2**. Each still needs explicit approval before creation.

### Audit of the current console

| Finding | Change |
|---|---|
| 13 items in one flat menu that mixes reports, daily work and settings | 4 groups: Daily work, Business, Operations, Settings |
| Settings split by subsystem across 4 pages, requiring key-by-key edits | One Settings page with tabs: Profiles, Autopilot, Plans, Switches, Advanced settings, Team, Audit |
| The overview does not say whether action is needed. Its Reports tab repeats Usage | **Today** page with an attention list, 4 question tiles, and active operational state |
| Subscriptions, payments and coupons spread over 3 places | Growth and revenue page with tabs |
| No abuse review queue, and aggregate counts cannot be drilled into | **Protection** page: clickable KPI cards → filtered account list with pagination, limit fit with account drill-down, existing limit-reach report |
| No capacity or cost view | **Capacity and cost** page with provider cards and filters |
| Investigating a support message needs many screens | Support inbox with inline reader summary and **Reader 360** |

### Information architecture

| Group | Page | Contents | Roles |
|---|---|---|---|
| Daily work | Today | Attention list (only items needing a decision), 4 tiles, active profile & autopilot status, recent setting changes | all (scoped) |
| Daily work | Messages | Filterable/paginated inbox with diagnosis and reader summary; Campaigns and Support policy as tabs | owner, support |
| Daily work | Readers | Exact-email or ID search, filters, paginated table, Reader 360 (filtered/paginated timeline, usage vs limits, filtered/paginated recent errors, billing, devices, actions) | owner, support (masked) |
| Daily work | Protection | Clickable KPI cards → filtered/paginated account table with suggested class & bulk actions; Limit fit with drill-down; existing "where readers hit limits" report moved unchanged | owner, support |
| Business | Growth and revenue | Growth from our database with filters + GA4 link; Revenue tab shows Not connected; filtered/paginated subscription records; coupons | owner, viewer |
| Business | Capacity and cost | Filterable provider cards with limit type and data-source chips, nearest limit, days to limit, monthly cost table | owner, viewer |
| Operations | Usage lab | Unchanged | owner |
| Settings | Settings | Profiles (preview diff, apply, schedule/auto-revert), Autopilot (Off / Recommend / Auto + budget cap), Plans, Emergency switches, Advanced settings (grouped, searchable numeric keys), Team & roles, Audit with revert | owner |

### Data-source labels

Every metric shows one of: **Provider** (read from the provider API), **Measured** (counted by the Gateway or control plane), **Estimated** (usage × dated price table), **Not connected**. Estimated values are never shown as provider data. Limit types are labelled: hard limit, free allowance, billable, rate limit, internal budget.

### Acceptance criteria (Phase 1)

1. Arabic copy across all new and updated admin surfaces uses clear, professional Modern Standard Arabic; English parity is preserved.
2. The menu shows the four groups and the pages above. The Usage lab page and its behaviour are unchanged.
3. Today shows only actionable items (each with a reason and a link to the page/filter that resolves it), active profile/autopilot status, and an explicit empty state. Opening Today reads saved snapshots only: no Gateway fan-out and no unbounded queries.
4. Every list/table supports filtering and real pagination (numbered pages, page size, total count, direct page jump where applicable) without per-row Gateway calls.
5. A support message opens next to the reader summary. Reader 360 shows status, plan, country, join date, last seen, devices, a filterable/paginated operational timeline, and on-demand usage vs limits in one scoped request. It never shows book titles, notes or file names.
6. Protection KPI cards (Pending review, Denied 7d, Throttled, Suspended, Potential false positives) and Limit Fit rows drill down directly into the filtered, paginated account list. Lifting or applying a restriction requires a reason and is audited.
7. The Revenue tab is visible with the Not connected state and no numbers.
8. Settings provides **Profiles** (create/edit/duplicate, preview diff + estimated impact, apply atomically with mandatory reason, rollback from audit) and moves all raw numeric keys into **Advanced settings** (grouped, searchable, with diff, reason, and double confirmation for sensitive keys). Emergency switches require typed confirmation.
9. Roles: the server enforces capabilities on every admin route. Support sees masked email, cannot change settings/profiles, see cost or revenue, or block, and can request suspension changes for owner approval. Viewer sees aggregates only.
10. Email reveal remains owner-only and audited. Team changes are audited.
11. Arabic RTL and English, desktop and mobile widths, keyboard navigation.
12. Existing settings smoke tests and Admin edge tests still pass, with new tests for role enforcement, profiles, and revert.

### Phases

| Phase | Scope | Effort (1–10) | External changes |
|---|---|---|---|
| 1. Before launch | Navigation, formal Arabic copy, Today, Messages inbox, Reader 360, Protection drill-down + pagination/filters, Revenue Not connected, Settings Profiles + Advanced settings + revert, Roles | 7 | Additive migration for roles and settings profiles (needs approval) |
| 2. At launch | Daily provider snapshot via Worker cron (Cloudflare GraphQL, Cloud Monitoring, Neon project API), Capacity & cost page, **Autopilot (Recommendation mode first, optional Auto mode with `$0` default budget cap)**, last 50 error codes per reader in Gateway, provider-native alerts | 6 | New read-only credentials and a cron (each needs approval) |
| 3. After first subscribers | Play Billing, revenue, cost per active and per paying user, projections | later | Payment provider |

### Not in scope

Rebuilding provider dashboards or logs, billing export to BigQuery, live payment integration, changes to the Usage lab, and any production change.

### Open questions

- Should support suspension requests (and Autopilot recommendations in Phase 2) notify the owner by email, or only appear on Today?
- How long should per-reader error codes be kept (proposed: 14 days)?

## Plan and progress

- [x] Review the current console, knowledge base and provider APIs.
- [x] Owner decisions on the Usage lab, Revenue, roles and credentials.
- [x] Update prototype with formal Arabic, pagination/filters, Protection drill-down, Advanced settings, Settings Profiles, and Capacity Autopilot: [prototype.html](prototype.html).
- [ ] Owner approves the updated prototype, requirements, and Phase 1 acceptance criteria.
- [ ] Phase 1 subtasks and backend migration proposal for roles and profiles.

## Verification and release

- Prototype checked in a headless browser at desktop and mobile widths across Today, Protection (drill-down), Settings Profiles, Settings Autopilot, and Capacity. All figures are synthetic.
- Screenshots: [today.png](today.png), [protection-drilldown.png](protection-drilldown.png), [settings-profiles.png](settings-profiles.png), [settings-autopilot.png](settings-autopilot.png), [capacity.png](capacity.png), [reader-support-mobile.png](reader-support-mobile.png).
- No code, environment, provider or billing changes were made.
