# Dev debug screen for the mobile Chrome sync bug

- Issue: [#112](https://github.com/Iqra-platform/Iqra/issues/112), with the PR linked from it
- Assignee: Claude Code. Branch: `claude/dev-debug-panel`
- Status: implemented and in review. Next: the owner reproduces the bug on the `develop` preview and pastes a report.

## Requirements

The owner approved these on 2026-12-09.

- The screen opens by shaking the phone, with `?debug=1`, or with 7 taps on the version in Settings › About.
- It exists in Dev builds only, never in production.
- It shows a snapshot and a 500-entry log. The log survives a reload.
- Copy report puts both on the clipboard. Sync now, Refresh and Clear log are also there.
- It records no secrets or reader content: counts, 8-character id prefixes, states and error messages only.

### Reproduction (bug)

1. In Chrome on Android, open the web app signed in to the same account as the APK.
2. The first sync shows the library. A few seconds later, books and notes disappear.
3. A refresh does not bring them back. The APK and desktop Chrome still show everything, and so does a narrow desktop window.
4. Clearing site data helps for a while, then it breaks again. The web also asks to reconnect often.

## Plan and progress

- [x] `debug/debug-flag.ts`: `DEBUG_TOOLS` comes from the `IQRA_DEBUG_TOOLS` define. `scripts/build.mjs` turns it on for `IQRA_CHANNEL=dev`, which the Android Dev workflow sets, and for `WORKERS_CI_BRANCH` other than `main` (Cloudflare previews). Elsewhere it follows `!environment.production`.
- [x] `debug/diag-log.ts`: the ring buffer, uncaught error capture, and page and online events.
- [x] `debug/debug-trigger.ts`: shake, URL and version-tap triggers.
- [x] `debug/debug-panel.component.ts` and `debug/debug-snapshot.ts`: the screen itself, mounted with `@defer` in `app.html`.
- [x] Logging:
  - sync passes, skips, the listing, each merge that changes local data (with `hidesLocal`, the ids hidden and the deleting device), duplicate drops and pushes
  - auth token, renewal failures, expiry and rejections
  - repo soft deletes and failed live queries
  - DB open, blocked and versionchange events
- [ ] Owner report from mobile Chrome, then the root cause and its fix (a separate change).

## Verification and release

- Unit tests: `debug/debug.spec.ts` passes. The sync, core, auth, settings and app suites pass (329 tests).
- Production build: the compiled flag is `false` (`var i=!1` before the `iqra.diag` key), so nothing logs or opens.
- Pending:
  - owner check on the `develop` preview in mobile Chrome
  - a production check that shaking does nothing
