# Reduce Drive sync quota use

- Issue [#102](https://github.com/Iqra-platform/Iqra/issues/102). PR: to be opened to `develop`.
- Assignee: Claude Code. Branch `claude/sync-quota`. Worktree `G:/Projects/Iqra-sync-quota`.
- Status: In progress. Next action: open the PR and let CI run the unit, production build and Playwright suites.

## Requirements

Approved by the owner on 8 December 2026 ([decision record](../../architecture/adr-backend-direction.md)). Cut Google Drive API use without hurting the reading experience or risking data. No backend.

Acceptance criteria:
- Every change is saved locally at once. No change is lost when a Drive call fails, the app is killed or a device is offline.
- Notes, highlights, library and settings reach Drive within `contentFlushMs`. Progress (position, read pages, sessions) reaches Drive within `progressFlushMs`, or at once when the reader closes or the app is hidden.
- A pass that finds Drive unchanged since the last full pass costs one metadata read and the writes it needs. No listing, no JSON download.
- Shards are not downloaded before a write when Drive still has the version this device merged.
- Two devices editing the same shard converge.
- Remote configuration with bounds, kill switches for automatic sync and uploads, a manual-sync cooldown and a rate-limit backoff.

## Plan and progress

- [x] `sync/sync-config.ts`, `public/config/sync.json`, `IQRA_SYNC_CONFIG_URL` build define
- [x] `DriveAdapter.fileInfo` (Google and fake), fake Drive call counters
- [x] Engine: flush classes, quick pass and change marker, no re-download before a write, backoff, `flush()`, `manualSync()`, uploads switch
- [x] Scheduler: hidden and page-hide flush, quick polls and stale checks, config-driven intervals, `autoSync` switch
- [x] Settings › Sync now uses the cooldown
- [x] Unit tests: engine quota and convergence, scheduler, config
- [x] Docs: [Drive sync](../../architecture/sync-quota.md), ADR, feature index, low- and high-level design, operations, changelog
- [ ] PR, CI, Dev deployment, owner test

## Verification and release

Local: `ng test` 1,758 of 1,760 pass. The two `stats/heatmap.spec.ts` failures depend on today's date and also occur without this change.

Owner tests on Dev:
1. Two devices: add a note on one. It appears on the other within about 20 s of the next check, or at once after Sync now.
2. Read for a few minutes, then close the book. The position appears on the other device after its next check.
3. Airplane mode: edit, close, reopen online. The changes reach Drive.
4. Settings › Sync now twice quickly: the second tap does nothing new.
5. In Google Cloud Console › APIs › Drive › Metrics, compare requests per minute while reading, before and after.
