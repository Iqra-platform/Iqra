# E9 Launch readiness

Gate enablement on M0 privacy/retention review, synthetic restore drill, legacy writer fence and rollback that drains acknowledged changes before reverting transport. [Reading-change contract](../../../features/drive-gateway/reading-changes.md).


**After M2 and M3.** It ends at milestone **M4**, when the owner approves production. [Master plan](../README.md)

---

## E9.1 Observability and alerts

**Effort** 4 · **Type** chore

**Scope:**

- Workers Logs with sampling: `requestId`, `accountId`, route, status, latency, `limit`.
- Alerts, by email, on:
  - an error rate above 2% for 10 minutes;
  - the governor at `essential`;
  - a dead-letter queue that isn't empty;
  - control-plane ingest lag above 6 hours;
  - Cloudflare spend above 80% of the spending limit.
- An uptime check on `/v1/health`.
- A runbook entry per alert in [operations](../../../operations.md).

**Owner approval:** each alert and notification channel setup.

---

## E9.2 Drive "Open with Iqra" evaluation (G4 follow-up)

**Effort** 3 · **Type** spike · **Depends on** the owner's G4 decision

**Scope:**

- Confirm what Drive UI integration needs for consumer accounts: the Marketplace listing, review and scopes.
- Check whether the "Open with" redirect plus a Gateway code exchange gives `drive.file` access to the opened file with no token on the client.
- Estimate the effort.

**Output:** a recommendation in [book transfers › Drive Picker](../../../features/drive-gateway/book-transfers.md#drive-picker).

---

## E9.3 Production environment and rollout

**Effort** 5 · **Type** chore · **Owner approval:** every production change (second approval for dangerous ones)

**Scope:**

- **The production mirror of E0.5:**
  - OAuth consent screen verification with the domain;
  - the production Worker, Durable Objects and queues;
  - Neon production;
  - Cloud Run;
  - secrets.
- **Rollout:**
  1. `gateway.enabled` on for test accounts;
  2. then for 10% of readers through a remote config rule;
  3. then for everyone.
- **Old app versions** are told to update; direct Drive access is removed once all active installs are on Gateway builds.
- **The production-day checklist** in the [release process](../../../releasing.md).

---

## E9.4 Documentation and handover

**Effort** 2 · **Type** docs

**Scope:**

- Update the [feature index](../../../features.md) and every Proposed page to its built status.
- Write runbooks: key rotation, PITR restore of one ledger, queue dead-letter replay, suspending a reader, a lost ledger.
- Move the KB [work-in-progress](../../../work-in-progress/README.md) notes into their pages.
