# Sync v2 S6.2 — live client and calm remote position handoff

- [Issue #190](https://github.com/Iqra-platform/Iqra/issues/190) · Codex · `codex/sync-v2-s6-client` · `G:/Projects/Iqra-sync-v2-s6-client`
- [Backend S6 draft PR #75](https://github.com/Iqra-platform/iqra-backend/pull/75)
- Branch from develop `5d1d498` with S5.2 commit cherry-picked as `973d3d4`; rebase after S3, S4 and S5 integrate. S6.1 must deploy before this branch can merge.

The `GatewayDrive` observes the peer header on all shard responses including 304; `LiveSyncService` opens an ephemeral single-use ticket socket only for visible online entitled sessions with peers, handles ping/pong and coalesced revision pull, closes on background and solo grace, and falls back to 20-second visible polls after two failures. The normal sync scheduler and local state remain intact. The engine retimes pending position, annotation and review deadlines when entering/leaving Live Mode. PDF and EPUB position hints compare the most recent remote position to local changes and require explicit Jump; Dismiss keeps the current view.

Final local app typecheck and 170 tests in six focused Angular suites passed, including the GatewayDrive conditional 304 presence regression. Gateway S6.1 CI passed both Gateway and Control Plane. Real two-device latency, hibernation, native Access, and deployed device/RTL/keyboard acceptance remain gated on S3 Gateway Dev credential restoration, S4 migration acceptance and contract, and S5/S6 backend deployment. No production settings changed.
