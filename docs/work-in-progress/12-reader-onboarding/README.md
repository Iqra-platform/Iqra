# Reader onboarding

- Assignee and follow-up branch — Codex, `codex/reader-onboarding-tour`
- Worktree — `G:/Projects/Iqra-reader-onboarding-tour`
- [Issue #12](https://github.com/Iqra-platform/Iqra/issues/12) and [PR #20](https://github.com/Iqra-platform/Iqra/pull/20)
- Snapshot — [PR #25](https://github.com/Iqra-platform/Iqra/pull/25) is on `develop`. Owner review requested the home guide's interactive spotlight pattern.

## Requirements and decisions

Use the [interactive mockup](tour-preview.html) for approval before changing the app. The proposed guide is nonmodal, uses one short callout with an arrow and no step title, and works on mouse, keyboard and touch. Highlighted controls remain usable. No reading preference or annotation changes until the reader uses a real control. Next and Skip let readers finish without changing their book. Keep replay in Reading settings and preserve the reading position when closing or replaying the guide.

1. Point to Contents & notes to browse chapters and revisit notes and summaries. If a PDF has no chapter list, point readers to the page number for direct navigation.
2. Point to Aa. Tapping it opens the real Reading settings.
3. Point to Track progress by in PDFs. For EPUB, explain automatic progress without pointing to a setting that does not exist.
4. Point to a readable text region, then move the callout to Note once text is selected. For image-only PDF pages, use Select area when available.
5. Point to the reader toolbar and reveal its Undo and Redo controls. Leave their enabled state tied to annotation history.

## Progress and verification

- [x] Implement the guide, replay, and focused reader test. Entry points are `app/src/app/reader/reader-guide.component.ts`, `reading-settings.sheet.ts` alongside it, and `app/e2e/reader.spec.ts`.
- [x] Update the feature index. The focused browser scenario, Angular template compilation, and the branch CI unit test and production build passed at the recorded commit.
- [x] Tell the user's five points in four short steps in English and Arabic. Pair settings with progress, then end with a dedicated Undo and Redo tip. Keep format-specific and no-contents hints visible on touch devices.
- [x] Prepare the five-step interaction mockup and acceptance criteria.
- [x] Implement the approved anchored guide using the home onboarding pattern. The mobile-width browser scenario passed for live Contents and Settings buttons, progress, selection and Note, Undo and Redo guidance, and replay.
- [ ] Record the integrated Dev version and owner acceptance. Test PDF with and without Contents, EPUB, Arabic/RTL, toolbar scroll on mobile, skip, and replay.
