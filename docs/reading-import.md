# Import reading data into Iqra

Open **Import from another reader** in an empty Library or under **Profile → Data**. Choose your source, select the export files, and review the preview by book. You can choose an existing book or add a compatible PDF or EPUB. Choose **Keep in Notes** for any items you want to save without a link. Search by the original title or quote in Notes and choose **Link to a book** when you have the right edition.

The final report counts linked, kept unlinked, and skipped items. **Details** shows results by book, duplicates, and unreadable or unsupported material. Iqra reads the export locally and syncs the records you save through its existing Google Drive sync. Those records are also included in Iqra backups.

## Formats

| Source | Files | Data and limits |
| --- | --- | --- |
| Amazon Kindle | Notebook HTML attachment or device My Clippings text file | Highlights, typed notes, and bookmarks present in the file. Kindle locations are retained as references. Iqra can place an item if its quote matches a unique passage in the selected edition. |
| Google Play Books | Takeout ZIP or an individual Play Books HTML file extracted from it | Highlights, notes, bookmarks, and any explicitly labeled ebook reading position as source history. The ZIP reader reads Play Books HTML entries. It skips audiobook listening activity and leaves books in the archive for the reader to add separately. |
| Annotated PDF | PDF saved with embedded markup | Tap an imported highlight in its original PDF to open the passage and any attached comments. Quote recovery uses the PDF’s selectable text. Reimport the same PDF to make older imported highlights tappable while keeping edits made in Iqra. |

Kindle and Google can limit which passages appear in their exports. The number in Iqra’s report reflects the supplied file. [Amazon export instructions](https://www.aboutamazon.co.uk/news/devices/7-things-you-can-do-on-a-kindle-you-may-not-know-about) · [Google export instructions](https://support.google.com/googleplay/answer/3165868?co=GENIE.Platform%3DDesktop&hl=en)

## Compatibility checks

- Each source has a fixture. The Play Books fixtures use the Takeout layout documented by Datalib. The annotated PDF fixture contains real PDF highlight and sticky-note objects. [Datalib Takeout reference](https://github.com/imbue-ai/datalib/blob/main/datalib/backend/etl/providers/google_takeout/src/ingest/play_books.rs)
- Before a public rollout, compare a fresh account export from each service against the notes visible in that service. Sample purchased and user-added titles, English and Arabic settings, web and Android, and an Acrobat-saved PDF. Record readable, linked, unlinked, and skipped counts per source.
- Verify an account export before adding Kindle session history or using a vendor location as an Iqra resume position. A resume location needs a verified position in the exact book file. Reading time and streaks use actual session records.
- After those checks, investigate a ReadEra backup or export, then Kobo’s Markdown export, Apple Books’ shared annotations, and Moon+ Reader’s export. Use actual exports to decide which fields each importer supports.
