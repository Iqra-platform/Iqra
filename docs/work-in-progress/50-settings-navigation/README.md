# Organize Settings for web and Android

- [Issue #50](https://github.com/Iqra-platform/Iqra/issues/50)
- Assignee Codex
- Branch `codex/settings-navigation` based on `develop` at `a363f49`
- Worktree `G:/Projects/Iqra-settings-navigation`
- Stage In progress. The owner approved the settings concept and requested clickable legal document labels and full weekday names.

## Scope

Reuse the same settings and state on both layouts. Show a searchable section index beside the selected section on wide web, and show the index or section on compact web and Android. Preserve the direct Privacy link, old legal deep links and existing Downloads route. Reuse the legal dialog and localized full weekday names.

## Progress and verification

- [x] Implement the grouped index, search and focused section views.
- [x] Add the visual theme choices and full reminder day labels. Preserve existing settings and actions.
- [x] Route Privacy and About through the shared settings layout and legal dialog.
- [ ] Verify sign-out, legal links, downloads, backups and live navigation in the focused suites and PR CI.
- [ ] Share the preview. Owner acceptance on web and Android is pending.

Use the existing synthetic PDFs and fake OAuth/Drive fixtures in CI. The owner can follow the PR walkthrough to test the task preview.
