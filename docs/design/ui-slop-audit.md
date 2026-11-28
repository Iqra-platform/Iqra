# UI slop audit (round 1)

Tracks [#9](https://github.com/Iqra-platform/Iqra/issues/9). Audited 2026-11-28 against the frontend-design, frontend-design-deslop, Impeccable and pixelslop checklists, using the current screenshots in `brand/product/resources/` and `app/src/app/ui/tokens.css`.

## What reads as AI-generated

| # | Tell | Where | Source |
|---|------|-------|--------|
| 1 | **SaaS card kit.** Every section is the same large rounded white card (18–22px radius) on a grey-green page, with no hierarchy between them. | Library, Profile, Stats | `--radius-card`, `--radius-sheet` |
| 2 | **Nested cards.** Stat tiles and segmented controls sit inside cards that sit inside the page. | Stats overview, Reading activity | |
| 3 | **Tracked all-caps eyebrow on every section** (SYNC AND ACCOUNT, APPEARANCE, GOALS, OVERVIEW, READING ACTIVITY). | Profile, Stats | |
| 4 | **Middle-dot meta strings everywhere** ("Sync paused · Tap to reconnect", "Today · time", "p. 6/12 · 50%", "All books · Monthly"). | All screens | copy |
| 5 | **Hero-metric tiles.** Four equal tiles with a big number and a small label, plus a second row of the same. | Stats | |
| 6 | **Hairline border and wide diffuse shadow stacked** on cards, the floating reader toolbar and the selection popover. | All screens | `--shadow: 0 18px 50px …` |
| 7 | **Placeholder covers.** The same concentric-circle motif with a tiny all-caps imprint on every generated cover. | Library | generated covers |
| 8 | **Numbered eyebrow and rule** ("CHAPTER 01" above the chapter title) on a cream page. | Reader demo content | |
| 9 | **Stacked, duplicated filter controls.** A full-width segmented control, then a pill chip row, then Filter/Sort: three layers for one job. | Library | |
| 10 | **Dashboard greeting card.** "Welcome, Test", a "Today's quote" pill and a green status dot. | Library | |
| 11 | **Safe calm-teal palette.** A muted teal accent on grey-green, while the brand mark's yellow never appears in the UI. The stats heatmap spreads eight unrelated hues. | Global, Stats | `--accent`, `--cat-*` |
| 12 | **Trend-default typeface.** Instrument Sans is a current convergence pick. Starter-kit line icons at 1.8 stroke. | Global | `--ui`, `.ic` |
| 13 | **Pills for everything.** Chips, segmented controls, the toolbar and buttons all share the same rounded-pill language. | All screens | |

## What to keep

- Literata for book text, and the reader's single text column with a generous measure.
- Aref Ruqaa and IBM Plex Sans Arabic for Arabic, plus the RTL support.
- The paper themes (light, sepia, night) as reading surfaces.
- The current flows and information architecture: the redesign changes the look, not the UX.
- The Iqra mark and its yellow. It is the most distinctive asset and is currently unused in the UI.

## Next

Settle the brand brief (audience, adjectives, signature move), then present 2–3 directions as mockup images for approval before any code changes.
