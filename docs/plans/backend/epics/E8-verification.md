# E8 Proof-of-concept verification

Benchmark extra rows including indexes and deletes, RPC, payload bytes, acknowledgement latency, pull delay and daily Drive work. Inject ledger loss, lost ACK, concurrent changes, Drive outage and partial checkpoint failure. Report costs at 1K, 10K and 1M MAU. [Reading-change contract](../../../features/drive-gateway/reading-changes.md).


**E8.1 can be built during lanes A–D; E8.2–E8.4 run after M1.** It ends at milestone **M2**, when the owner approves the measured cost model. [Master plan](../README.md)

Use synthetic accounts and synthetic books only. Never a real reader's data or credentials.

---

## E8.1 Synthetic load harness and measurement

**Effort** 5 · **Type** chore · **Repo** iqra-backend `tools/loadgen`

**Scope:**

- **A script that simulates N readers** with the [cost model's](../../../system/cost-model-and-billing-protection.md#assumptions) daily mix:
  - 8 checks;
  - 3 shard writes;
  - 1 transfer;
  - refreshes;
  - other requests.

  It drives the Dev Gateway through the public API, using test accounts and the Gateway's Dev-only test sign-in (a signed internal endpoint that creates a session for a synthetic `rk` with a FakeDrive-backed adapter, enabled only in Dev).
- **Collect:**
  - Workers and Durable Object metrics: requests, duration, rows read and written, from the Cloudflare GraphQL Analytics API (read-only token);
  - p50 and p95 latency per endpoint;
  - rows written per operation;
  - DO active time per call.

**Output:** a `measurements-<date>.md` table in [work in progress](../../../work-in-progress/README.md).

---

## E8.2 Failure-injection suite

**Effort** 5 · **Type** test · **Depends on** M1

**Scenarios,** each with an expected result from the specs:

1. The ledger is killed between reserve and the Drive call; the budget still holds. Limits scenario 5.
2. The Worker is killed after the Drive create and before commit; no loss. Sync scenario 3.
3. A slow Drive create beyond the lease, while another device commits. Sync scenario 6.
4. A governor shard restarts at 85%. Limits scenario 6.
5. The control plane is down for 6 hours, then recovers. Analytics scenario 2.
6. The queue rejects sends for 3 hours; the outbox backs off and recovers.
7. An alarm handler throws 10 times in a row; it reschedules itself and the reports arrive.
8. A refresh-token copy is reused. Sessions scenario 3.

**Output:** each scenario automated where workerd allows it, otherwise a scripted manual run with logs. Results go in the M2 report.

---

## E8.3 Cost model update from measurements

**Effort** 3 · **Type** docs · **Depends on** E8.1

**Scope:**

- Replace the planning figures with measured ones in:
  - the [cost model](../../../system/cost-model-and-billing-protection.md);
  - the [state store ADR › revised cost](../../../system/decisions/gateway-state-store-options.md#revised-cost-same-assumptions-as-above);
  - [reader ledger › writes per day](../../../features/drive-gateway/reader-ledger.md#writes-per-active-reader-per-day-planning).
- Flag any number more than 25% off the plan, with its cause and a proposed fix.

**Done when:** the owner approves at **M2**.

---

## E8.4 Security verification

**Effort** 3 · **Type** test · **Depends on** M1, E5.2

**Checks:**

- **Tokens:** no Google token in browser storage, network traffic, Android storage or logs (ADR PoC list).
- **Revocation:** blocking is immediate.
- **CSRF:** refused from another origin.
- **Caching:** no public caching of files (`cf-cache-status` absent or `BYPASS`).
- **Uploads:** the upload URL cannot exceed its declared size (E4.2 finding).
- **Cross-reader access:** another reader's file ID gives `404`.

**Output:** a checklist with evidence (redacted) in the M2 report.
