# Smart PDF margin cropping (Track 1D)

- Branch: `feat/smart-pdf-margin-crop` (from `origin/develop`)
- Assignee: Antigravity
- Status: In review (PR to `develop` pending CI)
- Related: [Product strategy and roadmap](../../system/product-strategy.md#track-1--core-reader-craft-pre-design-refresh), [Reading](../../features/reading/README.md)

## Requirements and acceptance criteria

- Per-book optional synced setting `Book.marginCrop?: MarginCrop` (`mode: 'off' | 'auto' | 'manual'`, optional `all`, `even`, `oddEven`), validated in `data/backup.ts` (each edge `0..0.35`, opposite pairs `<= 0.6`).
- **Offline local auto-detection (`margin-crop.ts`, `PdfSession.detectPageCrop`):** samples up to 3 odd and 3 even representative pages (skipping page 1 cover when `numPages >= 4`), renders each locally at `200px` wide offscreen, detects paper background luminance from an inner ring (ignoring thin scanner edge borders and handling yellowed scans), unions edges safely using per-edge minimum, and returns `null` for blank pages, dark covers, and full-bleed pages.
- **Coordinate-preserving viewport clipping (`PageViewComponent`):** wraps `.box` inside `.crop-frame` (`overflow: hidden`, sized to `viewWidth × viewHeight`) while keeping `.box`, canvas, highlight layer, text layer, live selection overlay, PDF links, area tool, and hit-testing at full uncropped dimensions (`fullWidth × fullHeight`) shifted by `(-cropLeftPx, -cropTopPx)`.
- **Scroll and Swipe integration:** `ScrollerComponent` scales per-page height to match the cropped aspect ratio and preserves the reader's page/offset anchor on crop change; `PagerComponent` passes the parity crop to active, slot, and neighbor pages.
- **PDF Reading Settings UI (`ReadingSettingsSheetComponent`):** adds **Margin crop** (`Off` / `Auto` / `Manual`), with **Auto** status hint and **Manual** odd/even split toggle, parity selector, 4 live-preview sliders (`0–30%`), and **Reset margins**. Pre-seeds Manual sliders from detected `autoCrop` when available. Grouped with **Track progress by** and **One-tap paragraph select** under a collapsible **Advanced settings** section (auto-expanded when the Reader Guide highlights progress tracking).

## Verification checklist

- [ ] Focused unit tests pass (`margin-crop`, `page-view`, `scroller`, `pager`, `reading-settings.sheet`, `pdf-session`, `reader.page`, `backup`)
- [ ] Production build passes (`npm run build -- --configuration production`)
- [ ] PR CI checks pass (`verify`, `admin`, Playwright browser shards, Cloudflare Workers Builds)
- [ ] Owner Dev verification: test Auto crop on a scanned Arabic PDF and a digital PDF, switch to Manual with odd/even split, confirm live slider preview, highlights/selection alignment, and zoom/scroll smoothness
