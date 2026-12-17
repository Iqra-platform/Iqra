# Admin V3 implementation and acceptance plan

17 December 2026 · Handoff for the coding agent · UI direction approved, engineering proposal awaiting the project gates.

Use GOAL.md as the task prompt. The handoff bundle contains the approved standalone Iqra-admin-v3.html. The flexible coupon duration below supersedes its selector. Work in English and Arabic. Keep the existing pine navigation, gold bookmark, type, settings, campaigns and support behavior. No reader redesign.

## A0 — Baseline and approval packet

1. Read both AGENTS.md files, Iqra docs/README.md, docs/features.md, the control-plane and drive-gateway feature pages, system architecture, data model, cost protection and release runbooks. Check both develop heads and existing Project issues before deciding what is missing. Do not rely on the checkout used to draft this plan.
2. Trace each screen → edge allowlist → API → authoritative field or producer → freshness → permission → test. Mark available, projected, missing or requires approval. Prove that events actually reach Dev before claiming coverage. Use synthetic fixtures locally. Never use reader credentials or content.
3. Reuse or split linked issues. Record type, existing labels, effort 1–10, dependencies, agent and exact branch before In progress. Create the required tracked task README. Keep the design in the app knowledge base. Record approved requirements and tests for each slice. Use fresh worktrees from current develop and the repository's review and release process.
4. Submit the decisions below together. V3 layout and arbitrary positive month counts are settled. Approval of a design does not authorize a schema change, paid integration or cloud change.

### Existing anchors to verify

Local reference worktrees were admin-dashboard-approved-mock/Iqra and support-policy-backend/iqra-backend. Their revisions and deployments were not verified. Some older overview docs disagree with the source.

- UI under app/admin/ includes main.ts, settings.ts, plans.ts, support.ts, styles.css, settings-catalog.json, settings.smoke.mjs and edge/worker.mjs. Existing /admin/plans, /admin/switches, /admin/tickets and /admin/campaigns are separate from the reader. Tickets and campaigns use nextCursor. Preserve those clients.
- Backend packages/contracts/openapi and packages/contracts/limits.ts, Spring control-plane and its Liquibase changelogs, Gateway gateway/src/core/account-admin.ts and usage.ts. Inspect existing delivery, replay, projection and audit code before adding handlers. Do not edit generated contracts directly.
- Changelogs 001, 002, 005 and 007 include accounts, plans, subscriptions, admin_users, audit_log, usage_threshold_events, reader_usage_daily, limit_rollup and support_tickets.account_id. Existing subscriptions.source accepts play, web and manual. Do not pass coupon or paymob into that constraint. Ticket summaries inspected did not expose the account ID. The Gateway plan command inspected accepts free/subscriber. Confirm sequencing before extending either.
- Fixture data is not evidence of collected foreground events, country, historical entitlements, detailed billing, or successful Drive writes.

### Decisions for the owner before dependent work

| Decision | Recommended starting point |
|---|---|
| Identity and authority | Keep the existing admin edge and Control Plane. Use existing owner/support roles plus server capability checks. Owner-only writes and email reveal initially. Support gets masked identity and approved read-only details. Confirm support access to amounts. |
| Activity and country | Use distinct signed-in accounts with qualifying foreground activity. Confirm privacy basis and retention before new collection. Prefer self-declared country with Unknown. No silent location inference. |
| Reporting and cost | Cairo display dates with explicit timezone, UTC timestamps and unchanged Gateway quota windows. Approve coverage, freshness, exact-report budget and concurrency after baseline measurements. |
| Access and overages | Confirm block scope, expiry and propagation, handling of subscribers with outstanding billing, eligible limits and per-limit caps. Default no overage. |
| Coupons | Free accounts only, one claim per account per campaign, no stacking or automatic charge. Calendar arithmetic in UTC. Confirm redemption channel, business maximum if any and expiry policy. Never impose a preset month list. |
| Persistence and delivery | Approve additive migrations, grant authority, atomic redemption, idempotent delivery and rollback before backend changes. Confirm if existing queues and projections suffice. |
| Billing boundary | Approve provider-independent read model and test adapters first. Provider choice, store compliance, currencies, settlement and live checkout remain open. |

## Delivery sequence

Effort is a relative planning estimate, not elapsed time. Each row is an independent acceptance boundary. Split larger rows by contract, backend and UI when necessary. Prefer an end-to-end read path early.

| ID | Depends on | Effort | Deliverable and exit test |
|---|---|---:|---|
| A0 | — | 2 | Source matrix, scope and approvals above. Identify missing producers, permissions and data budgets. |
| A1 | A0 | 4 | Shared admin navigation, capability-aware API client, dates, paged list and UI states. Verify against fixtures with both locales and existing screens. |
| A2 | A1 | 5 | Read-only Customers, subscriptions, account detail and ticket linkage. One ticket opens the right account and returns to the same list state. Missing payment/usage tabs show their actual availability. |
| A3 | A1 | 7 | Read-only overview, usage and countries. Start with existing rollups. Add approved telemetry only for demonstrated gaps. Validate counts and query costs before enabling wide periods. |
| A4 | A2, A3 | 6 | Reasoned account actions, audit and per-limit overage policy, separately enabled. Prove actual Gateway enforcement, retries and rollback. |
| A5 | A2 | 7 | Shared entitlement lifecycle, coupon administration and approved redemption entry. Test concurrent redemption and expiry. No checkout dependency. |
| A6 | A2, shared access contract from A5 | 7 | Orders and payment history with sandbox fixtures and adapter contract. Connect account, support and summary views. Gate unavailable live data. |
| A7 | A1–A6 | 4 | Integration, cost evidence, runbook, staged Dev acceptance, remaining gaps and rollback drill. |
| A8 | Separate approval | TBD | One provider at a time. Verify vendor docs, commercial eligibility and sandbox behavior before live billing. |

### A1 — Navigation, filters and paging

- Overview tabs are Summary, Subscribers, Countries and Reports. Customers holds Accounts and Subscriptions. Payments is a distinct reconciliation screen. Preserve Usage, Coupons, Audit, existing settings, support and campaigns. Keep client state on back navigation. Never place emails, tokens or private search terms in URLs or persistent client storage.
- Today, 7/30/90 days, custom inclusive dates and All time. Validate reversed and unsupported ranges. Convert local calendar boundaries into [start, day-after-end) using a named timezone, including DST. Report coverage gaps. All time starts at first reliable data, not an assumed launch date. Clearly label current alerts, current usage and end-of-period snapshots separately.
- Filter accounts by join date, subscriptions by start, payment attempts by occurrence, support by message date, audit by action time and coupons by creation. Support exact order lookup across dates via an explicit clear-filter action. Use keyboard-accessible labels, visible focus, RTL alignment, isolated LTR IDs and compact mobile rows.
- Common list response includes items, stable sort plus unique tie-break, page size, paging metadata and as-of time. Reset page on filter changes. Show first/last, numbered neighbors, previous/next, jump, range and page size. Support all recorded countries including unknown. Keep existing cursor contracts compatible. For deep jumps use bounded seek anchors or a versioned materialized result, not a linear cursor walk. Never expose a false total. Handle stale page tokens and empty final pages.
- Debounce typing, cancel stale requests and distinguish empty, denied, stale, partial, unavailable and retryable states. Do not retry a write blindly. Extend edge method/path allowlists narrowly, preserve existing origin, identity, CSRF and no-store controls. Enforce access in the service for every operation. Test direct unauthorized calls.

### A2 — Account investigation

Search by authorized email, immutable ID, internal order or scoped provider reference. Filter by plan, source, state, last activity, specific limit and configured threshold. Show country, join date, masked email, effective access, source, next renewal or expiry, per-limit consumption with units and a chronological subscription/payment history. Use masked fallback or ID for missing email. Log approved reveals without storing the revealed address in the audit payload.

Resolve a ticket sender only through the trusted server account relation. Offer account, usage and history links. Deleted, anonymous and unavailable senders cannot be guessed from text, email or recycled identifiers. Support actions are capability gated. No reader titles, annotations, credentials or Drive scans. Verify an inaccessible ticket ID, deleted account, paid renewal, free reader, coupon and history back navigation.

### A3 — Metrics, limits and costs

| Question | Calculation |
|---|---|
| Registered and paying | As-of counts with documented deletion, cancellation, grace and refund rules. Do not reconstruct historical plan mix from today's plan. |
| Activity | DAU is unique foreground accounts on final local day. MAU is unique over 30 days ending that day. Show DAU/MAU and paid share for registered, DAU and MAU. Exclude background sync. Offline coverage can lag. If only sync is known, label synced accounts. |
| Subscription mix | Separate paid, coupon, trial, manual and free. Show paid daily/monthly/annual terms only if supported. No double counting overlapping grants. Distinguish term from activity period. |
| Countries | Per country show users, paid, share of all users, share of paid and local paid rate. Include unknown in denominators. No top-four truncation. Apply privacy rules to small groups. |
| Collections | Successful captures minus settled refunds in their own event periods, by currency. Separate disputes, fees and payouts. MRR is normalized active recurring value at period end with approved interval rules. No coupon, trial or one-off revenue in MRR. |
| Sync reliability | Report successful/attempted for device → Gateway, Gateway → device, Gateway → reader Drive checkpoint. Define retry semantics. Missing route data is unavailable, not 100%. |
| Quota friction | For each configured key, unit, plan and window use effective limits at event time. Show value, base, threshold, allowed excess, denied accounts and denied operations separately. |

Read usage.thresholds, analytics.limitPainPct and actual plan limits. Never hardcode the mock values. Keep minute, day, 7-day, 30-day, batch and per-file limits distinct. Omit unrelated configuration fields such as timeout seconds. Count an account once per limit and threshold within the range. Thresholds are cumulative. A projected request denied before consumption can be blocked without reaching 100%. Record policy revision and historical access source. Align paid numerator and denominator to the same cohort, e.g. active accounts paid at any point and affected while paid. Handle plan changes and zero denominators. Never add daily distinct counts for multiple days or assume subscriber plan means paid.

**Golden fixture.** 10,000 active accounts, 1,000 paid, 200 at the daily upload limit, 70 paid among those, 128 distinct denied. Expect 2%, 35%, 7%, and 128 respectively. Include repeated attempts, two-day overlap, a plan switch, cap changes, unknown country and missing data.

**Cost contract.** Opening Overview reads one bounded saved summary with freshness. Load only the active tab and requested list page. No polling, synchronous fan-out, per-row Gateway lookup, Drive requests or payment-provider calls. Reuse existing ingestion and aggregates. Only materialize the dimensions actually queried. Late and duplicate events must be replay-safe. Measure response size, queries, rows scanned, duration, cold starts, Neon compute activity and Gateway calls for common and worst-case filters. Save evidence and agree ceilings before expanding range or retention.

Cached All time and custom summaries may open normally. If exact uniques cannot be derived cheaply, show coverage and an explicit Run report action. Historical recomputation, bulk export and external reconciliation need scoped authorization, estimate, deduplication by normalized request, concurrency and range bounds, progress, cancellation where safe, short-lived protected results and audit. Do not provision a new scheduler by default. Critical payment verification, entitlement expiry and enforcement must not depend on opening Admin or clicking refresh.

### A4 — Safe writes and extensibility

Use existing reader commands, controls and audit delivery where possible. Require permission, reason, before/after preview, revision check and idempotency. Record operator, target, time, outcome and correlation ID. Show pending until the enforcement authority confirms. Older deliveries cannot overwrite newer state. Fail closed for unauthorized writes. Handle rollback, offline clients, deleted accounts, self-lockout and partial failures. Blocking online access must preserve local books and surface any continuing billing. Never auto-block based only on high usage.

For each eligible limit offer none, subscriber plan only, free only or both. Apply an approved bounded percentage over base, explicit rounding and hard ceiling in the Gateway. Keep warnings tied to the base. A zero/disabled limit must not become unlimited. Never bypass provider, security or abuse protections. Verify 750 MB + 10% = 825 MB for an eligible account, 750 MB otherwise. Test concurrent requests at boundary, coupon plan eligibility and reverting without rewriting history.

Extend the existing typed limits and switches catalog. Each new key needs a domain owner, unit, window, scope, eligibility, validation, default, telemetry and rollback behavior. No new platform or plugin framework. Future extension tests only: widget refresh, article share/import size and saved-article annotation/review, privacy and revocation for sharing, Circle membership and invitations, public pricing/policy publication, and optional accessible character or 3D experiments. Never expose privileged endpoints to the public website.

### A5 — Flexible coupons and entitlements

**Owner change.** Replace the 1/6/12 selector with a required whole-month number input. Presets may be shortcuts only. Support Arabic and Western digits, normalize before validation and send an integer durationMonths. Validate independently in UI and service. Reject missing, zero, negative, fractional, non-numeric and overflowing values. No arbitrary one-year cap. Surface any approved maximum from the contract and validate the resulting timestamp against downstream storage and Gateway capabilities. Do not silently truncate, round or substitute a preset.

1. An authorized operator creates a campaign/code with subscriber plan, duration, claim deadline, redemption cap, eligibility and reason. Preview an example start and end, not a fixed expiry for all recipients. Use unambiguous canonical codes, collision protection, masked display for sensitive codes and no raw code in logs. Separate campaign identity from individual codes.
2. An authenticated reader redeems through the approved reader surface. Validate eligibility and the authoritative server time, campaign state, deadline and cap. Use a transaction or equivalent atomic guard around a unique account/campaign claim, capped allocation, immutable grant snapshot and durable delivery intent. Rate-limit attempts and avoid disclosing private campaign information. Return the original result on a safe retry. Account grants, not device grants.
3. Start at redemption. Add N calendar months directly to the original UTC date, preserving clock time and clamping only the target day. Access is valid from start inclusive to expiry exclusive. Do not multiply by 30 days or chain one-month additions. Deadline only controls new claims. Pause prevents new claims without revoking existing ones. Editing future terms cannot shorten prior grants.
4. Distinguish payment status, access grant and effective plan. Deliver changes reliably with monotonic version and idempotent application. Reconcile failures and show pending status. Enforce expiry even if no admin job runs. At expiry recompute remaining valid entitlements, preserving later paid access and blocks. No automatic charge, fabricated payment or MRR. Audit any explicit revocation separately.
5. Verify 2, 5, 9, 18, 24 and Arabic ١٨ months. Jan 31 2027 + 2 → Mar 31 2027. Jan 31 2028 + 1 → Feb 29 2028. Feb 29 2028 + 12 → Feb 28 2029. Cover invalid input, exact deadline and expiry, two simultaneous final claims, repeated redemption across devices, crash after commit before delivery, pause, refund and paid upgrade before expiry. One final slot yields one grant.

### A6 and A8 — Billing design boundary

No payment provider is selected. Google Play Billing is the Android candidate. Paymob is a candidate for Egypt and potentially international payments. Paddle and Stripe are possible later. Confirm store rules, merchant eligibility, country, currencies, recurring payments, refunds, webhook security, settlements and fees against current official documentation before each integration. Do not imply commercial availability.

- Reuse account, subscription and plan records. Model internal order, payment attempts, provider event, capture, refund/dispute, subscription renewal and access grant as separate identities. One order can have multiple attempts. One subscription can span multiple orders. A coupon needs no order. Snapshot price, currency, catalog version and term. Use integer minor units with currency-specific precision. Never overwrite the ledger to hide a reversal.
- Provider adapters translate verified provider state into domain events with explicit capabilities. Use a stable internal order ID and scope external identifiers by provider, environment, merchant and object type. A failed attempt may have no provider order. Keep identifiers distinct, including Google Play purchase token versus display order ID. Never expose verification tokens to staff. Search and copy safe IDs. Only link to approved provider-console destinations once known.
- Server determines price and account binding. Verify purchases with the provider, authenticate notifications, persist durable receipt, deduplicate by event and business effect, and prevent concurrent double grants. Never grant from a client callback alone. Handle linked renewals, retries, delayed and out-of-order events, cancellations, grace, expiry, partial refunds, chargebacks and restoration. Never treat a delayed failure as undoing an unrelated success. Use bounded retries, quarantine, replay and reconciliation with an audit trail.
- A6 delivers read-only lists and detail, synthetic contract tests and explicit unavailable states in environments without integrations. A8 delivers a separately approved sandbox adapter followed by owner-approved rollout. No live checkout, manual charge/refund buttons or fabricated provider results in A6.
- Acceptance includes forged or replayed notifications, conflicting account claims, two attempts for one order, two renewals, timeout after capture, duplicate refunds, provider outage, successful payment with delayed grant and cross-environment ID collisions. Prove one financial effect and one intended access effect. Never log credentials, card data or raw purchase tokens.

## A7 — Verification and release

- For each slice run the narrowest relevant tests. Verify commands against current project manifests. In Iqra/app use npm ci when installing, npx --no-install ng build admin and node --test admin/edge/*.test.mjs. Extend admin/settings.smoke.mjs and relevant reader tests. Use CI for browser suites or obtain the required project approval for manual browser work. Earlier permission was for the standalone mock only.
- In iqra-backend run focused contract/fixture tests, Gateway tests including usage-ledger, npm run typecheck and applicable lint. From control-plane use the Gradle wrapper for targeted Spring and PostgreSQL/Liquibase tests. Check existing schema upgrade, old clients, stale revisions and safe rollback. Use synthetic records only. No production data or credentials.
- Record acceptance evidence for desktop/mobile, RTL/LTR, keyboard access, missing data, permissions, date boundaries, paging stability, retries, concurrent writes and cost. Test no new requests while idle and zero per-row external calls. Check behavior on stale summary, unsupported metric and failed report.
- Deploy additive compatible reads before consumers. Keep writes disabled until contracts, Gateway enforcement, delivery monitoring and rollback pass. Expand → migrate → contract in separate changes. Roll back flags/UI first, retain audit, payment and redemption records, honor existing grants and reconcile in-flight work. No destructive down migration.
- Update knowledge base, source index, Unreleased and handoff. Record tested SHAs, remaining checks, cross-repo PR order, Dev versions, owner test steps and rollback. Follow current develop CI/merge rules. Separate owner approval is required for backend decisions, external changes and production per project instructions.

## Owner Dev walkthrough

1. Change dates, select All time and jump directly to a later country page. Verify totals and return navigation.
2. Open a reader message → customer → usage → subscription → order. Search the provider reference and confirm the same account.
3. Compare 25%, 90% and 100% for daily uploads, then compare a request limit. Check paid denominators and the two sync directions plus Drive.
4. Create a 5-month coupon and an 18-month coupon. Redeem on synthetic accounts, verify end dates, pause future claims and inspect history.
5. Compare eligible and ineligible overage behavior and audit. Verify a blocked reader retains local access and billing is explicit.
6. Confirm historical recomputation waits for user action. Review cost measurements and any unavailable data before approval.
