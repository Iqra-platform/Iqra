---
name: iqra-design-craft
description: Design and UI/UX craft guide for Iqra — literary calm aesthetic, three finalized color palettes with darker navigation chrome, UI/UX laws, motion, micro-details, RTL rules, and Stitch workflow. Read before designing, critiquing, or styling any Iqra screen, sheet, icon, or theme.
---

# Iqra Design Craft

Use this skill whenever designing, restyling, critiquing, or implementing UI inside **Iqra** (Angular + Capacitor, bilingual Arabic/RTL & English/LTR).

## 1. Visual Identity & Aesthetic Principles

- **Calm literary sanctuary, never generic SaaS or AI slop.** Surfaces feel like quiet paper, ink, and cloth-bound volumes—inviting deep reading rather than competing for attention.
- **No decorative wooden bookshelves** or busy skeuomorphic clutter (explicitly rejected by the owner). Reserve tactile craft for book covers, crisp typography, subtle elevation, and thoughtful spacing.
- **60–30–10 color balance:** ~60% calm canvas (`--bg`), ~30% soft glare-free reading/card surfaces and darker navigation chrome (`--surface`, `--chrome-bg`), ~10% deliberate accent ink (`--accent`, `--accent-2`).

## 2. Three Finalized Palettes & Floating Sidebar Rail Rule

Always reference CSS custom properties from `app/src/app/ui/tokens.css` (never hardcode hex colors inside components):

| Palette Key | English Name | Arabic Name | Character | Light Canvas (`--bg`) | Floating Rail (`--rail-bg`) | Card Surface (`--surface`) | Accents (`--accent` / `--accent-2`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `linen` *(default)* | Warm Linen | **مخطوطة وورق** | Ivory paper, olive ink & warm ochre | `#FAF8F4` | `#F1EEE8` | `#FFFFFF` | `#3A5E47` / `#C77B34` |
| `emerald` | Andalusian Emerald | **حِبر وزُمُرُّد** | Matte petrol-teal rail, pearl paper & brass | `#F8FAFA` | `#13272A` | `#FFFFFF` | `#0F6063` / `#C28A32` |
| `modern` | Reading Lamp | **مصباح القراءة** | Daylight alabaster, Prussian blue & terracotta | `#F7F8FA` | `#ECF0F5` | `#FFFFFF` | `#254A73` / `#C45B3A` |

- **Floating rounded sidebar (`قائمة عائمة`):** On wide web, navigation lives in a full-height rounded rail (`border-radius: 20px`) using `--rail-bg`, `--rail-fg`, `--rail-muted`, `--rail-active-bg`, and `--rail-active-fg`, with a toggleable **Today's quote / اقتباس اليوم** card tucked at the bottom (`iqra.device.hideSidebarQuote`).
- **Unified Reading Desk (`مكتب موحّد`):** Wide Library pairs Continue Reading beside a sleek horizontal rail of tactile mini-covers for Recently Read inside one compact card (`~195–210px` tall) so the Library grid stays visible above the fold.
- **Zero AI slop:** No neon blues/cyans, no cyber purples, no noisy radial background meshes (`--bg-mesh: none`), no muddy beige, no hospital mint.
- **Dark mode luminance elevation:** Closer cards/dialogs (`--surface`, `--surface-2`, `--surface-elev`) grow progressively lighter than `--bg`, rather than relying on muddy dark shadows.
- **Reader toolbar invariant:** Keep `--tool-bg: oklch(0.21 0.014 68)` on default `linen` light mode (verified by PDF/EPUB reader E2E tests).

## 3. Core UI/UX Laws Applied to Iqra

1. **Law of Proximity & Common Region:** Group related controls inside one subtle bordered region (e.g., the single `.adv-card` for Advanced Reading Settings; the unified opt-out action card in Reading Session Summary) rather than floating loose lines.
2. **Progressive Disclosure:** Keep high-frequency choices visible up front (`Page color`, `Page turn`, `Track progress by`) and tuck power-user controls (`One-tap paragraph select`, `Page direction`, `Margin crop`) inside a clean collapsed drawer.
3. **Visual Hierarchy & Scannability:** Give summaries a calm centered focal point (icon medallion → title → hairline-bounded 2-column `tabular-nums` metrics → single quiet quote → clear primary CTA). Avoid heavy stacked grey boxes for simple numbers.
4. **Hick's & Fitts's Law:** One clear primary CTA per sheet/view. Interactive targets must be **≥ 44px** on touch screens.
5. **Contrast & Readability:** Meet **WCAG AA** (`≥ 4.5:1` body text, `≥ 3:1` large text and active UI boundaries) on every palette and mode, including muted text on `--chrome-bg`.
6. **Peak-End Rule & Autonomy:** End reading sessions warmly and respectfully without guilt, streaks shaming, or social pressure. Always offer a single clear opt-out path with its restore hint nested inside the same control.
7. **Recognition over Recall:** Use mini-visual previews (e.g., `أ ب` / `Aa` paper swatches, page-turn icons, live mini-page Margin Crop frame) instead of text-only toggles.

## 4. Ten Micro-Craft Techniques

1. **Concentric radii:** `R_outer = R_inner + padding` (e.g., card `20px`, control `12px`, swatch/inner pill `8–9px`).
2. **Alpha borders:** Use subtle translucent borders (`--line`, `--line-strong`) that melt cleanly into any surface.
3. **Matched icon weight:** Keep inline/duotone icons in `app/src/app/ui/icons.ts` at `1.7` stroke weight with soft `fill-opacity=".09–.14"` ink washes.
4. **Masked scroll edges:** Fade overflowing toolbars/rails softly instead of hard clipping (`mask-image`).
5. **Calm motion:** Prefer `150–280ms` `cubic-bezier(.22, 1, .36, 1)` transitions; honor `prefers-reduced-motion`.
6. **Blurred/subtle icon swaps:** Smooth state transitions without bouncy distraction.
7. **Dynamic viewport height:** Always use `100dvh` instead of `100vh` for full-height shells and sheets.
8. **Logical RTL/LTR CSS:** Use `margin-inline`, `padding-inline`, `inset-inline-start/end`, `border-inline-end`, and `text-align: start/end`. Wrap user/book titles in `dir="auto"` or `<bdi>`.
9. **Tabular numerals:** Always apply `font-variant-numeric: tabular-nums` to stats, timers, page counts, badges, and slider readouts.
10. **Clean focus states:** Visible `2px solid var(--accent)` focus rings with `outline-offset` on keyboard navigation.

## 5. Required State & Accessibility Coverage

Every redesigned component must cleanly handle:
- **Both RTL (Arabic) and LTR (English)** with idiomatic typography (`--ui`, `--book`, `--display-ar`).
- **Light, Dark, and System** modes across all 3 palettes (`linen`, `emerald`, `modern`).
- **Interactive states:** default, hover, active/selected, disabled/dimmed (e.g., Page direction when scrolling), focus-visible, saving/busy, and error fallback.
- **Test contracts:** Keep semantic roles (`role="radio"`, `role="switch"`, `role="dialog"`, `<dl>/<dt>/<dd>`) and `data-testid` hooks intact. When adding decorative glyphs (`أ ب` / `Aa`) inside labeled radio buttons, render them via CSS `::before { content: attr(data-glyph); }` or `aria-hidden="true"` so accessible names and `textContent` stay exact.

## 6. Design Exploration Workflow (Stitch)

- Use **Google Stitch** (`StitchMCP`, free sign-in) for targeted visual explorations when exploring multiple layout directions before editing code (e.g., reading sheets, summary dialogs, onboarding screens).
- Save/sync `DESIGN.md` with Iqra's 3 finalized palettes and darker-chrome rule before generating screens.
- Review owner comments directly on the Stitch project, synthesize winning elements into code, and **always verify** with unit tests, production build, and live Dev preview.
- Keep `docs/work-in-progress/product-strategy-roadmap/README.md` updated with locked-in visual decisions.
