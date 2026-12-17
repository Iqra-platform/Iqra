# Configurable subscription plans

**Status:** Proposed · [Control plane](README.md) · 2026-12-14

## Scope
Owner can create any number of named tiers within reviewed configuration size limits, edit bilingual display names and per-plan limits, disable, reactivate and remove unused plans. Free remains the protected default. The mock labels Plus and Premium illustrate two paid tiers. No prices, purchases, cancellations, auto-renewal changes, charges, plan assignment or payment-provider writes here.

## Persistence and compatibility
Reuse iqra.plans(code PK, name, limits, active), accounts.plan_code and subscriptions.plan_code from 001-control-plane.sql. Keep free and subscriber codes, existing foreign keys, entitlements and default numbers unchanged. Add localized names, revision and archived_at through new Liquibase changesets. Name is a fallback for legacy clients. Codes are immutable, lowercase ASCII [a-z][a-z0-9_]{1,39}, unique, server-validated and never recycled. Reject reserved object keys. Trim names, 1–40 Unicode code points each, disallow duplicate normalized names per locale.

Keep admin_control_settings.applied and its pending/revision publication protocol from 006-admin-control-settings.sql authoritative for effective limits. Plans hold identity and lifecycle. Do not introduce a second writable limits store. Reconcile any preexisting plans.limits values before migration and stop on conflict. Copy the resolved numeric and array values from an explicitly selected template into a new independent snapshot. Existing global switches stay global. The shared catalog defines type, units, ranges and cross-field checks. Preserve reader overrides and current precedence. Review affected account count, before/after values and reason before publishing.

## Proposed admin operations
All writes require owner, approved admin authentication, reason, idempotency key and expected catalog revision. Mutate under a common lock with staged publication, audit metadata and stale-write checks. GET /admin/plans returns stable codes, localized names, status, counts, blocking references, template and revision. Never include reader identities.

| Operation | Validation and result |
| --- | --- |
| POST /admin/plans | code, names, templateCode. Validate snapshot. Create unavailable until Gateway acknowledges the revision. Return 201 if applied or 202 pending with operation ID. |
| PATCH /admin/plans/{code} | Rename or set active. Disabling blocks new assignments and signup offers. Preserve current entitlements, effective limits, analytics and targets. Re-enable explicitly. |
| PUT /admin/plans/{code}/limits | Validated sparse limits patch. Reject unknown keys, booleans belonging to global switches, invalid ranges, unsorted thresholds and inconsistent limits. Coordinate with /admin/switches using the same revision. |
| DELETE /admin/plans/{code} | Remove from visible catalog by archiving and reserving code. Require explicit confirmation. Reject protected free, current accounts, live subscriptions, pending changes, queued targeting or active product mappings with 409 and reason counts. Keep historic subscriptions, reports and audit references intact. No cascade, downgrade or billing effect. |

Reject disabling free. Guard assignment and removal with the same lock to close races. Keep subscriber as a compatibility alias while old clients exist. Allow disabling new signups, defer its removal until no legacy dependency remains. A disabled tier remains selectable for editing and existing-reader communications. No automatic transfer on disable. Decide renewal rules with billing separately.

## Publication and failure modes
Expand TypeScript Plan, JWT validation, message schemas, all three affected OpenAPI surfaces plus Gateway internal, generated clients, Java ControlPatch and Angular settings together. Retain a compatible legacy view for free/subscriber. New codes require a validated catalog entry, never arbitrary strings from the client. Update all consumers before enabling creation. Use a capability/version gate for clients that cannot decode new tiers. Do not silently map an unknown paid plan to free or unrestricted service.

Serialize catalog and settings publication under one monotonically increasing revision. Preserve the last acknowledged catalog on timeout. Retry the same revision and digest. Reject stale or conflicting writes. Pending plans cannot be assigned or targeted. Invalidate or bound Gateway caches and refresh stale signed claims from the ledger. During propagation use the last verified entitlement for existing readers and reject unresolved new assignments. Disable/archive never removes limits needed by current subscriptions. No synchronous Control Plane lookup in the reader hot path.

## Acceptance
Test with PostgreSQL populated by the legacy two-tier schema and SQLite ledger fixtures. Create two distinct paid plans from the same template, change one quota, and verify the other plus free and global switches are unchanged. Verify a disabled subscriber keeps existing limits, new assignment fails and reactivation works. Test referenced delete, unused archive, protected free, concurrent assignment/removal, stale revision, cache restart, conflicting replay, unsupported JWT code, legacy clients, account-level overrides, limits and campaign selection after rename. Rollback stops new assignment and keeps expanded readers until new references are reconciled. Never roll back by dropping plans with subscribers. Source and test paths in the [handoff](communication-plan.md).
