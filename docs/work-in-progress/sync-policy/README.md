# Sync policy and remote configuration (deliverable 4)

- **Assignee:** Claude Code
- **Branch:** `claude/sync-policy`
- **Status:** implemented; PR open against `develop`.
- **Design:** [sync policy](../../features/sync/sync-policy.md), [remote configuration](../../features/platform/remote-config.md).

## What changed

- Per-class sync timing (debounce and max wait), flush events, automatic pass budgets and retry backoff: `app/src/app/sync/sync-policy.ts`, `sync-engine.ts`, `sync-scheduler.ts`.
- Manual sync cooldown and hourly and daily limits: `sync/manual-sync.ts` and the Settings account section.
- Remote configuration with safe ranges, last-known-good and kill switches: `core/remote-config.ts`, `public/config/v1.json`, `public/_headers`.

## Verification

- Unit tests: `sync-policy.spec.ts`, `remote-config.spec.ts`, the updated `sync-engine.spec.ts` (including the 30-minute session measurement) and `account.section.spec.ts`.
- Browser suites run locally: library, settings, EPUB.
- Pending: owner acceptance on the Dev build.
