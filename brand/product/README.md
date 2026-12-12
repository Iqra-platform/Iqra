# Iqra feature guide

Iqra is a personal reader for the web, installed web app, and Android. It keeps reading data on your device and syncs it through your Google Drive. The current Library screenshots below use sample books in the web app; the feature walkthrough describes the app’s main features.

## Contents

- [Current Library views](#current-library-views)
- [Getting started and Library](#getting-started-and-library)
- [PDF reader](#pdf-reader)
- [Annotations and Notes](#annotations-and-notes)
- [Translation and Review](#translation-and-review)
- [Progress, goals, and Stats](#progress-goals-and-stats)
- [Account, Drive sync, and offline reading](#account-drive-sync-and-offline-reading)
- [Profile, reminders, and data](#profile-reminders-and-data)

## Screenshot library

Browse the [current desktop and mobile screenshot library](screens/README.md) by screen and feature.

## Current Library views

The desktop and mobile-sized browser views below show Iqra using synthetic test books. The mobile view is a browser viewport, not a native Android screenshot.

![Library in a desktop browser](screens/web/library-full.png)

![Library in a mobile-sized browser](screens/mobile/library-full.png)

After starting a sample book, the Library shows Continue reading and saved progress. The desktop view also shows when it was last read.

![Desktop Library after starting a book](screens/web/library-full.png)

![Mobile-sized Library after starting a book](screens/mobile/library-full.png)

## Getting started and Library

| Feature | What you can do |
| --- | --- |
| Sign in and take the tour | Continue with Google. Take or skip the introduction, which highlights Add PDF, Notes, Review, and Stats. Replay it from Profile. The web welcome screen also links to the Android download. |
| Import PDFs | Select one or more files with **Add PDF**, or drop them onto the Library. Iqra reads PDF metadata, generates a cover, saves a local copy, and queues the Drive upload. It detects duplicate files and reports unreadable PDFs. |
| Find and filter books | Search by title or author. Use **Reading**, **To read**, **Finished**, or **All**. Paused books have their own grouping. Narrow the results by category, available book tags, minimum rating, or downloaded status. |
| Sort the Library | Sort by recently read, recently added, progress, priority, rating, or title. Select the active sort again to reverse it where supported. |
| Organize with categories | Add, rename, reorder, and delete categories. Undo a category deletion. Filter by one or more categories and find unassigned books under **Uncategorized**. A book can belong to multiple categories. |
| Resume and plan your reading | **Continue reading** opens your current book at its saved place. Add books to **Up next** from Book Details and reorder them under **To read** using the drag handles or keyboard. The greeting also offers **Today’s quote** and rotating reading stats. |
| Edit Book Details | Open the button on a book cover to change the title, author, status, categories, rating out of 10, personal review, and reading preferences. Create and assign a new category directly from the sheet. See file size, page count, download status, and the book’s Stats tab. |

![Library showing Continue reading, status tabs, category filters, and the book grid](screens/web/library-full.png)

[Book Details screenshot](screens/web/book-details-desktop.png)

## PDF reader

| Feature | What you can do |
| --- | --- |
| Choose how to read | Use the original **Page view** or **Reading mode**, which reflows extractable text. Turn pages by continuous scrolling or swiping. Use keyboard paging on desktop. |
| Adjust the display | Zoom the PDF or change the reflow text size. Use pinch zoom on touch devices. Choose Paper, Sepia, or Night for the page. Use full screen in the desktop browser. |
| Read Arabic and other right-to-left PDFs | Let Iqra detect page direction, or choose left-to-right or right-to-left in swipe mode. Select and search Arabic text with support for common embedded-font variants, optional diacritics, and different digit forms. |
| Navigate by page or chapter | Click the page number to jump to a page. Open **Contents** for expandable PDF chapters and sections where an outline exists. Follow links embedded in the PDF and step back or forward through jumps. |
| Search within a book | Search the PDF’s text and jump directly to a result. Scanned image pages can still be read visually and marked with area highlights. Text search, selection, and reflow need a usable text layer. Password-protected PDFs are currently unsupported. |
| Keep your place | Iqra remembers your page, position within the page, zoom, and view. A newer position from another device can be resumed after sync, with an option to return to the previous position. |
| Use shortcuts and page actions | Press **?** for the shortcut list. Use **C** for Contents, **N** for Notes, **/** for search, **G** to go to a page, or **B** to bookmark. The page actions menu includes actions such as copying the page text and adding a side note. |

![PDF reader showing selected text and the highlight, note, copy, and translation tools](screens/web/pdf-reader-desktop.png)

[Contents drawer screenshot](screens/web/pdf-contents-desktop.png) · [Arabic PDF on a phone-sized screen](screens/mobile/epub-reader-mobile.png)

## Annotations and Notes

| Feature | What you can do |
| --- | --- |
| Highlight text and areas | Select text and pick yellow, green, blue, or pink. Use **Highlight an area** to mark a rectangle around a diagram, image, or scan. |
| Write notes | Attach a note to selected text or an existing highlight, or add a page-level side note. Tap the inline note icon to open it. Hover over the icon in the web reader to preview the note. |
| Summarize and bookmark | Write a summary for a whole book, a chapter or section, or a custom page range. Add or remove page bookmarks and jump to a saved page from the **Bookmarks** tab. |
| Edit and tag annotations | Edit note or summary text, change highlight colors where applicable, add or create tags, and delete saved items. The reader supports Undo and Redo for annotation changes. Notes cards offer Undo after deletion. |
| Browse the current book | Use **Contents & notes** to switch between Contents, Notes, Bookmarks, and Search. The Notes tab groups items on the current page and elsewhere in the book, with filters including **Areas**. |
| Search across books | The main **Notes** tab searches saved text, notes, tags, and book names. Filter by type, book, or tag. Expand long excerpts and open the source page directly from a card. |

![Notes tab showing search, type counts, a chapter summary, a saved passage, and a bookmark](screens/web/notes-full.png)

## Translation and Review

| Feature | What you can do |
| --- | --- |
| Translate while reading | Select a word, phrase, or passage to translate between English and Arabic. Look up an English definition when available and listen to the source or translation when speech support is available. Previously cached translations can be reopened offline. |
| Build a Review collection | Save translations with their book, page, and available context. Add notes, text highlights, and area highlights from the reader. Area cards can show the selected portion of the PDF. |
| Find and edit cards | Filter saved items by type, book, or tag. Search for book names and tags in the filter picker. Edit translations, notes, or tags on supported cards, delete cards, and reopen the source page or annotation. |
| Practise with spaced repetition | Check the due badge and practise due cards, all cards, or cards matching your filters. Reveal an answer and grade it **Again**, **Hard**, **Good**, or **Easy** to schedule its next review. Desktop keyboard controls include **Space** to reveal and number keys to grade. |

![Review page showing a saved translation, filters, and the due badge](screens/web/review-full.png)

[Translation screenshot](screens/web/translation-desktop.png) · [Practice screenshot](screens/web/review-practice-desktop.png)

## Progress, goals, and Stats

| Feature | What you can do |
| --- | --- |
| Track progress per book | Count progress by the furthest page reached or by the pages you explicitly mark as read. In marked mode, mark individual pages or chapter ranges. Contents shows chapter progress. |
| Finish and reread | Iqra marks a book Finished at 100%. Switching a finished book to Reading offers a confirmation before resetting its saved position and read marks. Your annotations and reading history stay available. |
| See your reading activity | See pages read, active reading time, today’s progress, current and longest streaks, and all-time totals. A streak day requires a session that records at least one page. |
| Explore periods and filters | Switch between Week, Month, and Year, compare with the previous period, and return to Today. Filter by category or select multiple books. The weekly chart and monthly or yearly heatmaps show daily activity, with a day view listing the books read. |
| Set goals | Add, edit, or delete daily, weekly, and monthly goals for pages or time. Set a target across all books or within a category and track it from the Stats page. |
| Inspect a single book | The **Stats** tab in Book Details shows the reading timeline and chart, session and reading totals, average time per page, chapter progress, annotation counts, and the book’s rating and review. |

![Stats page showing goals, monthly reading activity, and a selected day](screens/web/statistics-full.png)

[Per-book Stats screenshot](screens/web/book-statistics-desktop.png)

## Account, Drive sync, and offline reading

| Feature | What you can do |
| --- | --- |
| Sync through your Google account | PDFs are uploaded to `My Drive/Iqra/Books`. Library data, positions, annotations, review cards, sessions, and goals sync through Iqra’s private Drive app-data folder. |
| Control sync | See sync status and last sync time, use **Sync now**, and reconnect when Google access expires. Turn off **Sync on mobile data** to make PDF transfers wait for Wi-Fi. |
| Read with or without a download | Open a cloud-only book directly from Drive while online, or choose **Download to this device** for offline access. Download progress is displayed, and a download can finish in the background after closing its sheet. |
| Work offline | Read downloaded books and save local changes. Pending changes sync when the app can reach Drive again. Initial Google sign-in and opening cloud-only books need an internet connection. |
| Manage space and files | View Google Drive and device storage breakdowns. Under **Manage downloads**, see file sizes, save a separate PDF copy where supported, or remove one or all local downloads. **Delete everywhere** in Book Details removes the synced book and its notes across devices, with a short Undo window. |
| Sign out | Keep the device’s local data or choose to clear it when signing out. Clearing the device removes local downloads and unsynced work. Copies already in Drive remain available. |

![Downloads screen showing stored PDFs, file sizes, and individual removal controls](screens/web/downloads-full.png)

## Profile, reminders, and data

| Feature | What you can do |
| --- | --- |
| Change app appearance | Switch between Light, Dark, and System in **Profile → Appearance**. The reader has its own page-color controls. |
| Schedule reading reminders | Choose days and a local time. Enable reminders in a dedicated Iqra Google Calendar, Android phone notifications, or both on Android. Calendar setup requires Google Calendar permission. When turning Calendar reminders off, you can remove upcoming events. |
| Export annotations | Download a ZIP containing one Markdown file per annotated book, with highlights, notes, summaries, and bookmarks. |
| Back up and restore | Export a JSON backup of library and reading records, including annotations, goals, sessions, and Review items. Restore by merging the backup with existing data and retaining newer records. The PDF files are stored separately. |
| View app information and updates | See the version and platform, open Privacy Policy and Terms of Use, and change **Share usage analytics**. Iqra checks for updates and displays an update notice outside the reader when an update is available. |

![Profile showing account sync, appearance, storage, and reading reminders](screens/web/profile-full.png)

[Reminders screenshot](screens/web/settings-reminders-full.png) · [Data export and backup screenshot](screens/web/settings-data-full.png)
