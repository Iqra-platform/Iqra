# Product strategy and roadmap

**Status:** Approved (25 December 2026) · **Related:** [Target architecture](target-architecture.md), [Cost model and billing protection](cost-model-and-billing-protection.md), [Community](../features/community/README.md), [Voice and tone](../design/voice-and-tone.md)

## Core identity and positioning

- **Primary identity:** *A calm, active reading and knowledge retention companion for personal libraries* — PDF and EPUB stored in the reader's own Google Drive, strong Arabic and bilingual support, highlights and chapter summaries paired with SM-2 spaced repetition, and quiet, intentional Reading Circles later.
- **Primary beachhead audience:** Intentional Arabic and bilingual readers — knowledge workers, students, self-learners, multi-device PDF/EPUB readers, and scanned Arabic PDF readers.
- **Secondary audiences:** Avid fiction/non-fiction readers drawn to calm typography and stats, researchers who want clean Markdown exports (without turning Iqra into Zotero), and global English readers frustrated by storage paywalls or expensive PKM bundles.
- **Explicit non-targets for v1:** Fixed-layout comics and children's picture books, social-media feed scrollers, and RSS/newsletter hoarders.
- **Product guardrail:** Never optimize for addictive screen time or guilt-driven streaks. The North Star metric is *Weekly Meaningful Reading & Retention Sessions per Active Reader*.

## Approved community direction

See [Community](../features/community/README.md) for the live feature index.

- **Book model:** Hybrid legal direction (**BYOB** + 1-tap download from curated open/public-domain catalogs + legal source links). Never transfer copyrighted book files between readers' Google Drives.
- **Rollout:** Keep the `Community` tab as *Coming soon* (Reading Circles preview + interest capture) before v1.0 launch; remove the `Leaderboard` tab/preview before launch. Start with Private Circles plus two Iqra Official Monthly Circles (Arabic and English) using open catalogs; open user-created Public Circles only gradually later.
- **Edition matching:** 3-tier alignment reusing [`match.ts`](../../app/src/app/data/reading-imports/match.ts): exact `sha256` → normalized `quote + prefix + suffix` text anchoring → chapter/progress drawer fallback.
- **Reader integration:** Quiet-by-default (Community Layer off during first reading), strict automatic spoiler shield (`progress <= myProgress`), chapter-checkpoint discussions, admin pinning, single calm appreciation action, single-level replies, and **Save to My Review** integration.
- **Backend architecture:** Hybrid — `CIRCLE_ROOM` SQLite Durable Object per circle (hot intra-circle state + `circle_rev`), joined circle list in the existing [`READER_LEDGER`](../features/drive-gateway/reader-ledger.md) Durable Object, Neon PostgreSQL (via async signed outbox) for public/official catalog discovery (edge-cached), global `moderation_reports` queue in Admin V3, and `audit_log`; daily compressed JSON snapshots of changed circles to Cloudflare R2 for backup and portability.
- **Rejected social mechanics:** Time-based competitive Leaderboards, open Social Feed, Public Reflections feed, Following graph, synchronous Silent Reading Rooms, and early global live Reading Pulse.

## Monetization and unit-economics guardrails

Honors [cost model and billing protection](cost-model-and-billing-protection.md): `$0` infrastructure spend before the first paying subscriber, and no growth stage at which more readers produces a loss. Blended planning ARPU is **$1.90/month** (**$1.615** net after the 15% store fee: Egypt `$1`, other Arab countries `$2.50`, rest of world `$4`).

- **Always free (no ads):** Unlimited personal PDF/EPUB library in the reader's own Google Drive (within Gateway fair-use budgets), highlights, notes, summaries, SM-2 Review, personal Markdown and backup exports, branded Social Sharing Cards, joining circles plus creating 1 small private circle (up to 12 members), and 10 free trials of on-demand Area OCR.
- **Paid (`Iqra Plus`, server-configurable via [plan catalog](../features/control-plane/plan-catalog.md)):** On-demand Area/Page OCR quota (300–500 extracts/month, `<$0.06` COGS), Circle Host Pro (up to 15 circles, 150 members, co-admins, chapter reading schedules, circle study-guide export), higher Gateway transfer budgets, plus annual web plans and prepaid coupon codes (`/settings/coupon`) for MENA payment resilience.

## Approved 4-track execution roadmap

### Track 1 — Core Reader Craft (pre-design-refresh)

1. **Smooth GPU-composited zooming:** Pinch, `Ctrl+wheel`, trackpad pinch, and double-tap with focal-point anchoring and zero mid-gesture layout reflows or text-layer teardown.
2. **Highlight and selection craft:** Eliminate double-shaded overlapping highlight bands (RTL and LTR) and Arabic RTL margin overshoot; custom mobile touch selection handles powered by `nearestBox`/`pointIn` geometry; optional setting-based **one-tap paragraph selection** marker in **both** PDF Page Mode and Reading Mode / EPUB.
3. **Setting-based linked Review card deletion:** `deleteReviewWithNote` enabled (`true`) by default; soft-delete and atomic Undo for the linked `ReviewItem` when deleting a highlight or note.
4. **Smart PDF Margin Cropping:** Local, offline auto-trim and optional manual odd/even crop margins per book for scanned Arabic PDFs on mobile.
5. **Default PDF view on first open:** Ensure new PDFs without a saved position default strictly to **Page view (`'page'`)**.

### Track 2 — Iqra Visual Soul and Design Language Refresh

- Interactive HTML design exploration sprint (2–3 distinct tactile, joyful, literary directions in Arabic RTL and English LTR, light and dark) before Angular CSS edits — moving away from flat SaaS card aesthetics toward a warm, unmistakable reading space.
- Scope: App shell and Library bookshelf craft, **Deterministic Editorial Default Book Covers** (`book-cover.component.ts` + PDF cover page picker), in-reader **Reading Settings sheet** redesign, Notes and Review commonplace-book feel, subtle joyful micro-interactions (calm, zero mascot or gimmicks), and **Branded Social Sharing Card** templates.

### Track 3 — v1.0 Launch and Activation Pack

- Complete Drive Gateway production cutover, custom domain (`app.` / `api.`), and Google Play Billing readiness.
- **Local-First Guest Mode** (try Iqra locally without forced Google OAuth on `/welcome`) plus an optional 3-page interactive sample book in the Empty Library state.
- **Bulk Book Import polish:** Enable `MULTISELECT_ENABLED` in web Google Drive Picker and add a non-blocking batch progress bar with cancel.
- Per-book 1-tap Markdown export/copy (reusing [`export-markdown.ts`](../../app/src/app/data/export-markdown.ts)), remove `Leaderboard` from [`community.page.ts`](../../app/src/app/community/community.page.ts) (keep Reading Circles as *Coming soon* with interest capture), and Desktop PWA `manifest.webmanifest` polish.

### Track 4 — Post-Launch Growth and Moat Waves (validation-gated)

- **Wave A:** Branded Social Sharing Cards (client-side, `$0`), On-Demand Area OCR (validated on 50 Arabic scanned PDFs first, then paid tier flagship with 10 free trials), and Android Home Screen Widgets (`Resume Book` and `Daily Rhythm`).
- **Wave B:** Reading Circles MVP (Private BYOB circles + 2 Official Monthly Open-Catalog Circles, hybrid `CIRCLE_ROOM` DO + Neon backend, Google Play UGC report/block compliance).
- **Wave C (long-term):** Capacitor iOS/iPadOS app (before any native Windows app), Offline Arabic-Arabic Lexicon (`المعجم`) integrated with Review, full-book sidecar OCR quota, and manual/synced TOC editor for scanned PDFs.

### Explicitly postponed

- **Native Windows desktop app (Electron/Tauri):** Current Desktop Web v4 + PWA with `file_handlers` covers core needs at `$0` maintenance and signing cost.
- **Public Web Profiles:** Deferred until Reading Circles have an active community; use compact in-circle member identity in the meantime.
- **Hosted Read-Later article scraping:** Deferred/avoided due to high maintenance and poor unit economics (e.g. Omnivore and Mozilla Pocket shutdowns) and the "unread guilt queue" risk.
- **Standalone Friends list and global live Reading Pulse:** Deferred until well past 25K–50K MAU to avoid negative social proof and presence overhead.

### Explicitly rejected

- **Time-based competitive Leaderboard:** Conflicts with [voice and tone](../design/voice-and-tone.md) (*no guilt or pressure*), invites gaming, and undermines intrinsic reading motivation.
- **Admin-Drive copyrighted book sharing inside circles:** High Play Store IP/ban risk, Drive egress drain, and `drive.file` scope mismatch.
- **Open Social Feed, Public Reflections feed, and Following graph:** Distracts from deep reading and creates heavy 24/7 moderation overhead.
- **Cloud AI Audiobooks under the `$1.90` subscription:** `$7.50–$40` COGS per book destroys unit economics, alongside derivative-work copyright and Arabic tashkeel risks. (Local on-device OS assistive TTS may be evaluated later for accessibility at `$0`.)
- **Standalone Pomodoro / visible countdown Reading Timers:** Disrupts reading flow; the silent session tracker already covers time goals.
- **Fixed-layout EPUB:** Outside primary target audience with high rendering/annotation maintenance cost.
- **Cartoony mascot or loud gamification gimmicks:** Undermines Iqra's calm, respectful reading identity.

## Decision register

| ID | Decision | Chosen option | Key rationale | Conditions to revisit |
| --- | --- | --- | --- | --- |
| D-01 | Core identity & positioning | Calm active reading and knowledge retention companion for personal libraries | Combines Iqra's existing strengths (PDF/EPUB + Drive + Arabic + SM-2 Review) in an underserved niche | Fundamental product pivot |
| D-02 | Community launch timing | Solo core first → Social Sharing Cards → Reading Circles | Avoids cold-start empty rooms and premature UGC moderation burden before validating core retention | Institutional partner brings 1,000+ active circle readers on day one |
| D-03 | Book distribution in circles | Hybrid legal BYOB + curated open catalog + legal source links | Eliminates piracy/Play Store ban risk, protects Drive egress, respects author rights | Direct licensed publisher partnership |
| D-04 | Edition matching & alignment | 3-tier: `sha256` → normalized text quote → chapter/progress fallback | Reuses [`match.ts`](../../app/src/app/data/reading-imports/match.ts) and gracefully handles PDF/EPUB differences and scans | Never needed to regress |
| D-05 | Reader community layer | Quiet-by-default toggle + automatic spoiler shield + Save to Review | Prevents extraneous cognitive load during first read while turning peers' insights into retention | User research requests inline hints for specific study circles |
| D-06 | Competitive Leaderboard | Retired (replaced by personal Badges and cooperative circle milestones) | Protects intrinsic motivation, prevents gaming, matches *no guilt or pressure* rule | Cooperative group totals only (no individual time ranking) |
| D-07 | Community backend architecture | Hybrid: `CIRCLE_ROOM` SQLite DO + `READER_LEDGER` + Neon index/moderation + R2 snapshots | Keeps Neon Free under 100 CU-hours, isolates hot circles, gives Admin V3 unified moderation | Revenue justifies always-on Postgres consolidation |
| D-08 | Feed, Public Reflections, Silent Rooms | Rejected (feed/reflections); deferred/rejected (silent rooms) | Preserves focus, avoids cold-start emptiness and moderation overhead | >100K MAU with clear demand for scheduled silent sessions |
| D-09 | OCR strategy for scanned PDFs | On-demand Area/Page OCR (paid quota + 10 free trials) | High Arabic accuracy at `<$0.06`/subscriber/month on top of existing Area Tool | Cheap high-accuracy offline Arabic NPU OCR or paid full-book tier |
| D-10 | Cloud AI Audiobooks | Rejected under `$1.90` subscription (local OS TTS optional later) | Unit economics fail (`$7.50–$40`/book vs `$1.615` net ARPU); copyright & tashkeel risks | Separate credit-based pricing on public-domain texts or ~50× TTS cost drop |
| D-11 | Desktop app strategy | Polish Desktop PWA (`Desktop Web v4` + `file_handlers`) | Zero signing/maintenance cost; covers core desktop reading and offline use | Paid desktop users need >50 GB local filesystem watching |
| D-12 | Read Later web clipping | Postponed / reject server-side scraping | Poor market economics (Pocket/Omnivore closures) and unread-guilt fatigue | Client-only browser-to-EPUB helper with zero scraping servers |
