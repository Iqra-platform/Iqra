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


## Desktop refinements

The owner approved mock V3 for wide web and desktop use. Codex owns this follow-up in `codex/desktop-refinements` at `G:/Projects/Iqra-desktop-refinements`, based on `8b93f05`. Estimate 8/10.

- [x] Add Stats, Settings and Privacy to the existing wide sidebar and group reading and account destinations.
- [x] Compact the Library controls, covers and five-book resume shelf.
- [x] Share Notes actions across wide list/detail and compact cards. Show due Review cards first with Practice in the header.
- [x] Widen Community, Profile, Settings and Stats using the existing content and actions.
- [ ] Verify navigation, layouts in English and RTL, and shared workflows through local checks and PR CI. Merge into develop after CI, confirm preview build, and return issue #36 to In review for owner verification.


## Profile and spacing follow-up

- Branch `codex/desktop-spacing-profile`. Assignee Codex.
- The owner approved putting Overview and its Stats link before Goals on wide Profile and tightening unnecessary desktop gaps. UX copy is tracked separately in [#42](https://github.com/Iqra-platform/Iqra/issues/42).
- Reuse the Profile summary, stats route, and existing goal state. Stack desktop Stats summaries independently, and let Settings cards and Notes size to their content. Keep compact behavior.
- Verify Profile heading order and the Stats link at 1024 px in English and 1440 px in Arabic, the compact layout below the desktop breakpoint, and existing Stats and Settings flows. Record CI, the merge and Dev preview in the PR.
