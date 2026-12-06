# Low-level design

- **Data model.** `app/src/app/core/models.ts` defines book, annotation and progress records. Use the existing persistence and migration paths when changing stored fields. Backups in `data/backup.ts` validate data before import.
- **Sync.** `sync/sync-scheduler.ts` controls when to sync. `sync/sync-engine.ts` uses the Drive adapter and `sync/merge.ts` to reconcile records. Sharding is in `sync/shards.ts`. Preserve timestamps, tombstones, stable IDs and compatibility with existing Drive data.
- **Authentication.** `auth/auth.service.ts` obtains tokens through Google Identity Services on web and the native Google bridge on Android. `auth/scope-grant.ts` requests extra web permissions when needed. Browser OAuth origins must match the deployed host.
- **Shared sheets.** Mobile sheets accept a downward drag on non-interactive content when that area is at the start of its vertical scroll. The sheet stack directs Android Back to the most recently opened sheet before the app navigates. Desktop uses centered dialogs.
- **Readers.** PDF and EPUB features have separate rendering implementations and share selection, appearance and library services where appropriate. PDF highlight anchors may use embedded normalized page rectangles. EPUB locators are specific to the publication structure. Realistic turning is an optional book setting. EPUB paginates its sandboxed chapter into viewport-sized columns and keeps its existing chapter and text-offset locations across layout changes.
- **Reading preferences.** Fresh imports read the saved per-format defaults at book creation. Bulk application updates live book settings in one local transaction and publishes the committed changes to sync. Positions, marks and annotations stay in their existing stores.
- **Imports.** `data/reading-imports/` parses source files, matches records to books, previews results, and applies imports via the existing data layer. Keep repeat imports idempotent.
- **Updates.** Angular service-worker events drive web update prompts. Android checks the public release manifest configured for its build. [Operations](../operations.md) defines the manifest and release artifact.

Use the [feature index](../features.md) to locate source and verification.
