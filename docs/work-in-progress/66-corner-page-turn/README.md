# Corner page turn and reading controls

[Issue #66](https://github.com/Iqra-platform/Iqra/issues/66) · Codex · `codex/corner-page-turn` · Estimate 6/10

## Reproduction and acceptance

- In PDF and EPUB select Realistic turn, then drag up and in from a lower corner. The current hinge-style effect moves the whole viewport. The approved fold begins at the actual grabbed edge position, holds the opposite top and bottom corners, and leaves the background fixed. Verify both directions, cancelled turns, chapter/page boundaries, zoom and reduced motion.
- In Reading settings remove the duplicate display mode and size controls. The reader toolbar retains them. Always show page direction and disable its controls while scrolling, without clearing the saved direction.
- In Settings, Reading preferences exposes the shared page color and the PDF display default. Use the existing default display field when no position is saved. Keep restore and bulk application behavior for existing positions.
- Verify component tests, the rendered page and gestures in Chromium, Android packaging and integrated Dev deployment before owner acceptance.

Local verification passed: 49 focused unit tests and five Chromium scenarios covering PDF and EPUB folds, reader toolbar controls, and initial PDF view and page color.
