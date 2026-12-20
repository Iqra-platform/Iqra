# Sync v2 S2 — Android Remote Config

- [Issue #186](https://github.com/Iqra-platform/Iqra/issues/186) · Codex · `codex/sync-v2-s2` · `G:/Projects/Iqra-sync-v2-s2`
- [Canonical tracker and progress](../unified-sync-architecture/README.md)
- [Approved requirements and verification](../../design/sync-v2/IMPLEMENTATION.md#s2--android-remote-config-delivery-decision-g6)

Use the public web config origin independently of APK distribution. Verify Android absolute URL, default/override, no credentials, CORS asset headers, last-known-good, and coalesced version-triggered refresh. Production CORS rollout and backend shard version headers are recorded in the canonical tracker. Do not modify production or Cloudflare settings without explicit owner approval.
