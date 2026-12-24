# Admin dashboard: workflow-based redesign

- Issue: [#213](https://github.com/Iqra-platform/Iqra/issues/213). PR: pending (planning only, no code).
- Assignee: agent (Antigravity). Branch: `admin_dashboard_ux_redesign` in its own worktree.
- Status: **Requirements proposed, awaiting owner approval.** No implementation, environment or provider changes.
- Next action: owner reviews [prototype.html](prototype.html) and the acceptance criteria below, then approves Phase 1.

## Requirements

### Goal

Turn the admin console from a list of reports and settings into a daily tool that answers, in about 30 seconds: is anything waiting for me, are readers having problems, is capacity at risk, and is cost growing faster than revenue. Every number must say where it comes from.

### Owner decisions (24 December 2026)

- The **Usage lab** (Dev measurement of a test account and projected total cost) stays as it is under **Operations**. No changes in this work.
- The **Revenue** page stays visible and is labelled **Not connected** until a payment system is built. No placeholder figures.
- **Roles from the start**: owner, support, viewer, enforced by the server. A team member may be added later.
- Provider read credentials (Cloudflare Analytics Read, GCP Monitoring Viewer, Neon API key) are approved **in principle for Phase 2**. Each still needs the normal approval before it is created.

### Audit of the current console

| Finding | Change |
|---|---|
| 13 items in one flat menu that mixes reports, daily work and settings | 4 groups: Daily work, Business, Operations, Settings |
| Settings split by subsystem across 4 pages | One Settings page with tabs: limits, switches, advanced, team, audit |
| The overview does not say whether action is needed. Its Reports tab repeats Usage | **Today** page with an attention list and 4 question tiles |
| Subscriptions, payments and coupons spread over 3 places | Growth and revenue page with tabs |
| No abuse review queue, although the knowledge base lists it before launch | **Protection** page: review queue, limit fit, existing limit-reach report |
| No capacity or cost view | **Capacity and cost** page with provider cards |
| Investigating a support message needs many screens | Support inbox with an inline reader summary and **Reader 360** |

### Information architecture

| Group | Page | Contents | Roles |
|---|---|---|---|
| Daily work | Today | Attention list (only items needing a decision), 4 tiles, recent setting changes | all (scoped) |
| Daily work | Messages | Inbox with diagnosis and reader summary; Campaigns and Support policy as tabs | owner, support |
| Daily work | Readers | Exact-email or ID search, filters, Reader 360 (timeline, usage vs limits, recent errors, billing, devices, actions) | owner, support (masked) |
| Daily work | Protection | Review queue with suggested class, limit fit, existing "where readers hit limits" report moved unchanged | owner, support |
| Business | Growth and revenue | Growth from our database, a GA4 link for retention; Revenue tab shows Not connected; subscription records; coupons | owner, viewer |
| Business | Capacity and cost | Provider cards with limit type and data-source chips, nearest limit, days to limit, monthly cost table | owner, viewer |
| Operations | Usage lab | Unchanged | owner |
| Settings | Settings | Limits per plan with last-7-day denial rate, emergency switches, advanced (collapsed), team and roles, audit with revert | owner |

### Data-source labels

Every metric shows one of: **Provider** (read from the provider API), **Measured** (counted by the Gateway or control plane), **Estimated** (usage × dated price table), **Not connected**. Estimated values are never shown as provider data. Limit types are labelled: hard limit, free allowance, billable, rate limit, internal budget.

### Acceptance criteria (Phase 1)

1. The menu shows the four groups and the pages above. The Usage lab page and its behaviour are unchanged.
2. Today shows only actionable items, each with a reason and a link to the page that resolves it, and an explicit empty state. Opening Today reads saved snapshots only: no Gateway fan-out and no unbounded queries.
3. A support message opens next to the reader summary. Reader 360 shows status, plan, country, join date, last seen, devices, an operational timeline (limit events, suspensions, admin actions, messages, related setting changes) and on-demand usage vs limits in one scoped request. It never shows book titles, notes or file names.
4. Protection lists throttled, suspended and flagged accounts with trigger, limit, time remaining and a suggested class (heavy legitimate, app-version issue, suspicious). It shows, per limit, the percentage of active readers denied and the subscriber share. Lifting or applying a restriction needs a reason and is audited.
5. The Revenue tab is visible with the Not connected state and no numbers.
6. Settings merges the current setting pages. A save shows the before/after diff and expected impact, requires a reason, and requires typed confirmation for emergency switches and advanced keys. Each audit row for a setting can be reverted, and the revert is itself audited.
7. Roles: the server enforces capabilities on every admin route. Support sees masked email, cannot change settings, see cost or revenue, or block, and can request suspension changes for owner approval. Viewer sees aggregates only. Hiding UI elements is cosmetic, not the control.
8. Email reveal remains owner-only and audited. Team changes are audited.
9. Arabic RTL and English, desktop and mobile widths, keyboard navigation.
10. Existing settings smoke tests and Admin edge tests still pass, with new tests for role enforcement and revert.

### Phases

| Phase | Scope | Effort (1–10) | External changes |
|---|---|---|---|
| 1. Before launch | Navigation, Today, Messages inbox, Reader 360, Protection queue and limit fit, Revenue Not connected, merged Settings with diff, reason and revert, roles | 6 | Additive migration for roles and capabilities (needs approval) |
| 2. At launch | Daily provider snapshot via a Worker cron (Cloudflare GraphQL, Cloud Monitoring, Neon project API), Capacity and cost page, last 50 error codes per reader in the Gateway, provider-native alerts | 5 | New read-only credentials and a cron (each needs approval) |
| 3. After first subscribers | Play Billing, revenue, cost per active and per paying user, projections | later | Payment provider |

### Not in scope

Rebuilding provider dashboards or logs, billing export to BigQuery, live payment integration, changes to the Usage lab, and any production change.

### Open questions

- Should support suspension requests notify the owner by email, or only appear on Today?
- How long should per-reader error codes be kept (proposed: 14 days)?

## Plan and progress

- [x] Review the current console, knowledge base and provider APIs.
- [x] Owner decisions on the Usage lab, Revenue, roles and credentials.
- [x] Clickable prototype: [prototype.html](prototype.html). Use the role selector, or `?role=support`, `?page=capacity`.
- [ ] Owner approves the requirements and acceptance criteria.
- [ ] Phase 1 subtasks and backend migration proposal for roles.

## Verification and release

- Prototype checked in a headless browser at desktop and mobile widths for owner, support and viewer roles. All figures are synthetic.
- No code, environment, provider or billing changes were made.

- Screenshots: [today.png](today.png), [capacity.png](capacity.png), [reader-support-mobile.png](reader-support-mobile.png) (support role, narrow width).
