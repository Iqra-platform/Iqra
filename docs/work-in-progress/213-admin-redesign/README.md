# Admin dashboard: workflow-based redesign

- Issue: [#213](https://github.com/Iqra-platform/Iqra/issues/213). Deferred Autopilot backlog item: [#214](https://github.com/Iqra-platform/Iqra/issues/214).
- Assignee: agent (Antigravity). Branch: `admin_dashboard_ux_redesign` in its own worktree.
- Status: **Phase 1 frontend complete — opening PR to `develop`.**
- Next action: verify PR CI, merge to `develop`, confirm `deploy-admin-dev.yml`, and hand off Dev test steps.

## Requirements

### Goal

Turn the admin console from a list of reports and settings into a daily tool that answers, in about 30 seconds: is anything waiting for me, are readers having problems, is capacity at risk, and is cost growing faster than revenue. Every number must say where it comes from.

### Owner decisions (24 December 2026)

- **Tone and language:** Arabic UI copy uses clear, professional Modern Standard Arabic (not colloquial Egyptian), alongside English.
- **Usage lab:** stays as it is under **Operations**. No changes in this work.
- **Revenue page:** stays visible and is labelled **Not connected** until a payment system is built. No placeholder figures. (Existing test ledger `/admin/orders` remains reachable inside a collapsible test-ledger view.)
- **Roles from the start:** owner, support, viewer, enforced by the server (backend additive migration pending separate approval).
- **Pagination and filtering:** every list/table supports filtering, numbered pagination, page-size selector, and direct page jump via `AdminPagination`.
- **Protection drill-down:** every KPI card in Protection and every row in Limit Fit is clickable and filters the exact list of affected accounts.
- **Settings Profiles & Advanced Settings:**
  - Profiles must cover **ALL** configuration keys in `app/admin/settings-catalog.json` (Reading sync, Books & transfers, Sessions & devices, Governor & protection ladder, Analytics & overage, Feature switches, and any future plan-scoped feature flags or numeric limits such as circles/stats).
  - Entirely data-driven from `settings-catalog.json` so future features automatically appear in Advanced Settings and Profiles without UI rewrites.
  - Custom profiles are stored locally in this browser (`localStorage`, versioned key) with JSON export/import and an explicit notice until Control Plane profile storage is enabled.
- **Capacity Autopilot:** deferred to backlog issue [#214](https://github.com/Iqra-platform/Iqra/issues/214). Not implemented in Phase 1.
- **Provider credentials:** Cloudflare Analytics Read, GCP Monitoring Viewer, Neon API key are approved **in principle for Phase 2**. Each still needs explicit approval before creation.

### Information architecture

| Group | Page | Contents |
|---|---|---|
| Daily work | Today | Actionable attention list (saved snapshots only, zero Gateway fan-out), 4 question tiles, active profile & quick links |
| Daily work | Messages | Inbox (`iqra-admin-support`), Campaigns (`iqra-admin-campaigns`), Reply policy (`iqra-admin-support-policy`) as tabs |
| Daily work | Readers | Exact-email or ID search, filters, paginated table, expandable private details |
| Daily work | Protection | Clickable KPI cards → filtered/paginated account table; Limit fit with account drill-down; existing "where readers hit limits" report moved unchanged |
| Business | Growth and revenue | Growth summary + countries + GA4 note; Revenue tab (`Not connected` + optional test ledger); Subscriptions; Coupons |
| Business | Capacity and cost | Honest Phase 1 provider cards (`Not connected · Phase 2`), limit types, official console links, shortcut to Usage lab |
| Operations | Usage lab | Unchanged (`app/admin/dev-usage-lab.*` untouched) |
| Settings | Settings | Profiles (built-in + custom, diff across all catalog keys, apply sequentially per scope with reason), Plans, Feature switches, Advanced settings (grouped, searchable, modified-only filter, reset to default), Audit log |

### Phases

| Phase | Scope | Effort (1–10) | External changes |
|---|---|---|---|
| 1. Before launch (in progress) | 4-group navigation, formal Arabic copy, Today, Messages tabs, Protection drill-down, Revenue Not connected, Settings Profiles + Advanced settings, Capacity honest state | 6 | None for frontend; roles/profiles DB migration requires separate approval |
| 2. At launch | Daily provider snapshot via Worker cron (Cloudflare GraphQL, Cloud Monitoring, Neon project API), live Capacity & cost data, last 50 error codes per reader in Gateway, provider-native alerts | 5 | New read-only credentials and cron (separate approval) |
| 3. After first subscribers | Play Billing, revenue, cost per active and per paying user, projections | later | Payment provider |
| Backlog ([#214](https://github.com/Iqra-platform/Iqra/issues/214)) | Capacity Autopilot | 6 | Depends on Phase 1 profiles + Phase 2 snapshots |

## Plan and progress

- [x] Review current console, knowledge base and provider APIs.
- [x] Owner decisions & prototype review ([prototype.html](prototype.html)).
- [x] Create Autopilot backlog issue ([#214](https://github.com/Iqra-platform/Iqra/issues/214)).
- [x] Implement data-driven catalog helpers & Settings Profiles (`settings.ts`, `profiles.ts`).
- [x] Implement Today, Protection, Capacity views (`today.*`, `protection.*`, `capacity.*`).
- [x] Consolidate navigation, tabs, copy and styles (`main.ts`, `settings.html`, `reports.*`, `customers.*`, `campaigns.html`, `support.html`, `styles.css`).
- [x] Update `app/admin/settings.smoke.mjs` and verify `ng build admin`, edge tests, and Playwright smoke suite.
- [x] Package 1 — Service Health Hub in Capacity (`schemaVersion: 3`): parallelized provider telemetry, Cloudflare Workers per-script breakdown + 7d trend, Durable Objects isolated SQLite `rowsWritten`/`rowsRead` + `GB-s` duration + `storedBytes` + 7d trend, Cloud Run 24h 4xx/5xx/latency/cold-start/CPU/memory/instances, Drive Monitoring 4xx/5xx/latency + 7d governor trend, Neon written bytes + endpoint counts, internal `ingest_dead_letters`, unified service health table, and live Today health alerts.
- [x] Package 2 — GA4 Product Health Hub (`/admin/analytics/ga4`): parallelized queries + `?refresh=true`, `stickinessPct` (DAU/MAU), returning users, 14-day trend, platforms (`app_surface` / OS fallback), app versions, offline replay share, operations success/failure & reasons, and feature adoption ranking with graceful Custom Dimension detection.
- [x] Admin v4 UX/SRE/Business Redesign (`feat/admin-v4-ux-redesign`):
  - **Backend fix (`iqra-backend` PR `#91`)**: switched `AdminCapacityController` and `AdminGa4Controller` `IO_POOL` executors to `Executors.newVirtualThreadPerTaskExecutor()`, removed `@Transactional` from `refresh(...)`, and tightened upstream HTTP timeouts to `5s` to eliminate the 25.5s `/admin/capacity/refresh` thread-pool starvation timeout.
  - **Capacity & Cost**: removed bulky top hero banner card & Phase 2 subtitle; added compact inline header bar (`Last updated` + `↻ Refresh`); clean total summary chip in Monthly Cost without dead `Revenue comparison` row.
  - **Today**: compact top bar with active profile pill + `↻ Refresh`; 4 clickable executive KPI tiles (Registered readers, System health derived from Capacity `health`, Open queue, Nearest infra limit + cost).
  - **Messages**: quick status filter pills above Inbox; single status pill in thread header; conditional `Reason for reopening` only when reopening a `closed` ticket; clean inline helper text in Campaigns (no `!` circles).
  - **Readers**: removed dead `On demand` column & noisy 3rd-line UUID; clickable rows with single `View account` CTA; localized human-readable limit names in `More filters`.
  - **Protection**: consolidated 3 tabs → 2 (`Affected accounts` with clickable KPI cards acting directly as filters; `Limit analysis & fit` unifying limit report + fit badges + Limit Detail popup modal + collapsible Sync by route).
  - **Growth & Revenue**: consolidated 6 tabs → 4 (`Product & growth` default unifying live DB Registered Accounts + GA4 Overview/Operations/Features/Countries + first-party fallback; `Subscriptions`; `Coupons` with Create/Pause popup modal; `Revenue` compact dignified `Not connected` card + test ledger toggle); scoped `Reporting period` date bar strictly to date-filtered views.
  - **Settings & Audit**: stripped internal jargon (`settings-catalog.json`, `admin_users`); Profile cards with 1 primary CTA + `⋯` overflow menu; accessible toggle switches in Feature switches (emergency `OFF` confirmation preserved); inline muted descriptions in Advanced settings; collapsible role permissions matrix in Team & roles; `Action type` dropdown in Audit log.
  - `app/admin/dev-usage-lab.*` and its edge routes remain completely untouched.
- [x] Admin v4.1 Polish (`feat/admin-v4-1-polish` + `iqra-backend` PR `#92`):
  - **Campaigns**: 2×2 balanced `.form-grid` inside a matching white `.report-card`.
  - **Wording**: removed all Arabic occurrences of `لقطة` / `اللقطة` / `لقطات` across `app/admin/` in favor of clearer operational wording (`بانتظار التحديث` / `آخر تحديث` / `بيانات المزوّدين`).
  - **Protection & Reader 360**: stable canonical row ordering across thresholds, Fit badge anchored strictly to denials and high-threshold (`>= 90%`) saturation, and explicit distinction between historical report peaks vs live current-window counters.
  - **GA4 Product Health**: dynamic period switcher (`Today / 7d / 28d / 90d`) wired to `/admin/analytics/ga4?days=…` while preserving true `DAU/WAU/MAU`; 4 crisp executive KPI cards; `Affected users` column + per-reason user counts in Operations health; zero-failure UI feature clicks filtered out on backend.
  - **Capacity Service Health**: structured `.detail-chip` badges in `Key details`, with durations `>= 1000ms` formatted cleanly in seconds (`58.3s`).
  - **Advanced Settings**: byte limits edited and displayed in `MB` with inline unit badges, human-readable hints (`= 1.5 GB`, `= 1 ساعة`), human-formatted ranges, and human diff summaries in Pending bar / Review dialog / Profile preview.
  - **Reader 360 RTL Email Reveal**: switched `.info-grid` to a balanced 2×2 layout with wrapping `.email-chip` — zero clipping and zero horizontal scrollbar.

## Verification and release

- Local verification (all passing, zero warnings):
  - `npx --no-install ng build admin` — exit 0 (`main.js` 571.67 kB, `styles.css` 30.12 kB).
  - `node --test admin/edge/*.test.mjs` — 8/8 pass.
  - `node admin/settings.smoke.mjs` — pass (Today zero-POST, 4-group sidebar, Growth & revenue, Revenue Not connected + test ledger, Coupons, Capacity, Protection KPI drill-down, Readers pagination, Settings Profiles, Advanced settings search/save/reload, Feature switches, Plans CRUD, Arabic RTL & 390px mobile, Messages Inbox & Campaigns).
- `app/admin/dev-usage-lab.*` and its edge routes are untouched.
- Visually inspected rendered desktop & mobile RTL screenshots after polish fixes (sidebar label clipping, Import JSON button styling, mobile RTL input width).
- No backend, Cloudflare, Google Cloud, or billing changes.
