# Product strategy roadmap — execution progress

**Status:** Active — Track 2 Stage 6 closing; Track 3 next · **Last updated:** 2027-01-01
**Strategy source:** [`docs/system/product-strategy.md`](../../system/product-strategy.md)
**Figma exploration:** [Iqra — Visual Direction & Themes Exploration](https://www.figma.com/design/OmwgdQIs8cBtCl34PDuTyP)
**Dev Web:** https://develop-iqra.ibrahim0diab.workers.dev
**Latest Android Dev APK:** `android-dev-2.0.0-build.66` (to be superseded after Track 2 Stage 6 merges)

## Locked-in decisions log

- **Two approved color palettes only (colors only — no layout changes):**
  - **Warm Linen (`linen`, default):** soft warm parchment background `#F2EDE3`, glare-free off-white cards `#FAF7F1`, ink `#1C1915`, forest green accent `#1E5C46`, warm cedar `#9A5B2C`. Retains `--tool-bg: oklch(0.21 0.014 68)` for existing reader E2E specs.
  - **Olive & Navy (`modern`):** cool off-white background `#EEF2F6`, glare-free off-white cards `#FAFBFD`, deep navy ink `#13263E` / `#1E3A5F`, olive accent `#3F5F42`.
  - Legacy synced/backup values (`emerald` → `modern`, `atelier` → `linen`) map gracefully on load; union values stay accepted in `models.ts` and `backup.ts`.
  - Wooden bookshelf **explicitly cancelled** (Figma comment `#2062146427`).
  - Both Figma comments (`#2062146427` and `#2062146468`) explicitly approve **colors only**, preserving the existing desktop Header, Hero, Sidebar, 5 mobile tabs, and Stats/Badges/Settings layouts.
- **Review due cards counter:** Controlled by `Settings.showReviewDueBadge` (default `true`) under **Settings → Review preferences**.
- **Community:** Stays a calm Reading Circles *Coming soon* preview (no Leaderboard, no BYOB jargon) until post-launch Wave B.

## Phased execution checklist

### Track 1 — Core Reader Craft

- [x] Smooth GPU-composited PDF zooming (pinch, `Ctrl+wheel`, focal-point anchoring, no mid-gesture layout reflows).
- [x] Uniform highlight and selection rendering (RTL & LTR), Arabic text-layer width calibration, anchored mobile touch handles, and optional one-tap paragraph select (PDF Page Mode, Reading Mode, EPUB).
- [x] `deleteReviewWithNote` setting enabled (`true`) by default with atomic soft-delete and Undo/Redo.
- [x] Smart offline PDF Margin Cropping (`Off` / `Auto` / `Manual` odd & even sliders with Reset).
- [x] Default new PDFs without a saved position to **Page view (`'page'`)**.
- [x] Android Dev Gateway `HTTP 304` sync fix and session decoupling (`PR #231`, `186871c`).

### Track 2 — Visual Soul & Craft

- [x] Stage 1: Visual Soul foundation tokens, appearance picker, and calm Community preview (`PR #233`, `7f883f1`).
- [x] Stage 2: Library tactile covers, streamlined Book Details, and unified Profile showcase (`PR #235`, `e0458bd`).
- [x] Stage 3: Translucent masked Reader Toolbar and visual Reading Settings with grouped Advanced card (`PR #237`, `e4ecacb`).
- [x] Stage 4: Crafted Notes cards (no Bookmarks filter chip), unified **Share** sheet (`Copy text` + offline branded Quote Card PNG), and Review 2-day Snooze (`PR #238`, `2574c64`).
- [x] Stage 5: Bespoke Iqra duotone literary icons and palette-aware editorial spot art (`PR #239`, `3cbf973`).
- [x] Stage 6: Figma-approved 2 high-contrast, glare-free palettes (`Warm Linen` & `Olive & Navy`, colors only, no bookshelf) and `Settings.showReviewDueBadge` toggle (branch `feat/approved-themes-review-badge-and-progress`).

### Track 3 — v1.0 Launch & Activation Pack (next up)

- [ ] 3.1 Local-First Guest Mode + optional 3-page interactive Welcome sample book.
- [ ] 3.2 Bulk Book Import polish (web Google Drive Picker `MULTISELECT_ENABLED` + non-blocking batch progress bar with cancel).
- [ ] 3.3 Per-book 1-tap Markdown export/copy (reusing `app/src/app/data/export-markdown.ts`).
- [ ] 3.4 Desktop PWA `manifest.webmanifest` polish (`file_handlers`, shortcuts).
- [ ] 3.5 Production readiness (Drive Gateway cutover, `app.`/`api.` domains, Google Play Billing — owner approval gated).

### Track 4 — Post-Launch Growth & Moat Waves (validation-gated)

- [x] Branded Social Sharing Cards (shipped early in Track 2 Stage 4, `quote-share.sheet.ts`).
- [ ] Wave A: On-demand Area OCR (50 scanned Arabic PDFs validation gate first) + Android Home Screen Widgets (`Resume Book`, `Daily Rhythm`).
- [ ] Wave B: Reading Circles MVP (hybrid `CIRCLE_ROOM` DO + Neon, BYOB + curated open catalog).
- [ ] Wave C: Capacitor iOS/iPadOS, Offline Arabic-Arabic Lexicon (`المعجم`), Full-book OCR sidecar, Synced TOC editor.

## Resume instructions for future threads

1. Read this file and [`docs/system/product-strategy.md`](../../system/product-strategy.md) first to confirm locked-in decisions and current status.
2. Run `git fetch origin develop` and confirm the latest merged commit on `origin/develop` before starting a new branch.
3. Pick the next unchecked item (starting with **Track 3.1**), agree on scope/acceptance criteria with the owner, and work in a fresh branch from `origin/develop`.
4. Update this file's checklist, status line, and links in the same PR as each completed milestone.
