# Off-center zoom clamping, highlight uniformity, touch selection & one-tap paragraph select (Track 1B)

- Branch: `feat/selection-and-highlight-craft` (merged in PR #222, `f2dadcf`), follow-up `fix/selection-and-zoom-polish` (from `origin/develop`)
- Assignee: Antigravity
- Status: In review (follow-up PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh)

## Root causes

1. **Off-center zoom preview shift:** `wheel` gestures overwrote `startX`/`startY` on every event and neither `ScrollerComponent` nor `PagerComponent` clamped preview translation to post-commit horizontal/vertical scroll bounds, so zooming with the pointer off-center drifted during preview and snapped back to center on commit.
2. **Double-shaded highlights:** Overlapping translucent `.fill` divs blended individually against the canvas and each other, creating darker vertical stripes between Arabic words, horizontal bands across English lines, and double-shaded bidi runs (e.g., `(١)`).
3. **Arabic RTL text-layer overshoot:** Substituted Arabic fonts rendered spans wider or narrower than the PDF's true glyph run width, causing highlights and selections to extend into the margin.
4. **Unstable mobile touch selection:** `.text-layer` used `user-select: none`, `caretOf` returned `null` when a selection boundary sat on a `<br>` or non-`[data-item]` child, and trailing synthetic `click` events after dragging a selection handle could immediately clear the selection.
5. **Paragraph selection friction:** Readers had no optional single-tap way to select a full paragraph across PDF Page Mode, PDF Reading Mode, and EPUB.
6. **Follow-up (real-device Dev test):** Native `::selection` in PDF Page Mode still showed choppy/double-shaded per-span boxes before picking a color; the paragraph select pill was always visible instead of a quiet highlighter pen shown on hover (desktop) or last-touched paragraph (mobile); and a slight post-zoom micro-shake remained due to `prepareZoomCommit` reading a transformed `getBoundingClientRect()`, outer rect vs. `clientWidth` scrollbar mismatch, missing `scrollbar-gutter: stable`, and temporary `DEFAULT_RATIO` on remount.

## Requirements and acceptance criteria

- Off-center `Ctrl+wheel`/pinch zoom keeps initial `startX`/`startY` for the gesture and clamps preview translation to the exact post-commit bounds (horizontally centered when scaled page width `<=` viewport width, measured via `clientWidth`/`clientHeight`; `scrollbar-gutter: stable` is applied on `ScrollerComponent`'s `.viewport` only, avoiding a Chromium right-edge quirk on `PagerComponent`'s `.pan`).
- `PagerComponent.prepareZoomCommit` reads untransformed `previewOrigin` when present, and `PageViewComponent` applies cached bitmap aspect ratio immediately on remount.
- PDF `HighlightLayerComponent` renders each highlight/area annotation inside one isolated `.hl-group` container with group opacity and solid opaque `.fill` rects, eliminating double-shading; note markers stay outside `.hl-group` at full opacity.
- Live PDF Page Mode text selection renders inside one isolated `.sel-group` overlay using `measureSelectionRange` + `mergeLineRects` with solid `--sel-fill` and `--sel-alpha`, hiding native `::selection` only while `.sel-group` is active.
- `measureTextLayer` merges overlapping/adjacent same-line rects (`mergeLineRects`) without bridging column gutters.
- `calibrateTextLayerSpans` corrects upright text-layer spans whose rendered width differs from `item.width` by more than 4% (single read-then-write pass, clamped ratio `[0.5, 2]`).
- `.text-layer` stays `user-select: none` while `span[data-item]` stays `user-select: text` (preventing empty-gap Chromium drags from selecting to the bottom of the page), `MouseSelectionDirective` snaps mouse/pen gap drags within `16×14` px to the nearest span, `caretOf` walks past `<br>`/non-span nodes, and `dismissSelectionOnTap` ignores clicks preceded by a `selectionchange`.
- Optional setting `Settings.oneTapParagraphSelect` (default `false`, available in Reading settings sheet and Settings -> Reading preferences) shows a highlighter pen icon beside paragraphs (`>= 12` trimmed chars) on hover (desktop) or for the last-touched paragraph (mobile) in PDF Page Mode, PDF Reading Mode, and EPUB without mutating `<p>` or EPUB `main` text offsets.

## Verification checklist

- [x] PR #222 unit tests (**316 / 316**) & production build passed; merged to `develop` (`f2dadcf`)
- [x] Follow-up unit tests (**320 / 320** passed locally across 14 files) & production build passed
- [ ] Follow-up PR CI: `verify`, `admin`, Playwright browser shards, Cloudflare Workers Builds
- [ ] Owner Dev verification: highlighter pen hover/touch behavior, live selection single-tone smoothness before choosing a color, and zero post-zoom micro-shake in Scroll & Swipe modes
