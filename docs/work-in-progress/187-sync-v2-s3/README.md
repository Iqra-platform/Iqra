# Sync v2 S3 — Position shards

- [Issue #187](https://github.com/Iqra-platform/Iqra/issues/187)
- Codex, backend `codex/sync-v2-s3-backend` (`G:/Projects/iqra-backend-sync-v2-s3`), client `codex/sync-v2-s3-client` (`G:/Projects/Iqra-sync-v2-s3-client`).
- [Canonical tracker](../unified-sync-architecture/README.md) and [approved spec](../../design/sync-v2/IMPLEMENTATION.md#s3--decouple-lightweight-positions-shard-positionsjson--epub-positionsjson).

Backend expansion first, then client migration. Preserve local and remote legacy positions until their destination shard is acknowledged. Verify both formats and old backups. Client integration requires verified backend Dev deployment.
