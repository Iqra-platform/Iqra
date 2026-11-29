# Palette proposal: Warm Paper & Olive

Status: implemented as the **Calm** theme in [#15](https://github.com/Iqra-platform/Iqra/issues/15), alongside Modern (the original look) and Dark (the original dark tokens). Design history: [#9](https://github.com/Iqra-platform/Iqra/issues/9).

**What shipped differs from the proposal below:** Calm is a light theme only, and System at night uses the existing Dark tokens rather than an olive dark. The `--brand` and `--brand-text` tokens are not added yet, because nothing uses them. The default highlight swatch in Calm is ochre (`--sw-yellow: #D9B06A`). The selection toolbar uses `--tool-bg`, which is near-black in every theme. Mockup: [mockups/round8-warm-paper-olive.png](mockups/round8-warm-paper-olive.png).

**Product promise:** *A personal space to read, retain knowledge, and grow.*

The layout, components and fonts stay as they are. Only the colour tokens in `app/src/app/ui/tokens.css` change, plus the dark reader selection toolbar agreed earlier.

## Owner palette

| Role | Hex |
|------|-----|
| Background | `#F7F4EC` |
| Surface | `#EBE7DB` |
| Primary | `#596B48` |
| Text | `#30352B` |
| Accent | `#B38A52` |

## How the colours are used

- **Olive (primary)** is for anything you can act on: primary buttons, progress bars, the active tab and the active navigation item. It's the one action colour, so the next step is always obvious.
- **Ochre (accent)** is for what's personal: highlights, the logo tile, the sync status dot, and later streaks and milestones. It never marks an action.
- **Surface `#EBE7DB`** sets apart the one most important card: "Continue reading". Other cards use a lighter paper tone, so that card stands out without a new colour.

## Token mapping

| Token | Light | Dark | Note |
|-------|-------|------|------|
| `--bg` | `#F7F4EC` | `#191C16` | Page |
| `--surface` | `#FDFBF6` | `#22261F` | Ordinary cards (lighter paper) |
| `--surface-2` | `#EBE7DB` | `#2B3027` | Continue card, segmented controls |
| `--line` | `#E2DDCF` | `#353B30` | Borders and dividers |
| `--fg` | `#30352B` | `#ECE8DD` | Text |
| `--muted` | `#686B5E` | `#A3A595` | Secondary text |
| `--accent` | `#596B48` | `#A3B88A` | Primary actions (olive) |
| `--accent-fg` | `#FFFFFF` | `#1A2112` | Text on primary buttons |
| `--accent-soft` | `#E4E8DA` | `#2E3627` | Selected backgrounds |
| `--brand` (new) | `#B38A52` | `#C9A36B` | Ochre fills: highlights, logo tile, sync dot |
| `--brand-text` (new) | `#8A6532` | `#C9A36B` | Ochre used as text |
| `--hl-yellow` | `rgba(179,138,82,.30)` | `rgba(201,163,107,.32)` | Default highlight becomes ochre |

The other highlight colours, the category hues and the reading paper themes (light, sepia, night) stay as they are. The reader's own paper colours are a separate setting the reader controls.

## Contrast (WCAG 2.2)

| Pair | Ratio | Result |
|------|-------|--------|
| Text on Background | 11.44 | AAA |
| Text on Surface | 10.17 | AAA |
| Muted on Background | 4.96 | AA |
| White on olive button | 5.80 | AA |
| Olive on Background | 5.28 | AA |
| Ochre `#B38A52` on Background | 2.86 | **Fails for text.** Use it only for fills, highlights and icons |
| Darker ochre `#8A6532` on Background | 4.79 | AA, for ochre text |
| Dark: text on background | 14.07 | AAA |
| Dark: muted on background | 6.87 | AA |
| Dark: button text on olive | 7.70 | AAA |
| Dark: olive on background | 8.02 | AAA |
| Dark: ochre on background | 7.33 | AAA |

## Where the promise appears

"A personal space to read, retain knowledge, and grow" goes in the onboarding first screen, the empty-library state, the store listing and the social preview. It doesn't go on the daily Library screen, where it would become noise.

## Implementation (after approval)

1. Update `app/src/app/ui/tokens.css` for light and both dark blocks, and add `--brand` and `--brand-text`.
2. Switch the reader selection toolbar to the dark style.
3. Update the brand/product screenshots, run unit tests, a production build and the Playwright visual scenarios, then open a PR to `develop`.
