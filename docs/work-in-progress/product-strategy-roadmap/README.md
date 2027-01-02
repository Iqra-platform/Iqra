# Product strategy roadmap — execution progress

**Status:** Active — Track 3.1–3.4 complete; **Track 4 Wave B (Reading Circles)** next before Track 3.5 · **Last updated:** 2027-01-02
**Strategy source:** [`docs/system/product-strategy.md`](../../system/product-strategy.md)
**Figma exploration:** [Iqra — Visual Direction & Themes Exploration](https://www.figma.com/design/OmwgdQIs8cBtCl34PDuTyP)
**Stitch exploration:** [Iqra — Reading Settings & Session Summary](https://stitch.google.com/projects/5593477869123441085)
**Design craft skill:** [`.agents/skills/iqra-design-craft/SKILL.md`](../../../.agents/skills/iqra-design-craft/SKILL.md)
**Dev Web:** https://develop-iqra.ibrahim0diab.workers.dev
**Latest Android Dev APK:** `android-dev-2.0.0-build.76` (to be superseded after Library desk / Sync / Grid / Cover / Welcome PDF polish merges)

## Locked-in decisions log

- **Three finalized color palettes with darker navigation chrome (colors only — no wooden bookshelf):**
  - **Warm Linen / مخطوطة وورق (`linen`, default):** parchment canvas `#F3EEE5`, darker chrome `#E5DDD0`, glare-free off-white cards `#FAF7F1`, forest green `#1E5C46`, warm cedar `#9A5B2C`. Retains `--tool-bg: oklch(0.21 0.014 68)` for existing reader E2E specs.
  - **Andalusian Emerald / حِبر وزُمُرُّد (`emerald`):** soft celadon canvas `#EEF3F0`, darker chrome `#DCE6E0`, cards `#F9FCFA`, emerald ink `#135D52`, antique brass `#A6792A`.
  - **Reading Lamp / مصباح القراءة (`modern`, Olive & Navy):** cool off-white canvas `#EFF3F7`, darker chrome `#DFE6EE`, cards `#FAFBFD`, olive `#3F5F42`, deep navy `#1E3A5F`. Legacy `'atelier'` maps cleanly to `'modern'`.
  - **Darker Header, Sidebar & Tabbar (`--chrome-bg` / `--dock-bg`):** applied consistently across all 3 palettes and both Light & Dark modes for figure-ground anchoring.
  - Wooden bookshelf **explicitly cancelled** (Figma comment `#2062146427`).
  - Existing desktop Header, Hero, Sidebar, 5 mobile tabs, and Stats/Badges/Settings layouts preserved.
- **Stitch-approved Reading Settings & Session Summary (Stage 7):**
  - Reading Settings: `أ ب` / `Aa` swatches, vertical icon page-turn cards, primary **Track progress by**, and unified **Advanced settings** drawer ordered **One-tap paragraph select → Page direction → side-by-side Margin crop**.
  - Reading Session Summary: Option A centered open-book medallion header + Option B hairline-bounded `tabular-nums` metrics & quiet quote + Option C full-width **Done** CTA & single unified opt-out card.
- **Local UI/UX craft skill:** `.agents/skills/iqra-design-craft/SKILL.md` encodes Iqra's design laws, palettes, micro-craft rules, RTL/accessibility checks, and Stitch workflow.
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
- [x] Stage 6: Figma-approved 2 high-contrast, glare-free palettes (`Warm Linen` & `Olive & Navy`, colors only, no bookshelf) and `Settings.showReviewDueBadge` toggle (`PR #240`, `97251ac`).
- [x] Stage 7: 3 finalized palettes (**مخطوطة وورق**, **حِبر وزُمُرُّد**, **مصباح القراءة**) with darker Header/Sidebar/Tabbar chrome, Stitch-approved Reading Settings & Reading Session Summary redesign, and `.agents/skills/iqra-design-craft/SKILL.md` (`PR #241`, `bc2ef7b`).
- [x] Stage 8: Luminous calm literary palettes app-wide (`linen` ivory/olive/ochre, `emerald` matte deep petrol-teal rail, `modern` daylight Prussian blue/terracotta), wide-web **Floating Sidebar** with toggleable **Today’s quote** card, streamlined greeting, and compact **Unified Reading Desk** (`PR #244`, `05a72ae`).
- [x] Stage 9: Mock-fidelity polish, fixed `.masked-rail` & medallion clipping, crisp bordered controls & header pills, header Sync Status, manual click-to-cycle stat pill, hover-only PDF cover page count badge, and cross-screen card/segment border & shadow consistency (`PR #245`, `0b829ae`).
- [x] Stage 10: Removed greeting shadow box, aligned desktop header with page column, centered search icon, anchored wide-web Filter & Sort dropdown popovers, crisp category row spacing, right-click-only category management (removed hover `•••` pop-out), pill inline category `+` input, and compact Book Details / Review dialogs (`PR #247`, `a7c99ae`).
- [x] Stage 11: Compact book-cover borders across Library/Recently Read/Notes, uniform 2-line title alignment, 4/5/6-col wide-web Library grid, mock-matched Unified Reading Desk (4 recent covers), contextual time/absence greetings, switch-arrows stats icon, clean outline bell, restyled Notifications inbox without `Open secure sign-in` or misleading offline copy, desktop-aware Notes/Review help sheets, real Light/Dark theme color previews & swatches, and modern daily review limit stepper/presets (`PR #248`, `846cc32`).
- [x] Stage 12: `403 consent_required` / `reauth_required` Gateway session reset for Web & Android reconnect recovery, adaptive Recently Read layouts for 1–4 books, centered Filter pill icon, theme-adaptive inline SVG sidebar brand mark, cleaned Account menu (removed redundant name/sync header), and wide-web Stats side-by-side Breakdown beside Activity with fluid Bar chart and Donut mini-bars (`PR #249`, `c3abf39`).
- [x] Stage 13: Unified **Reading activity** + **Breakdown** inside `[data-testid="period-card"]` beneath one shared **Pages / Time** toggle (side-by-side on wide web), plus complete `consent_required` / `reauth_required` sync recovery (`DevGatewaySession.disconnect()` clearing `__Host-iqra_rt`, `401 reauth_required` matching, `SyncEngine` mid-pass `paused` transition, `DevGatewayConsentError` toast, and Android `forceRefreshToken`) (`PR #251`).
- [x] Stage 14 (with Track 3.1–3.4): Enlarged Continue Reading hero cover (`118px`), removed redundant `Settings` row from desktop Account menu, redesigned offline cloth-bound default book cover (spine band, gilt frame, balanced word wrap), plus standalone interactive HTML mock studios for Stats and 7 artisan Quote Share Cards (branch `feat/track3-activation-pack-and-ui-craft`).
- [x] Stage 15 (owner review polish): Compact **Unified Reading Desk** (aligned top header, dominant `104px` hero vs `76px`/`72px` Recently Read covers, `<bdi>` RTL alignment for English authors), moved `<iqra-sync-status>` out of global header to beside the Library greeting, **7-column** wide-web Library grid (`≥ 1320px`), **contemporary duo-tone** default book cover (+ 4-direction `iqra-default-covers-mock.html` studio), fixed inline-base64 `iqra-quote-card-studio.html`, and updated 3-page AR/EN **Welcome PDFs** (removed Page 1 green tip, fixed toolbar copy, added navigation guidance).

### Track 3 — v1.0 Launch & Activation Pack

- [x] 3.1 Local-First Guest Mode + auto-seeded 3-page illustrated Welcome PDF (Arabic & English with selectable text, bundled under `app/public/welcome/` and cached offline).
- [x] 3.2 Bulk Book Import polish (web Google Drive Picker `MULTISELECT_ENABLED` + non-blocking batch progress bar with cancel).
- [x] 3.3 Per-book 1-tap **Export notes** button (downloads `.md` via `app/src/app/data/export-markdown.ts`).
- [x] 3.4 Desktop PWA `manifest.webmanifest` polish (`file_handlers`, `launch_handler`, `display_override`, shortcuts).

### Track 4 — Wave B (Next up — prioritized BEFORE Track 3.5)

- [ ] **Wave B: Reading Circles MVP (full scope)** — hybrid `CIRCLE_ROOM` Durable Object + Neon PostgreSQL, Private & Official Public Circles, BYOB + curated open catalog, edition matching & annotation panel, chapter discussions, spoiler protection, admin pinning/moderation, and toggleable Community layer inside the reader. *(Start only after owner approves the Stats & Photorealistic Quote Card mocks.)*

### Track 3.5 — Production Readiness (after Track 4 Wave B)

- [ ] 3.5 Production readiness (Drive Gateway cutover, `app.`/`api.` domains, Google Play Billing — owner approval gated).

### Track 4 — Other Post-Launch Growth & Moat Waves

- [x] Branded Social Sharing Cards (shipped early in Track 2 Stage 4, `quote-share.sheet.ts`; photorealistic paper/photo themes pending owner pick).
- [ ] Wave A: On-demand Area OCR (50 scanned Arabic PDFs validation gate first) + Android Home Screen Widgets (`Resume Book`, `Daily Rhythm`).
- [ ] Wave C: Capacitor iOS/iPadOS, Offline Arabic-Arabic Lexicon (`المعجم`), Full-book OCR sidecar, Synced TOC editor.

## Resume instructions for future threads

1. Read this file and [`docs/system/product-strategy.md`](../../system/product-strategy.md) first to confirm locked-in decisions and current status.
2. Run `git fetch origin develop` and confirm the latest merged commit on `origin/develop` before starting a new branch.
3. Pick the next unchecked item (starting with **Track 3.1**), agree on scope/acceptance criteria with the owner, and work in a fresh branch from `origin/develop`.
4. Update this file's checklist, status line, and links in the same PR as each completed milestone.
