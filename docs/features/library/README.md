# Library

**Status:** Live · **Repo:** app · **Related:** [data model](../../system/data-model.md), [sync](../sync/README.md), [Drive Gateway book transfers](../drive-gateway/book-transfers.md)

## Purpose and scope

The reader's books: adding them, organizing them, finding them and opening them. In scope: import from the device and from Google Drive, PDF and EPUB support, categories, tags, status, rating and review, genre, favorites, Up next, filters and sort, Continue reading, where to find books, book uploads to and downloads from the reader's Drive. Out of scope: reading itself ([Reading](../reading/README.md)), notes ([Notes](../notes/README.md)).

## Sub-features

| Sub-feature | Status | Page | Code | Tests |
| --- | --- | --- | --- | --- |
| Book import (device, Google Drive Picker) and formats | Live | [Format support](format-support.md); flow page pending | `books/import/`, `books/import/google-drive-import.ts`, `books/book-format.ts` | `books/import/*.spec.ts` |
| Status tabs, categories, Filter sheet, Sort | Live | [Library filters](filters.md) | `pages/library/library.page.ts`, `pages/library/filter-sheet.component.ts`, `books/library/library-query.ts` | [categories.spec.ts](../../../app/src/app/../../e2e/categories.spec.ts) |
| Continue reading and Up next | Live | Page pending | `pages/library/recent-card.component.ts`, `pages/library/top.component.ts` | `pages/library/*.spec.ts` |
| Book actions, information, rating and review, favorites, reading stats | Live | [Book actions](book-actions.md) | `books/details/book-details.sheet.ts` | `book-details.sheet.spec.ts` |
| Book genre and the finish prompt | Live | [Book actions](book-actions.md#genre) | `books/subject/` | `books/subject/*.spec.ts` |
| Where to find books (`/library/sources`) | Live | Page pending | `books/sources/` | [book-sources.spec.ts](../../../app/src/app/../../e2e/book-sources.spec.ts) |
| Book uploads and downloads | Live (direct Drive) → Gateway | [Book transfers](../drive-gateway/book-transfers.md) | `books/upload-queue.ts`, `books/files.service.ts`, `books/cover-cache.ts` | `books/*.spec.ts` |

## Data owned

`books`, `categories`, `upNext` (synced, `library.json`), and on the device only `bookFiles`, `covers`, `pendingUploads`, `pendingDriveDeletes`. Book files live in the reader's own Drive; Iqra never stores them.

## Interfaces

- Reading opens a book by ID and reads `books` options (page mode, curl, direction).
- Sync publishes every local change to `library.json` through `Repo`.
- Remote config: `transfer.uploads.enabled` and `transfer.downloads.enabled` stop transfers without losing queued uploads.

## Cross-cutting rules

- A book is identified by its UUID; `sha256` detects the same file imported twice.
- Deleting a book is a tombstone; its Drive file is deleted later through `pendingDriveDeletes`.
- Arabic titles and RTL layouts must keep working in every list and sheet.

## Open questions

None open.
