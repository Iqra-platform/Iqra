# Desktop web layout for Iqra

- Issue [#36](https://github.com/Iqra-platform/Iqra/issues/36)
- Assignee Codex
- Branch `codex/desktop-web-layout` based on `develop` at `5673153`
- Worktree `G:/Projects/Iqra-desktop-web-layout`
- Stage In progress. The owner approved the criteria and the 1024 CSS px breakpoint.

## Requirements and acceptance

See [the issue](https://github.com/Iqra-platform/Iqra/issues/36) for the requirements and acceptance checklist. The owner approved the desktop mockup as the visual direction and requested parity with the existing app. The owner approved the 1024 CSS px threshold and dialog presentation in the task chat.

## Design and subtasks

- [x] Agree on the criteria in the issue with the owner.
- [x] Expose a single wide-web presentation boundary. Use the existing platform helper to retain Android's mobile layout. Let language direction control the side of the navigation.
- [x] Lay out the existing five main routes and add a shortcut to the same Profile route in the header. Keep the current translations, icons, review badge and router behavior in one place.
- [x] Lay out the Library greeting, quote, import, dedicated Continue reading shelf and book grid. Reuse `recentViews` and its existing five-book limit.
- [x] Adapt Book Details and Library overlays through shared presentation. Reuse the existing category, filter, sort and form logic. Use presentation inputs or styles where the difference is visual and extract view-only components where markup diverges.
- [ ] Update the feature index, design documentation and Unreleased, then open a PR to `develop` and record the preview and test steps.

## Verification

Compare desktop Arabic and English at 1024 and 1440 CSS px, narrow web, and Android. Check focus and keyboard dismissal in dialogs, routing and Profile links, theme coverage, import, search, sort, category multi-select, and filter reset. Open each of five recent books and verify its saved reading position. Confirm the compact layout has its existing controls and that resizing preserves the current route and Library state. Use synthetic book data.

Local TypeScript check and 32 focused App and Library unit tests passed. The desktop navigation and filter browser scenarios passed. A repeat run is checking one intermittent sample-import timeout in the existing navigation suite. PR CI, the protected task preview, Android device verification and the owner acceptance walkthrough are pending.
