# Sync v2 S4 — ReadingPilot retirement

- [Issue #188](https://github.com/Iqra-platform/Iqra/issues/188) · Codex · `codex/sync-v2-s4-client` · `G:/Projects/Iqra-sync-v2-s4-client`
- [Approved plan](../../design/sync-v2/IMPLEMENTATION.md#s4--retire-isolated-readingpilot-journal-dr-02)
- [S3 gate and shared handoff tracker](https://github.com/Iqra-platform/Iqra/blob/codex/sync-v2-s3-client/docs/work-in-progress/unified-sync-architecture/README.md)

## Preparation checkpoint

The branch starts from app develop `5d1d498` and prepares the S4.1 migration bridge while S3.2 is gated on backend Dev deployment. Rebase onto the integrated S3 client before opening a reviewable integration candidate. The bridge does not remove the old routes or perform a migration on any real reader account. It removes new pilot enrollment from the protected Dev diagnostic page and provides an explicit migration action for the existing selected pilot book. The action drains a full snapshot and subsequent changes using the existing authenticated pilot port. Pending and rejected local operations remain in the old store and are reapplied using original timestamps. Cursor and migrated records commit together. Before the pilot selection is cleared, the standard position and annotation shard dirty flags and migration marker commit in one IndexedDB transaction. Normal shard sync then runs and reports whether the upload is acknowledged. A failed network read or upload retains local data and can be retried. Existing IndexedDB version 6 and older records remain readable.

## Acceptance and dependencies

- Synthetic local tests passed (60 tests across ReadingPilot and SyncEngine): full snapshot/changes, newer local values, pending outbox recovery, failed fetch retaining selection, failed shard acknowledgement retaining dirty flags, pagination/cursor expiry, account switch, and actual standard Gateway CAS two-device verification.
- Confirm the S3 position shard migration is integrated, then rerun S4 CI on the updated base. Do not merge the bridge before S3 backend deployment and S3 client integration.
- Owner must verify the migrated pilot records on the Dev devices, including deletions, and confirm all old pilot callers have stopped before contracting the Gateway routes. After that, remove the pilot client runtime/exclusion code and then backend journal/checkpoint routes and catalog keys, preserving dormant storage. No cloud settings, production deployment, or secret/table deletion is authorized here.


## Client contraction candidate

Prepared on codex/sync-v2-s4-client-contract from current develop with S3.2 and S4 migration bridge changes cherry-picked. Remove pilot service, enrollment/diagnostic calls, config keys and SyncEngine exclusion logic after owner accepts migration. Keep the v6 IndexedDB table and old outbox state dormant. The contract draft must not deploy until the bridge has deployed and every old pilot install is confirmed migrated. Rebase on integrated S3/S4 bridge first. Fresh v5 and v6 fixtures verify normal book files, positions and queued sync data still open, including dormant pilot data.

Final contraction checkpoint: app TypeScript typecheck and 75 focused Angular tests passed. Admin build, seven edge tests, and the complete synthetic browser settings/plan/report/support/campaign check passed. Admin active catalog and setting navigation omit old pilot keys, while historical usage reports remain available. Backend contraction draft https://github.com/Iqra-platform/iqra-backend/pull/76 is gated on deployment of this client candidate. The migration bridge itself remains in draft PR #197 awaiting S3 deployment and owner migration acceptance.
