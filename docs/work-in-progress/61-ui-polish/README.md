# Shared sheets and UI polish

[Issue #61](https://github.com/Iqra-platform/Iqra/issues/61). Assignee: Codex. Branch: codex/ui-polish. Estimate: 5/10.

The owner approved the five changes and asked that sheet dismissal cover reading settings and book details as well as notes and badges.

## Reproduce

On mobile, open a badge, a note, Book details or Reading settings. Drag down from blank body space or press Android Back. In Arabic, open weekly Reading activity at a narrow viewport and inspect the comparison under Pages and Time.

## Acceptance and verification

- [x] Share dismissal across bottom sheets. Allow a downward drag from blank space and route Android Back to the top open sheet. Keep scrolling and controls usable.
- [x] Show badge titles in the current app language, use Add book with a plus, add direction-aware Profile chevrons, and let Reading activity comparisons wrap.
- [x] Focused unit checks passed (36 tests), plus the Chromium badge flow with a real touch gesture and the Android Back event.
- [ ] Verify PR CI.
- [ ] Verify the deployed preview and Android hardware Back with Reading settings, Book details, badges and notes. Check Arabic and English, stacked sheets, a scrollable sheet and Reading activity on a narrow screen.
