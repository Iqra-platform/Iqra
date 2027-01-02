# Changelog

## Unreleased

- Polished **Library Unified Reading Desk**, **Sync status placement**, **7-column grid**, **default book covers**, and **Welcome PDF**:
  - **Unified Reading Desk (`resume-hero.component.ts`):** Lifted **Continue reading / last read** to the top header row aligned with **Recently read**, compacted desk height and capped Recently Read mini-covers (`76px`/`72px`) so the Continue Reading hero cover (`104px`) always stays visually dominant, and isolated mixed-direction titles/authors inside `<bdi>` so English names align cleanly with the RTL start edge.
  - **Sync status moved to Library only:** Removed `<iqra-sync-status>` from the global wide-web header and rendered it quietly beside the Library greeting on wide web (keeping its mobile placement inside the greeting card).
  - **Wide-web Library grid:** Expanded full desktop breakpoint (`≥ 1320px`) to **7 books per row** (stepping down smoothly across 4 / 5 / 6 columns).
  - **Default book covers:** Replaced the dark cloth-bound fallback cover with a clean **contemporary literary duo-tone** cover (warm ivory paper top, crisp dark ink title, 6 fresh mineral/jewel lower bands with subtle geometric arc).
  - **Welcome PDF (AR & EN):** Removed the bottom green tip box on Page 1, corrected the reader toolbar instruction (*tap anywhere on the page or move the mouse toward the bottom edge*), and added clear book navigation guidance (swipe/arrow keys, continuous scroll, Contents/Search, and page jump/history) while staying strictly 3 pages with zero clipping.

- Refined **Track 3.1** (auto-seeded **3-page illustrated Welcome PDF** in Arabic & English, replacing the manual Add-book EPUB option) and **Track 3.3** (simplified Book Actions to a single **Export notes** `.md` button, removing **Copy notes**). Added `/welcome/**` to `ngsw-config.json` for offline PWA caching and updated the roadmap order so **Track 4 Wave B (Reading Circles)** runs before **Track 3.5 (Production Readiness)**.

- Shipped **Track 3 activation pack (3.1–3.4)** and **Library / Cover / Account Menu polish**:
  - **Local-First Guest Mode + 3-page Interactive Welcome Sample Book (3.1):** Readers can now start reading locally without signing in (`Start reading locally` on `/welcome`, staying available offline), try an offline standards-compliant 3-page bilingual EPUB 3 welcome guide from the empty Library or `+ Add book` sheet, and connect Google Drive anytime from the Sync status line, Profile, Account menu, or Settings → Account.
  - **Bulk Book Import polish (3.2):** Enabled `MULTISELECT_ENABLED` in the web Google Drive Picker for multi-file downloads and added a shared non-blocking batch import progress bar with `Cancel` (preserving already-imported books) across Drive and local multi-file imports.
  - **Per-book 1-tap Markdown export/copy (3.3):** Added `Copy notes (MD)` and `Save .md` directly to the Book Actions menu, reusing `bookMarkdown()` and `safeFileName()`.
  - **Desktop PWA `manifest.webmanifest` polish (3.4):** Added `id`, `description`, `display_override`, `categories`, `launch_handler`, Warm Linen default colors, and app shortcuts (`Library`, `Notes`, `Review`, `Stats`).
  - **UI Craft:** Enlarged the Continue Reading hero cover (`118px`) relative to Recently Read mini-covers, removed the redundant `Settings` row from the desktop Account menu, and redesigned Iqra's offline cloth-bound default book cover with a crisp spine band, subtle gilt frame, 6 archival tones, format fallback badge, and balanced word wrapping without mid-word breaks.

- Unified **Reading activity** and **Breakdown** inside one `period-card` on `/profile/stats` under the shared **Pages / Time** toggle (with side-by-side layout on wide web) and completed end-to-end **`consent_required` / `reauth_required` sync recovery** (Track 2 Stage 13): `DevGatewaySession.disconnect()` now revokes the Gateway `__Host-iqra_rt` cookie and awaits sign-out before refresh/sign-in so stale `google_grant` sessions no longer loop on `403 {"error":"consent_required"}`; `isConsentRequired()` catches `401 reauth_required` immediately; `SyncEngine` transitions to `paused` when the session clears mid-pass instead of staying stuck on `saving`; `SyncStatusComponent` surfaces clear Drive permission guidance on `409`; and Android `IqraGoogleAuthorizationPlugin` supports `forceRefreshToken` to issue a fresh offline grant on reconnect.

- Fixed **Dev Gateway sync recovery**, **adaptive Recently Read**, **theme-adaptive sidebar mark**, **Account menu**, and **wide-web Stats layout** (Track 2 Stage 12): clearing the stale Gateway session on `403 {"error":"consent_required"}` or `reauth_required` so clicking Reconnect opens fresh Google OAuth consent on both Web and Android; adapting **Recently read** cleanly for 1, 2, 3, or 4 open books with zero empty tail; centering the **Filter** icon inside its pill; replacing the static sidebar PNG logo with a theme-adaptive inline SVG open-book emblem; removing the redundant name/sync header block from the desktop **Account menu**; and placing **Reading breakdown** beside **Reading activity** on wide web with a fluid dashed-grid **Bar chart** and centered **Donut** with proportional mini-bars (preserving all Stats filters, period navigation, and `pages`/`time` controls).

- Refined **Track 2 Stage 11** visual fidelity across Library, Notifications, Notes, Review, and Settings: unified compact book-cover borders and softened spine creases across Recently Read and Notes; aligned 1-line and 2-line Library book-card metadata baselines; tuned wide-web Library grid to 4/5/6 responsive columns and capped Recently Read at 4 mini-covers beside the hero book; matched the **Unified Reading Desk** layout closely to the approved mock (timestamp in eyebrow row, inline progress bar + `%`, clean Resume pill); added time-of-day and return-after-3-days contextual greetings (`صباح الخير` / `مرحبًا` / `مساء الخير` / `مرحبًا بعودتك`); replaced the stats refresh icon with opposing switch arrows and simplified the notification bell outline; restyled the **Notifications** inbox (removed the `Open secure sign-in` link and avoided blaming offline status when online); hid swipe tips on wide web in **Notes** and replaced them with desktop tips in **Review** (with modern tip cards and pill buttons); upgraded **Appearance** palette previews to live Light/Dark mini-UI previews with real color swatches; and redesigned the **Daily review limit** card with preset chips, stepper, live badge, and pill Save button.

- Refined Library wide-web polish and Book Details sizing: removed the faint inherited shadow box behind the greeting header, aligned the utility header with the main page column, centered the Library search icon, converted wide-web **Filter** and **Sort** from centered modals into anchored viewport-clamped dropdown popovers (keeping bottom sheets on mobile), added crisp spacing above Category chips, removed the hover/selected `•••` pop-out button on Category chips (right-click, `F2`, and `Alt+Arrow` remain available), restyled the inline Category `+` input as a calm pill with an accent halo, and made **Edit book info** / **Review** dialogs compact without double nested boxes.

- Polished visual fidelity and fixed edge clipping across all screens: removed edge-fading masks on `.masked-rail` (Reader Toolbar, Category Bar, Recently Read, Notes, Review, and Book Details), fixed top clipping of the Reading Session Summary medallion, framed the desktop Notification Bell and Account Menu pills with matching chevron caret, moved Sync Status into the desktop header alongside Bell/Account, replaced distracting auto-rotating Library stats with a manual click-to-cycle stat pill with cycle icon, tightened the Unified Reading Desk height with readable open-book count text, upgraded **Add book**, **Search**, **Status tabs**, **Filter/Sort**, and active **Category** chips to crisp consistent borders, moved PDF book-card page counts to a clean hover/focus overlay pill on the cover while keeping category + `%` crisp underneath, and unified card/segmented-control borders and shadows across Notes, Stats, Goal Editor, and Settings.

- Upgraded Iqra's app-wide **Calm Literary Themes** (**Warm Linen / مخطوطة وورق** default ivory/olive/ochre, **Andalusian Emerald / حِبر وزُمُرُّد** matte deep petrol-teal rail with pearl paper and brass, and **Reading Lamp / مصباح القراءة** daylight alabaster with Prussian blue and terracotta — zero background mesh or AI-slop hues across Light, Dark, and System modes), introduced the wide-web **Floating Sidebar** with a slim borderless header and a toggleable **Today’s quote** card (`hideSidebarQuote` device preference), streamlined the wide-web greeting baseline, and redesigned Continue Reading + Recently Read into a compact **Unified Reading Desk** with horizontal tactile mini-covers while preserving all Library controls, book-card metadata, and account-menu interactions.

- Redesigned **Reading Settings** (typographic `أ ب` / `Aa` paper swatches with corner check marks, vertical icon cards for page turning, primary **Track progress by**, and a unified **Advanced settings** drawer ordered as **One-tap paragraph select**, **Page direction**, and side-by-side **Margin crop** with live mini-page preview) and **Reading Session Summary** (centered open-book medallion header, hairline-bounded `tabular-nums` metrics with centered encouragement quote, full-width **Done** action, and one unified opt-out card with its restore hint nested inside).

- Added **Show due cards counter** under **Settings → Review preferences** (on by default) so readers can show or hide the due count badge on the Review tab.

- Refined Iqra's **Visual Soul** literary design system to three finalized high-contrast, glare-free palettes (**Warm Linen / مخطوطة وورق** default, **Andalusian Emerald / حِبر وزُمُرُّد**, and **Reading Lamp / مصباح القراءة**) across Light, Dark, and System modes, with darker anchored navigation chrome (Header, Sidebar, and mobile Tabbar) across every palette and mode, preserving existing layouts without a wooden bookshelf; tactile spine-creased book covers with automatic editorial fallback covers; cleaner Continue Reading and Book Details actions; translucent glass Reader Toolbar and visual paper swatches; upgraded Notes cards (without Bookmarks in filter chips, with mobile quick actions, desktop hover actions, and a unified **Share** sheet for copying text or exporting offline branded Quote Card PNGs); Review 2-day **Snooze** swipe and hover actions with Undo; calm Reading Circles coming-soon preview; Profile unified header with earned + upcoming badges; and bespoke Iqra vector icons and editorial empty-state illustrations.

- Added per-book **Margin crop** for PDFs in Reading Settings (**Off**, **Auto**, or **Manual** with separate odd/even page sliders and Reset). Auto mode detects blank margins locally on the device (handling yellowed scans and ignoring thin scanner borders), and cropping preserves exact highlight, note, link, and selection coordinates.

- Added **Delete linked review card** under **Settings → Review preferences** (on by default): deleting a highlight, note, or area highlight now atomically soft-deletes its linked Review card(s), and Undo/Redo restores or removes both together without affecting standalone vocabulary cards or highlight merges.

- Fixed an issue where starting a mouse drag between words or lines on a dense PDF page could suddenly select text all the way to the bottom of the page.

- Off-center pinch and `Ctrl+wheel` zoom previews now stay within post-commit horizontal and vertical bounds (centered when zoomed out), avoiding a snap or micro-shake when zooming ends (with `scrollbar-gutter: stable`, untransformed focal commits, and cached aspect ratios on remount). PDF highlights and live text selections now both render in a single uniform tone without double-shaded stripes across overlapping Arabic words, English lines, or bidi runs, and upright Arabic text-layer spans are calibrated against PDF widths. Mobile touch selection handles stay anchored across line breaks and trailing taps no longer dismiss freshly adjusted selections. An optional **One-tap paragraph select** setting (off by default) reveals a highlighter pen beside paragraphs on hover (desktop) or on the last-touched paragraph (mobile) to select them in one tap in PDF Page Mode, Reading Mode, and EPUB.

- Pinch, trackpad, and `Ctrl+wheel` zooming in PDFs now preview smoothly around your fingers or cursor and commit a crisp redraw after the gesture settles, without clearing or rebuilding the text layer mid-zoom. New PDFs without a saved position also strictly default to Page view unless Reading mode is explicitly selected in Reading preferences.

- Dev Gateway reading positions and annotations now use the same shard sync path for every book after the single-PDF pilot migration.

- Reading positions sync in lightweight PDF and EPUB files; older position records and backups are migrated safely.

- Dev Gateway subscribers can synchronize concurrent reading sessions via presence-activated live sync. An open PDF or EPUB offers Jump or Dismiss for a newer remote reading position.

- Dev Gateway readers can see signed-in devices in Settings and reconnect after a revoked sync session, with their local books and notes preserved.

- Android builds can fetch remote config from the public app origin when CORS is deployed, with offline fallback. Gateway config-version hints trigger rate-limited refreshes.

- Reading progress waits for the regular 15-minute checkpoint or reader exit; Gateway sync checks on return after 15 seconds and avoids redundant downloads by using revision-based writes and batching.

- Notifications open on Unread by default; Contact us opens within Settings and uses standard Arabic copy.

- Admin business screens follow the approved bilingual layout with KPI charts, detailed quota tables, linked customer records and numbered pagination. Reports use saved measured data and verified billing effects.

- Dev notifications and Contact us are available after normal sign-in, with automatic Android session connection and in-context recovery.

- Android Dev can connect its protected Gateway session from Settings to use notifications and Contact us.

- Admin includes bilingual business navigation, reporting period controls and numbered plan paging. Reports without data show an availability message.

- The notification bell opens an inbox without leaving the current screen. Notifications show their relative age. The daily card limit is under Review preferences.

- Open the Library as soon as Google sign-in completes, even when Drive setup or the initial sync is slow.
- Zoom out to 35% of fit width in PDF page mode.
- On desktop, open Settings, change the theme, or choose a language from the avatar menu. The sidebar keeps Settings with the other navigation links. Profile uses a more compact identity row, and the reading summary actions share a row when there is room.

- The protected Dev pilot can use the shared Gateway session for the Notifications inbox and Contact us. The bell and Settings → Help → Contact us appear after the protected Dev session is verified.

- Open a book’s ⋯ menu to edit its information, add or edit a review, see its reading stats, mark it as a favorite, or remove it. Favorites only is at the bottom of the Library filters. In Edit book info, the Genre options scroll sideways in two rows.

- Review starts with up to 30 different cards per day. Settings → Preferences → Review lets you choose 1 to 100. Cards outside today's batch keep their due dates.

## 2.0.0 (2026-12-11)

- Notes and Where to find books use matching dropdown controls. In Settings, English and Arabic language labels line up beside their icons.

- In Stats, the breakdown switch moves from By book to By category to By genre with each press. Tap Other to see its books as their own slices, and Group small ones to fold them again. The slices use clearer, more distinct colors in light and dark themes. On the desktop web layout, Recently read scrolls through up to ten recent books. Profile shows your earned badges, with a link to All badges.
- On the desktop web layout, Continue reading is taller with a larger cover, and Recently read beside it is exactly the same height. Profile shows your badges as one grid of tiles, newest first, with the latest ones tagged.

- See your reading broken down by book, category or genre in Stats, and open "Other" to see what it holds. Mixed Arabic and English titles now line up in the legend. On the desktop web layout, Settings sits at the bottom of the sidebar and leaves the avatar menu. The Library's Continue reading is more compact, its list is now "Recently read", and book covers fill their cards, with each book's ⋯ button appearing when you point at it. In Notes, pick several books at once, with a count and Clear. Each note shows two lines with Show more when it's longer, and Delete, Copy and the other actions appear on the note itself. Review's Overdue, Due now and Later headings now stand apart as sections.

- Swipe a message at the bottom of the screen, such as one with Undo, left or right to close it.

- The desktop web layout (1024 px and wider) is redesigned. The sidebar keeps your reading places: Library, Notes, Review, Community and Stats. Your avatar in the header opens Profile, Reading stats, Badges, Settings, Privacy and Sign out. The Library leads with the book you're reading: Resume, its chapter and page, how far along you are, and where you last read it, beside the other books you're reading. Its tabs keep each count inside the highlight. Notes has one toolbar with a Sort choice, a column to filter by book and tag, and actions that appear when you point at a card. Review opens with today's cards, an estimate of the time they take, a 7-day forecast and a Practice button, then a compact list with Later folded away. Stats reads top to bottom, Overview first. Each goal shows a ring, the goal as a sentence, whether you're on track and your last seven periods. A calmer goal editor suggests a target from your recent reading. Phones and the Android app are unchanged.

- Sync uploads less often and on the right moments. Each kind of data has its own timing: notes and highlights wait up to 10 minutes while you work, the reading position is sent when you leave the reader, and settings go within seconds. Leaving the app, leaving Review, closing the reader, signing out and Sync now still send everything at once. Sync now has a short cooldown and hourly and daily limits; your changes are always saved on the device first. Timings and emergency switches come from a remote configuration file, so they can change without an app update.

- Turn the page while zoomed in. Pan to the page's side edge, then keep pulling. In swipe mode the next page comes in attached beside it at the same zoom and opens at its top. Going back opens the previous page at its bottom. In realistic mode the page zooms out slowly and gently, then the same drag curls the sheet. The reading settings icon in the reader toolbar is a little smaller.

- Reminders now have two switches, Reading and Review, with no invitation text. Review reminders can go to Google Calendar too, as well as phone notifications on Android. The time shows with its arrow right beside it. The last book in Continue reading shows its percentage and the page it is open at. Review types are ordered All, Notes, Highlights, Words, Sentences. Search fields show their hint on the right in Arabic.

- Filter your Library by subject from the Filter button: it lists only the subjects your books have, in two rows that scroll together, and shows how many filters are on. Categories stay on their own bar. Filter and Sort sit together at the start of the line, and Sort keeps Recently added, Progress, Rating and Title. Up next and its book setting are gone. Continue reading shows the last book read a little larger, with a Resume label, and the others a little smaller.

- Browse Notes by book in page order, the book with the newest note first. Cards put the passage first and the details on one small line. Swipe a card to add it to Review or delete it, or use its ⋯ menu. A ? next to the title explains the gestures, and notes already in Review carry a small mark.

- Review your cards in one list by due date, under Overdue, Due now and Later. Swipe a card to delete it, with Undo. Each card's ⋯ menu edits, opens the book, shows the original note in Notes or deletes it. Add a question to a highlight or note to be asked it first. Words and sentences are now asked both ways, in turn. A ? next to the title explains how practice works.

- Grouping Notes by book now shows each book's cover above one list of its cards. Menu icons sit centred, the ? sits right next to the title, and its tips cover only what needs explaining, such as when each grade brings a card back. On Android, From device now shows only files on the phone.

- See area highlights faster in Review, and now in Notes too: each cropped area is made once and kept. Notes show each highlight in its color and name a bookmark by its chapter. Filters reads in Arabic. Type chips in Notes and Review all stay in place, showing 0 when empty.

- Find every Settings section in the same layout: grouped cards with an icon on each row, switches and arrows in one place, and Sign out set apart. Reading preferences drops its repeated intro line, and About now holds the introduction tour.
- Understand why a book couldn’t be added. The message now names the file, explains the reason in plain words and what to try, wraps instead of being cut off, and stays until you close it.

- Choose reading preferences from clear rows that open described choices, with a live page-color preview. A separate section applies them to books already in your library.

- Turn on reading reminders with one button. Pick days as circles and the time in one card; on Android, choose phone notifications, Google Calendar or both. Switches look the same across Settings.

- See math formulas in EPUB textbooks. Iqra now shows equations written in MathML instead of leaving them out.

- Read Quranic verses in EPUBs in a Uthmani Quran font. Verses quoted between ﴿ ﴾ and text with Quranic marks show their pause and recitation signs clearly.

## 1.11.5 (2026-12-07)

- Find a simpler empty Library, Notes, and Review, with a Google Drive option in Add book and a single filtered list of book sources.
- Find the session summary switch inside Reading preferences. Choose reading reminder days in a sheet and see shorter Android notifications.
- Set separate Review reminders on Android. Choose the days and time, and get a reminder when cards are ready.

- Open more EPUBs: books with read-aloud audio now open as text, and older EPUBs saved in UTF-16 or in Windows-1256, ISO-8859-6 or Windows-1252 encodings now open too. PDFs that use Asian character maps or leave standard Latin fonts unembedded show their text correctly.

- Read clearer, calmer wording across the app in English and Arabic. Reminders now come in Arabic too, sync and calendar errors say what to do next and that your changes are safe, and Arabic counts read naturally.

- Find books from Library’s Add sheet or empty library. Where to find books lists legal Arabic and English sources, filtered by price and book language.

## 1.11.4 (2026-12-06)

- See active reading time and pages or EPUB sections when you leave a book. The timer pauses in the background, and new badges share the summary. Turn the summary off from the sheet or Settings and keep badge celebrations.

- Scroll categories in one row in Book details, with Add category always visible. Rate a book with a slider. Use the gear for Reading settings and drag empty space in mobile Contents to close it. Reading preferences groups page colors and defaults more compactly.

- Fold a page from the grabbed corner or side in PDF and EPUB. Reading settings keeps page direction visible while scrolling and leaves display and zoom controls in the toolbar. Set page color and the initial PDF view in Reading preferences.

- Set default page turning for PDF and EPUB and default progress tracking for PDFs under Reading preferences. Apply the supported choices to existing books after confirmation.

- Choose Realistic turn in Reading settings for interactive page turning in PDF and EPUB. The turn follows the book direction, and EPUB text is laid out in pages when the option is selected.

- Swipe down on open mobile sheets or press Android Back to close the top sheet. The Library uses Add book, badge titles follow the app language, Profile links have arrows, and mobile reading comparisons wrap.

- Find preferences through grouped, searchable Settings on web and Android. Open the Privacy policy and Terms of use from their labels, preview app themes, and choose reading reminder days by their full names.

- Earn badges in nine tracks of six levels each, plus six special badges, from Profile › Badges. Badges count your earlier reading. A new badge is celebrated once when you close the reader and stays marked New on the Badges page until you see it. Tap a badge for how to earn it and your progress. The ! button explains how Iqra thinks about badges.

- Give a book an optional subject, such as History or Science, from Book details. When you close a book you just finished, Iqra offers a one-tap subject choice that you can skip.
- On desktop web, read the Profile overview before Goals and open Stats directly from the overview. Reduce gaps in Library, Notes, Review, Settings and Stats.

- Fit smaller books and a shorter Continue reading shelf on desktop web. Open Stats, Settings and Privacy from the sidebar, browse Notes alongside a selected annotation, and see due Review cards first.

- On wide browser windows, navigate from the sidebar, reach Profile from the header, and browse the Library with a dedicated Continue reading shelf. Book Details and Library filters open in roomier dialogs.

- New tab bar: Library, Notes, Review, Community and Profile. Profile shows today’s reading, your streaks and your next goal, with all stats one tap away; Settings now opens from the gear on Profile, and Downloads lives under Settings › Storage. Community (Circles and Leaderboard) and Badges are coming soon.
- Set a goal for books finished each week, month or year. The goal editor’s categories now scroll sideways, and you can pull the editor down to close it.
- Show how many books you read and finished in each week, month or year in Reading activity, with a pie of where your reading went by category or by book. Tap a day in the week chart to see the books read that day. All time is now a fourth period in Reading activity instead of a separate card, and the month heat map reads like a compact calendar.

## 1.11.3 (2026-11-30)

- Turn pages in PDF Reading Mode even when a scanned cover or blank page has no selectable text. Previous and Next use the same width.
- Highlight live controls with five short reader tips on first open. Replay the guide from Reading settings.

## 1.11.2 (2026-11-30)

- Choose between Modern, Calm and Dark themes, or System. Calm pairs warm paper with olive actions and ochre accents and is the new default. Existing Light selections become Modern, and System uses the last chosen light theme by day.
- Show the selection toolbar (highlight colours, Note, Copy, Translate) as a black bar in every theme, in PDF and EPUB.

## 1.11.1 (2026-11-27)

- Use the PDF reader’s Contents, Notes, Bookmarks, Search, and Reading settings in EPUB. Put Previous page and Next page beside the text, as in PDF Reading mode.
- Place EPUB selection actions beside the selected text on the web. Keep the app’s right-click menu closed during touch selection.
- Show the same tappable note icon above annotated EPUB text.

## 1.11.0 (2026-11-27)

- EPUB uses the same reader toolbar, contents drawer, text selection controls, and note editor as PDF.
- Highlight EPUB text in four colors, edit notes and section summaries, and add passages to Review. Undo and redo annotation changes.
- Navigate by section, use reading history, and keep your place as EPUB text reflows.

## 1.10.0 (2026-11-27)

- Import reading annotations from Amazon Kindle, Google Play Books Takeout, and PDFs with embedded highlights or comments.
- Preview what Iqra can link to each book. Keep unmatched items searchable in Notes, link them later, or skip them.
- Include saved imports in Drive sync and Iqra backups. Reimporting the same export avoids duplicates and preserves edits and deletions.

## 1.9.0 (2026-11-27)

- Import and read DRM-free, reflowable EPUB books. Browse contents, search for text, and adjust text size, line spacing, and color.
- Keep EPUB reading positions, bookmarks, highlights, and notes across devices and backups. EPUB reading time counts toward time goals.

## 1.8.0 (2026-11-27)

- Choose Arabic, English, or System language in Profile. Iqra follows the device language on first launch.
- Open PDFs from Android Files and supported installed desktop web apps. Reopening a PDF keeps its library entry and reading progress.
- Import PDFs from device storage or Google Drive through Android’s system picker. Web deployments can enable a Google Drive picker.
- Document the EPUB implementation plan for offline reading, annotations, and sync.

## 1.7.8

- Keep PDF note icons close to the selected line when there is more room above it.
- Shorten the intro tour and point to the real Add PDF, Notes, Review, and Stats controls.
- Add a visible action to create and assign categories in Book Details.

## 1.7.7

- Give PDF note icons a consistent size while keeping them centered above the selected text.

## 1.7.6

- Anchor PDF note icons directly above the first selected line and shrink them to fit tight line spacing.

## 1.7.5

- Swipe down from the note editor header to dismiss it.
- Make the Android download button easier to find on the browser welcome page.
- Place PDF note icons in the gaps between lines where space allows.

## 1.7.4

- Use simpler wording for the reading streak reminder.
- Add a direct Android download link to the browser welcome page.
- Make note icons smaller and place them above the selected text when possible.
- Preview notes by hovering over their icons on the web.

## 1.7.3

- Fix Android build compatibility for Google account renewal. Includes all reader fixes from 1.7.2.

## 1.7.2

- Follow links embedded in PDFs and show full chapter titles in Contents.
- Ask for confirmation before resetting a finished book for rereading.
- Count streak days only when a reading session records at least one page.
- Align highlights with selected text and use a tappable icon to open notes.
- Avoid overlapping Google sign-in requests and renew Android access for the linked account.
- Turn usage analytics on by default while respecting saved opt-outs, and simplify the welcome footer.

## 1.7.1

- Move the analytics preference into About Iqra and open the product policies in dialogs.
- Keep the app interface at its normal touch scale and improve reader selection dismissal and note underlines.

## 1.7.0

- Measure foreground activity and distinguish browser, installed PWA and Android in opt-in analytics.
- Buffer analytics during short web outages and document GA4 usage, reliability and retention reports.

## 1.6.0

- Simplify About and show Privacy policy and Terms of use inside Iqra.
- Add opt-in Firebase Analytics for app opens, feature use and failures on web and Android.

## 1.5.0

- Add About Iqra with version, release notes, policy links, and in-app support forms.
- Check for updates in the background and show a dismissible update notice outside the reader.
- Add the feedback delivery setup and document the Analytics rollout and Drive quota audit.

## 1.4.1

- Show removable Books and Tags chips beside Filters and add result counts to each type chip.
- Add Delete with Undo to Notes cards, and use the Notes layout for annotation cards in Review.
- Allow editing translations in Review and add spacing above the editor actions.

## 1.4.0

- Share a searchable Books and Tags filter between Notes and Review, and use a searchable tag picker with explicit creation.
- Show saved passages and notes together with inline expansion, and keep selected text read-only when editing.
- Give summaries a distinct icon in Notes and Contents.

## 1.3.2

- Keep reader Notes actions and type filters in two scrollable rows, and let readers long-press chapter titles to read them in full.
- Collapse translation context by default and show downloaded area previews on scroll, with a larger view on tap.
- Move Goals to the first Stats card and label the reading activity section.

## 1.3.1

- Hide horizontal scrollbar thumbs while keeping the lists scrollable on PWA and Android.
- Reload the PWA into updates safely after leaving the reader.
- Automatically finish books at 100% and open books in Page view at their saved page.
- Combine the Stats period summary and chart, and match the cover menu badge to the cloud badge.

## 1.3.0

- Use the shared multi-book picker in Stats, with category shortcuts and a separate row of selected books.
- Keep Review filters in one horizontally scrollable row on mobile and move the Library details button onto the cover.
- Measure download progress in bytes and finish dismissed downloads in the background without opening the reader.
- Organize the Details and Stats tabs into sections and remove tag editing from Book Details.

## 1.2.1

- Show one-line Library titles and a subtle bottom-corner details button, and label books without a category.
- Dismiss reader text selection on an outside tap and keep Notes and Review tab targets stable during navigation.
- Filter and select books by category inside the shared Notes and Review picker.
- Replace the theme dropdown with a keyboard-accessible segmented control.

## 1.2.0

- Keep desktop PDF drag selections on text and improve Arabic extraction for older embedded fonts.
- Open readable text in Review's editor, recover linked quotes from the PDF, and practise selected page areas.
- Dismiss translation with an outside click or Escape and preload Review for faster tab navigation.
- Align Library card metadata, add a visible book details button, and reuse the searchable book picker in Notes.
- Handle Android Back within the app, use the device's text-to-speech engine, and remove the default touch flash on buttons.

## 1.1.2

- Remove misencoded stretch glyphs from selected Arabic PDF text in notes, Review, translation, and copy.

## 1.1.1

- Align Library card titles, reading status, categories, and progress across each row.
- Use a searchable book picker in Review and practise cards matching the active filters.
- Keep translation actions inside the viewport when translating long selections.
- Preserve adjacent Arabic glyph runs when extracting selected text and normalize Arabic presentation forms in Review.

## 1.1.0

- Choose Light, Dark, or System under Profile → Appearance.
- Hide the reader’s full-screen button on phones and in the Android app.
- Show Today’s quote before the rotating stats on the same line in the Library greeting.

- Established a shared app version for the web package and Android build.
- Updated the README and added contributor and release documentation.
