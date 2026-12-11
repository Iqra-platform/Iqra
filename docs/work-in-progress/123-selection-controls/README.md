# Selection controls

- Issue [#123](https://github.com/Iqra-platform/Iqra/issues/123)
- Assignee: Codex. Branch: `codex/selection-controls`.
- Stage: Implementation for Dev review.

## Scope and acceptance

- Open desktop Notes and expand Sort. Open Where to find books and expand Book language. Both controls should use the app's surfaces, typography and focus styles. The open list should use the same tokens where the browser supports styling the native picker.
- Keep native selection and keyboard behavior. Choosing a sort still orders the book groups. Choosing a source language still filters the list independently of the app language.
- Open Settings → Appearance and language in Arabic and English. All language labels should start at the same edge beside their icons, with the interface direction setting that edge and each label retaining its own text direction.

## Verification

- Run the browser scenarios for Notes, book sources and Settings in PR CI.
- On Dev, open both pickers and check light and dark themes, then check the Settings language rows in both directions.
