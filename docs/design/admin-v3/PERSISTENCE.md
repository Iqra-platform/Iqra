# Admin V3 persistence decisions (proposed)

December 2026. The approved read-only reporting, flexible coupon and provider-neutral payment scope in IMPLEMENTATION.md is unchanged. These storage decisions require owner approval before migration implementation. No environment change is included.

| Domain | Proposed storage and ownership |
|---|---|
| Reporting | Control Plane owns immutable/versioned saved report snapshots keyed by report kind, range, timezone, version and scope. Include generated time, coverage and explicit unavailable fields. Daily UTC usage records and threshold denial events are authoritative inputs. Recompute only through approved bounded jobs, reuse matching snapshots and keep reads independent of jobs. Start with complete UTC days and label partial coverage. Never treat reservation threshold estimates as settled consumption. |
| Coupons | Control Plane owns coupon campaigns (immutable ID, normalized code digest, label, duration months, eligibility, claim deadline, cap, revision and paused state), unique campaign/account redemptions and immutable entitlement grants. Canonical custom codes use keyed digest with an approved secret and attempt rate-limit; no raw codes in logs. No secret is provisioned in this proposal. Lock the campaign row or use atomic conditional allocation, then write redemption, grant and durable delivery intent in one transaction. |
| Entitlements | Separate grant source, account, plan, start, expiry, revocation and version. Effective access is derived from valid grants and account restrictions. Reuse Gateway authenticated reader command where equivalent, with monotonic version, idempotent application and reconciliation. No coupon is active until delivery is confirmed; enforce expiry on the authoritative reader path without relying on Admin. Preserve existing manual plan and paid access until migration rules are reviewed. |
| Payments | Control Plane owns internal orders, attempts, verified provider events and immutable payment/refund/dispute effects, related to subscriptions and entitlement grants. Money is integer minor units plus ISO currency. Scope provider identifiers to provider/merchant/environment/type. Persist deduplication keys and signed-event verification outcome, never raw card data or purchase tokens in admin responses or logs. Separate captured, refunded, failed and pending; orders may have multiple attempts and subscriptions multiple renewals. |

## Acceptance and rollout

- Additive Liquibase migration only after the owner reviews the schema, indexes, role grants, retention, access rules and rollback. Keep legacy reads working during expansion.
- Reporting jobs: first approve a cost ceiling and coverage source. Explicit refresh may be rate limited, never auto-start a wide scan on dashboard open. Validate actual rows and query plans; reports show unavailable until snapshots exist.
- Coupon redemption: test calendar arithmetic, arbitrary positive whole months, expiry, concurrent last claims, retry, pause, eligibility and recovery from failed delivery. No automatic charges.
- Sandbox billing: use deterministic fixtures only. Test duplicate and out-of-order provider events, idempotent grants and refund reconciliation. Provider implementation and live checkout remain separately approved. No card-handling implementation.
- Store credentials in the existing secret configuration layer. No production changes, schema execution or new cloud resources are authorized here.
