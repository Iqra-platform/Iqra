# Admin V3 reporting baseline

Proposed first reporting delivery for [Issue #158](https://github.com/Iqra-platform/Iqra/issues/158). The [implementation plan](IMPLEMENTATION.md) remains the full scope.

## Data checked on 17 December 2026

Backend develop at 9bf8d22 has the analytics tables and OpenAPI descriptions. The candidate at ab54c54 includes the support and ingest stack, which is still outside backend develop. The full local Control Plane suite on that candidate passed with PostgreSQL, including synthetic replay, deletion and daily usage projection. No production or Dev coverage was inferred from the test.

| Measure | Existing evidence | Safe initial display |
|---|---|---|
| Observed accounts | account.created supplies original join timestamp. The candidate has an identity_observed flag so placeholder rows can be excluded. | Observed accounts as of the saved snapshot. |
| Metered operations | Gateway usage.daily contains sync operation counts, transfer bytes and plan; ingest writes reader_usage_daily. Gateway buckets these by UTC day. The alarm attaches the reader plan at report emission, so the field cannot prove each operation was performed under that plan. | Named operation counts and bytes for complete UTC days with verified coverage. |
| Quota denials | The Gateway emits limit.hit on denied operations with limit, window, observed value and bound. Ingest stores a blocked flag and sets pct to 100 regardless of actual consumption. The plan is joined at ingestion time. | Denied operations by key and window. Distinct affected accounts only when the snapshot deduplicates the full displayed period. |
| Threshold reaches | Daily max_pct comes from Gateway reservation marks and preserves only the highest configured crossing and its timestamp per key. The reservation is recorded using estimated usage before settlement. Keep these marks out of measured threshold counts until the policy, window and settled usage semantics are verified. | Unavailable until semantics and ingestion are verified end to end. |
| Daily/monthly rollups | usage_rollup and limit_rollup tables and proposed analytics routes exist. The inspected Spring code writes inputs, and has no rollup writer or Admin analytics controller. | Unavailable until a snapshot producer and coverage watermark are verified. |
| Countries, paid cohorts and foreground activity | Existing analytics projections have no verified country history, paid-at-event classification or foreground activity coverage. | Unavailable. Existing subscriber and sync counters retain their original labels. |
| Route reliability | Counters exist for sync reads, writes and conflicts. They provide no verified numerator and denominator for every route. | Explicitly unavailable per unsupported route. |

The legacy blocked row's stored 100 cannot establish that a reader consumed 100% of their allowance. Never put it in the threshold-reach numerator without separate valid evidence. Include a fixture where a reservation crosses a threshold and settlement falls below it. Verify that the measured report does not count that crossing. Daily distinct counts cannot be summed into a range total. UTC quota windows remain unchanged by Cairo display dates.

## First slice to approve

Expose the existing-data snapshot for complete UTC days, initially observed account count, metered operations and quota denials. Include coverage, period, source and freshness. Use one authorized bounded summary read and a single snapshot refresh path with agreed frequency and budget. Opening the page must not scan threshold events, fan out to Gateway or initiate refresh. Wider periods without compatible saved snapshots show unavailable. Existing ingestion, privacy, deletion and capability rules remain in force.

Acceptance verifies duplicate delivery, repeated denials for one account, two-day overlap, projected denial below actual capacity, zero versus missing coverage, Cairo midnight conversion, denied permission and no report-generated calls to Gateway or Drive. Measure query plans and elapsed time using synthetic records before enabling a wider range. Leave historical paid share, countries, precise thresholds and route outcomes in the overall plan with separate producer decisions.
