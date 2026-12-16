# E6 Control plane (Lane F)

**After M0.** It depends only on E0.2 (contracts) and E0.4 (schema), not on Gateway code. Recorded fixture messages stand in for the Gateway until M1. [Master plan](../README.md)

Main specs: [Control plane](../../../features/control-plane/README.md), [Usage analytics](../../../features/control-plane/usage-analytics.md), [Data retention](../../../features/accounts/data-retention.md), [Backend guidelines](../../../system/backend-guidelines.md).

---

## E6.1 Service skeleton, security and the HMAC client

**Effort** 4 · **Type** feature · **Depends on** E0.4

**Scope:**

- **Spring Boot 3, Java 21:** Liquibase on startup with the migrator role; the app runs as `iqra_app`.
- **Two security chains:**
  - `/internal/**` verifies the HMAC signature (E0.2 scheme; 300 s window; key ID);
  - `/admin/**` verifies the Cloudflare Access JWT (`Cf-Access-Jwt-Assertion`, team JWKS, audience) and then `admin_users`.
- **`GatewayClient`:** a signed client for `/internal/readers/*`.
- **Errors** in the shared error shape.
- **Cloud Run config:** min 0, max 1, concurrency 80, 512 MiB.

**Touches:** `control-plane/src/main/java/…/security/*`, `…/gateway/GatewayClient.java`, `application.yml`.

**Tests:**

- Signature: valid, expired, wrong key, body tampering.
- Access JWT: valid, wrong audience, not in `admin_users`.
- A Testcontainers integration test.

**Manual review:** on Dev, an unsigned `curl` to `/internal/ingest` gets `401`. `/admin/readers` without Access gets `403`.

---

## E6.2 Ingest endpoint and the queue consumer

**Effort** 5 · **Type** feature · **Depends on** E6.1, E0.2 · **Repo** both parts in iqra-backend (consumer Worker in `gateway/src/adapters/cloudflare/queue/consumer.ts`)

**Scope:**

- **The consumer Worker:** batches of up to 100 or every 30 s → `POST /internal/ingest`. Retry on non-2xx; after 100 retries, the dead-letter queue.
- **`POST /internal/ingest`:**
  - validate each message against its JSON Schema;
  - write in one transaction, idempotent on `event_id`;
  - route by kind into `accounts`, `reader_usage_daily`, `usage_threshold_events`, `abuse_cases`, `governor_daily`, `abuse_markers`;
  - create stub accounts for unknown IDs;
  - send invalid messages to `ingest_dead_letters`;
  - respond `{accepted, duplicates}`.

**Tests:** [control plane](../../../features/control-plane/README.md#scenarios-acceptance) scenarios 1 and 4; [analytics](../../../features/control-plane/usage-analytics.md#scenarios-acceptance) scenarios 2 and 3, with fixture messages; out-of-order `usage.daily` before `account.created`.

**Manual review:** send a fixture batch to Dev with the provided script. The rows appear; sending it again changes nothing.

---

## E6.3 Admin API

**Effort** 6 · **Type** feature · **Depends on** E6.1

**Scope:** every endpoint in the [admin API](../../../features/control-plane/README.md#admin-api-called-by-the-admin-console) except analytics (E6.4).

- Each mutation writes `audit_log` first, calls the Gateway, then marks the audit row succeeded or failed.
- Reader search by email or account ID.
- Reader detail merges live Gateway data with Postgres history.
- Switches and the limits object, validated against `limits.ts` ranges.
- `cost_rates` editing.

**Tests:** control-plane scenarios 2 and 3; a validation error for an out-of-range limit; the audit row on a Gateway failure.

**Manual review:** with curl and an Access token on Dev:

1. Suspend a test reader with a reason.
2. That reader's app shows the suspension.
3. The audit log lists it.
4. Restore the reader.

---

## E6.4 Analytics jobs and API

**Effort** 7 · **Type** feature · **Depends on** E6.2

**Scope:**

- **The nightly job** ([steps 1–6](../../../features/control-plane/usage-analytics.md#nightly-job-0200-utc-spring-scheduled-idempotent-per-day)): cost, monthly upsert, rollups with `percentile_cont`, `limit_rollup`, outliers into `abuse_cases`, medians published to the Gateway limits object, partition maintenance, and a 7-day recompute for late data.
- **The `/admin/analytics/*` endpoints,** reading only the rollup tables, plus per-reader rows for one reader.

**Tests:**

- Analytics scenarios 1, 4 and 5 against generated data: 1,000 readers, known distributions, percentiles checked against a direct SQL calculation.
- Idempotent reruns.

**Manual review:** run the generator script on Dev, trigger the job through the Dev-only endpoint, then open `/admin/analytics/limits`. The numbers match the generator's known shares.

---

## E6.5 Retention and deletion jobs

**Effort** 3 · **Type** feature · **Depends on** E6.2

**Scope:**

- On `account.deleted`: anonymise `accounts`, delete per-reader usage rows (cascade), keep or create `abuse_markers` while a suspension is active.
- Daily retention: drop daily partitions after 90 days, threshold events after 13 months, monthly rows after 25 months, `processed_events` after 30 days, closed abuse cases after 1 year, audit after 2 years.

**Tests:** [data retention](../../../features/accounts/data-retention.md#scenarios-acceptance) scenarios 3 and 4 (with a time-travel clock).

**Manual review:** delete a Dev test account. The next morning, its `accounts.email` is null and it has no usage rows.
