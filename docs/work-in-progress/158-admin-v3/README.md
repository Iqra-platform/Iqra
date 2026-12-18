# Admin V3

Status: A0 baseline checked. First-slice criteria and backend direction approved by the owner. Codex owns `codex/admin-v3`. [Issue #158](https://github.com/Iqra-platform/Iqra/issues/158). Design V3 and flexible whole-month coupons are approved. No environment changes.

## Baseline checked

- App develop at `1b2c7b6f300869f8b09fc44b9585259714456d89` has no `app/admin`. [Draft PR 142](https://github.com/Iqra-platform/Iqra/pull/142) has that surface at `6cb8595f74d62c4c4c5d2567fc716cd175342539`. GitHub shows passing Admin, browser and verify checks on the existing head. A three-way preview found both sides changed the source index and control-plane references. Recheck the base and CI before integration. [Issue 139](https://github.com/Iqra-platform/Iqra/issues/139) already tracks the foundational settings editor.
- Backend develop at `9bf8d22e9221f3b74e5964f2efb47d813f03fb59` has the Spring application entry, Liquibase 001–004, OpenAPI and Gateway reader commands and usage ledger. The Admin OpenAPI includes readers, analytics and audit. Those declarations and schema alone do not verify working endpoints.
- Existing draft backend dependencies include [event ingestion 49](https://github.com/Iqra-platform/iqra-backend/pull/49), [Admin settings 51](https://github.com/Iqra-platform/iqra-backend/pull/51), and [reader projection 54](https://github.com/Iqra-platform/iqra-backend/pull/54). Confirm their ancestry and current Dev coverage before reusing. [Issue 50](https://github.com/Iqra-platform/iqra-backend/issues/50) remains the settings connection work.

| V3 surface | Starting evidence | Gap to close |
|---|---|---|
| Navigation, localization, current Admin screens | Draft app PR 142 and its smoke suite | Integrate approved baseline. Add dates, numbered paging and explicit data states. |
| Customers and support | Draft /admin/tickets client with cursor; backend reader contract and account schema | End-to-end sender ID linkage and capability checks. Country and foreground activity collection unverified. |
| Usage and overview | Threshold, daily and monthly tables and rollup schema | Prove ingestion, policy-at-event and unique denominators. Route-level sync, distinct arbitrary ranges and actual Dev coverage unverified. |
| Actions and audit | Gateway reader state and limit commands, audit schema | Verify revision, delivery, effective enforcement and rollback from the Admin. |
| Coupons and payments | Subscription table and plan command | Independent entitlement and redemption, order history and provider contracts pending approval. |

## First slice for approval

Use the approved bilingual V3 navigation after PR 142 integrates. Preserve the current Admin settings, campaigns and support workflows. Verify custom date bounds, All time, page numbers and jumps, keyboard and RTL behavior, and clear pending or unavailable states. Use synthetic fixtures for integration tests and keep production screens truthful. Expense-heavy reads and browser actions outside CI require their existing project controls. See the [implementation plan](../../design/admin-v3/IMPLEMENTATION.md) and [agent goal](../../design/admin-v3/GOAL.md).

## Next action

After PR #142 passes CI and merges, move the V3 branch to the integrated develop base. Run focused Admin build and unit tests after implementing the first slice. Collect Dev evidence only through the authorized read-only path.

## Baseline verification

- On the clean PR 142 checkout at 6cb8595f74d62c4c4c5d2567fc716cd175342539, the Admin Angular build and all six Admin edge tests passed locally on 17 December 2026. This verifies the existing Admin build and edge tests. V3 and Dev integration remain pending.
- GitHub reports PR 142 is open, draft and mergeable. Event ingestion and reader projection PRs 49 and 54 are open drafts. Preserve the draft state pending the baseline owners and the outstanding approval.

## First delivery

- PR 142 passed the complete CI suite at 27296771625a6816f078bebe3c25b67600d20f2b and merged into develop at c162719c9904ca9e26870bc10e76b4182223146b.
- Added the bilingual workspace, report periods and real plan-list pagination. Opening Overview does not load settings or plans. Existing settings and plans load on demand. V3 report views display an explicit unavailable state pending their endpoints.
- Local Angular build, six edge tests, calendar boundary checks and smoke script syntax passed. CI still needs to exercise the updated browser regression suite, including the existing settings, support and campaign flows. Dev acceptance is pending integration.

## Support to customer

- A1 merged in PR #159 at 433e12d3224c9459be4a69425f8647bee3ff6814 after all CI passed on a2546a27f2c17e596b98f7ec7c3dd2984285fa1d. The browser smoke test now waits for rendered pagination state.
- A2 uses codex/admin-v3-ticket-customer in both repositories. The ticket offers an explicit read of the linked customer and recent subscriptions. It forwards only an authenticated GET and displays unavailable and denied states. The service selects the account using the ticket relation and returns an allowlisted response. No migrations or provider calls.
- Backend implementation depends on the support stack in Draft #54, which has not reached backend develop. Integrate the backend dependency and run PostgreSQL HTTP and Dev acceptance before promoting the UI. Local app build and edge tests cover the new boundary. Full Customers, usage, payment history, analytics and coupons remain in their planned slices.
- Backend candidate commit ab54c5435b99d3146d8f13f26775b3e1ea2aa754 compiled, including its HTTP test. OpenAPI lint passed. Testcontainers marked the PostgreSQL HTTP test skipped because Docker's engine was unavailable locally. CI and Dev verification remain pending.

## Customer lists and persistence approval

- Owner approved continuing Customers, reporting, coupons and payments, including local additive schemas and PostgreSQL tests. See docs/design/admin-v3/PERSISTENCE.md for decisions. Dev database migration, secrets and rollout need separate approval.
- App and backend branches for customer list: codex/admin-v3-customers. The read-only listing uses observed accounts, masked email, immutable ID, Cairo date filters, plan/state/source and indexed ID cursors. Subscriptions are stored records, not proof of payment. The global list and its Drill-down to subscriptions run without per-row calls. Country, historical usage and payments require their later data sources. Cursor navigation shows visited pages and can traverse all records; arbitrary deep page jumps require the approved bounded seek design.
- Local PostgreSQL test passed with no skips. The Admin build passed; synthetic browser integration is in CI.
## Persistence candidate and Dev customer delivery

- Customers and linked subscriptions are deployed to Dev (`control-plane-dev-customer-list-983e4c1`, Admin Worker `d72bb2d2-fac0-48cf-a982-78e975bec313`). Readiness, unauthenticated rejection and Admin CI passed. Owner-authenticated acceptance is pending. No database migration was applied for this delivery.
- Backend #58 and app #164 provide saved usage snapshots, flexible-month coupons, account entitlement delivery, customer email search/reveal, on-demand usage and payment history. Backend #59 provides generation-bound signed Gateway entitlement and usage routes. Data is private, email reveal is owner-only and audited, and payments use a test-only provider-neutral ledger.
- Report refresh is explicit, bounded to 31 completed UTC days, globally rate-limited and reuses matching snapshots. Customer usage requires an explicit click and a single scoped Gateway request. Country, DAU/MAU, measured thresholds and live payment integrations need additional approved data sources. The deployment requires approval of the detailed migration and environment changes.
- Latest app build and edge tests, backend Java compilation, and Gateway typecheck and contract lint passed locally. Full CI is pending on the updated PRs. Owner acceptance and Dev migration/release remain pending.

## Admin V3 follow-up

- [Measured quota usage](MEASURED-USAGE.md) uses settled contributions, exact distinct accounts and plan-at-reservation. Additional Gateway sync-check and reading-journal quota measurements are included in the activity follow-up. Journal app-to-Gateway operations and Gateway-to-Drive checkpoint attempts have distinct report counters.
- [Account controls](ACCOUNT-CONTROLS.md) covers reasoned reversible restrictions and per-plan overage percentages.
- [Activity and countries](ACTIVITY-AND-COUNTRIES.md) covers consented DAU/MAU, country paging, current observed subscriber counts, custom and all-history reports. Paid-only attribution and trials await a verified billing source.
- The current customer-list Dev deployment remains the owner test environment. Additive migrations 013–016, service rollout and flag validation are required for the newer features. The 013 Cloud Run image built and pushed successfully; Neon migration requires an authenticated migration identity. No reader data was accessed in the tests.

## Approved mock fidelity correction

- Codex branch in both repositories: `codex/admin-v3-mock-fidelity`. Owner asked to restore the approved mock's visual hierarchy, KPI strip, charts, distinct limit table, compact account and billing lists, filters and direct page jumps. The existing business and settings navigation is preserved.
- Acceptance: desktop and mobile RTL; account identity with country and join date; table filters and real numbered pagination; date presets, custom and all-time ranges; explicit refresh; no per-row Gateway calls or synthetic live values. Charts use observed activity and verified live collections, separated by currency. Sync counts are per route and success rates remain unavailable without denominators.
- Lists request a filtered total on initial load or filter change and request one page at a time. Statement timeouts protect the expensive queries; snapshots are read on entry and regenerated only on explicit request. Audit metadata is owner-only and excludes raw before/after payloads. No schema migration, provider integration or Gateway rollout is necessary.
- Local Angular build, six Admin edge tests, synthetic desktop/RTL mobile browser smoke and PostgreSQL HTTP suite passed (one unrelated test skipped). Contract lint and typecheck passed. CI and Dev release verification are pending. Owner approved local synthetic testing and Dev release of the Admin and Control Plane only.

- App PR #172 passed all five checks at `776d477`, merged at `832642d`. Backend PR #64 passed both checks at `798244c`, merged at `52176fb` (source-identical). The integrated Admin candidate `b0c751a` preserved the already-deployed manual checkpoint controls and passed local browser and seven proxy tests.
- Dev serves Admin Worker `cd582885-c097-4bcd-8545-677bf5b7c941` and Cloud Run revision `control-plane-dev-admin-mock-52176fb`, both at 100 percent. Existing runtime configuration and all nine Worker bindings were verified unchanged. Authenticated readiness returned 200, Admin audit without Access returned 403, and unauthenticated Admin routes redirected to Access. No migrations or Gateway changes. Owner review is pending. Rollback uses Worker `dc556801-2c2f-4b10-94c1-0f0ca29e4503` and Cloud Run revision `control-plane-dev-admin-v3-78e23f8`.
