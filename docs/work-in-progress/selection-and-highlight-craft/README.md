# Off-center zoom clamping, highlight uniformity, touch selection & one-tap paragraph select (Track 1B)

- Branch: `feat/selection-and-highlight-craft` (from `origin/develop` `c8548f0`)
- Assignee: Antigravity
- Status: In review (PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh)

## Root causes

1. **Off-center zoom preview shift:** `wheel` gestures overwrote `startX`/`startY` on every event and neither `ScrollerComponent` nor `PagerComponent` clamped preview translation to post-commit horizontal/vertical scroll bounds, so zooming with the pointer off-center drifted during preview and snapped back to center on commit.
2. **Double-shaded highlights:** Overlapping translucent `.fill` divs blended individually against the canvas and each other, creating darker vertical stripes between Arabic words, horizontal bands across English lines, and double-shaded bidi runs (e.g., `(١)`).
3. **Arabic RTL text-layer overshoot:** Substituted Arabic fonts rendered spans wider or narrower than the PDF's true glyph run width, causing highlights and selections to extend into the margin.
4. **Unstable mobile touch selection:** `.text-layer` used `user-select: none`, `caretOf` returned `null` when a selection boundary sat on a `<br>` or non-`[data-item]` child, and trailing synthetic `click` events after dragging a selection handle could immediately clear the selection.
5. **Paragraph selection friction:** Readers had no optional single-tap way to select a full paragraph across PDF Page Mode, PDF Reading Mode, and EPUB.

## Requirements and acceptance criteria

- Off-center `Ctrl+wheel`/pinch zoom keeps initial `startX`/`startY` for the gesture and clamps preview translation to the exact post-commit bounds (horizontally centered when scaled page width `<=` viewport width).
- PDF `HighlightLayerComponent` renders each highlight/area annotation inside one isolated `.hl-group` container with group opacity and solid opaque `.fill` rects, eliminating double-shading; note markers stay outside `.hl-group` at full opacity.
- `measureTextLayer` merges overlapping/adjacent same-line rects (`mergeLineRects`) without bridging column gutters.
- `calibrateTextLayerSpans` corrects upright text-layer spans whose rendered width differs from `item.width` by more than 4% (single read-then-write pass, clamped ratio `[0.5, 2]`).
- `.text-layer` allows `user-select: text` (with UI buttons explicitly `user-select: none`), `caretOf` walks past `<br>`/non-span nodes, and `dismissSelectionOnTap` ignores clicks preceded by a `selectionchange`.
- Optional setting `Settings.oneTapParagraphSelect` (default `false`, available in Reading settings sheet and Settings -> Reading preferences) shows subtle margin markers beside paragraphs (`>= 12` trimmed chars) to select the whole paragraph in one tap in PDF Page Mode, PDF Reading Mode, and EPUB without mutating `<p>` or EPUB `main` text offsets.

## Verification checklist

- [x] Focused unit tests across 14 reader & EPUB specs (**316 / 316** passed locally)
- [x] Production build: `npm run build -- --configuration production` from `app/` passed (only pre-existing budget warnings)
- [ ] PR CI: `verify`, `admin`, Playwright browser shards, Cloudflare Workers Builds
- [ ] Owner Dev verification: off-center zoom in Scroll & Swipe modes, Arabic & English highlights, mobile touch selection handles, one-tap paragraph selection in PDF Page Mode, Reading Mode, and EPUB
