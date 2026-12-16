# E7 Admin console (Lane G, this repo `admin/`)

**After M0.** Build against the admin API mock (E0.2); integrate with E6 on Dev for **M3**. [Master plan](../README.md)

Main specs: [Control plane › admin console](../../../features/control-plane/README.md#admin-console), [Usage analytics › admin console views](../../../features/control-plane/usage-analytics.md#admin-console-views), [ADR › minimum admin console](../../../system/decisions/adr-drive-gateway.md#minimum-admin-console-before-launch).

---

## E7.1 Console shell, reader search, reader detail and actions

**Effort** 6 · **Type** feature · **Depends on** E0.2 (mock), E6.3 (real)

**Scope:**

- A separate Angular entry point in `admin/`, sharing tokens and components with the app, deployed as its own Worker at `admin.<domain>` behind Cloudflare Access (an owner setup step).
- **Screens:**
  - reader search;
  - reader detail: account, plan, state, devices, today, 7 days, this month, 90 days daily, 25 months monthly, threshold events, ladder history;
  - actions with a required reason: suspend until, block, unblock, revoke sessions, overrides.

**Touches:** `admin/**`, an `angular.json` project entry, the deploy workflow.

**Tests:** unit tests for the forms (reason required, date validation); Playwright against the mock: search → detail → suspend → confirmation.

**Manual review:** on Dev, find a test reader, suspend them with a reason, and confirm the reader's app shows it and the audit view lists it.

---

## E7.2 Analytics views

**Effort** 6 · **Type** feature · **Depends on** E7.1, E6.4

**Scope:** the Overview, Distribution, Limits, Operations and Outliers views from [usage analytics](../../../features/control-plane/usage-analytics.md#admin-console-views):

- plan and date filters;
- a highlight for limits above `analytics.limitPainPct`;
- charts that follow the repo's chart rules;
- tables with CSV export.

**Tests:** Playwright on the mock with fixture rollups; the numbers shown match the fixtures.

**Manual review:** after E6.4's generator run on Dev, the Limits view shows the generator's known share of readers at ≥ 90% for `books.down.bytesPerDay`.

---

## E7.3 Switches, limits, abuse queue, audit, cost rates

**Effort** 4 · **Type** feature · **Depends on** E7.1

**Scope:**

- kill switches and the limits object editor, with ranges from `limits.ts`, a diff preview and a reason;
- the abuse queue (open, actioned, dismissed);
- the audit log viewer;
- the cost-rates editor.

**Tests:** an out-of-range value is blocked in the UI; a reason is required; Playwright flows on the mock.

**Manual review:** toggle `transfer.downloads.enabled` off on Dev. The app shows *paused*, and the audit row exists. Toggle it back.
