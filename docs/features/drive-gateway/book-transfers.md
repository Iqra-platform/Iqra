# Book transfers

**Status:** Proposed · **Mega feature:** [Drive Gateway](README.md), [Library](../library/README.md) · **Last reviewed:** 9 December 2026

## Summary

Book files and covers stay in the reader's own Drive. Downloads stream through the Gateway, so every byte is counted against the reader's budget and the project's daily egress. Uploads go straight from the device to a Drive upload session that the Gateway opens, because uploads are ingress, cost no egress quota, and would otherwise pass through the Worker for nothing.

## Flows

**Upload**

```mermaid
sequenceDiagram
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    App->>Worker: POST /books/uploads {name, size, sha256}
    Worker->>Ledger: reserve upload bytes
    Ledger-->>Worker: ok
    Worker->>Drive: open a resumable upload for exactly this size
    Drive-->>Worker: upload session URL
    Worker-->>App: uploadUrl
    loop chunks of up to 64 MB
        App->>Drive: PUT chunk directly (no token needed for this URL)
    end
    App->>Worker: POST /books/uploads/{fileId}/complete
    Worker->>Ledger: commit the bytes used
```

**Download** (opening a book that is not on this device)

```mermaid
sequenceDiagram
    participant App
    participant Worker as Gateway Worker
    participant Ledger as Reader ledger
    participant Drive
    App->>Worker: GET /books/files/{fileId} (Range)
    Worker->>Ledger: reserve download bytes (daily, weekly or restore allowance)
    alt within budget
        Ledger-->>Worker: ok
        Worker->>Drive: download with the reader's token (200 units)
        Drive-->>Worker: bytes
        Worker-->>App: bytes streamed, never cached
        Worker->>Ledger: commit the bytes actually sent
    else over budget
        Ledger-->>Worker: no
        Worker-->>App: 429 with the reset time
    end
```

**Restore on a new device:** the first downloads carry `?restore=1` and count against that install's 2 GB restore allowance instead of the daily cap.

## Drive Picker

Google's Picker (web *Import from Google Drive*) runs in the browser and needs a Google access token: `setOAuthToken`. No server-side alternative exists, and with `drive.file` the Picker is how a reader grants Iqra access to a book already in their Drive.

**Decision G4 (recommended):** a narrow exception.

- `POST /books/picker-token` returns the reader's current Google access token, web only.
- Limit: 5 a day per reader. Each issue is an event in the ledger, and more than 2 in an hour flags the reader for review.
- The token lives at most one hour and is limited by Google's per-user quota, which the owner set to 10,000 units a minute. Iqra's quota cannot be exhausted by one reader.
- The app keeps the token in memory only for the Picker, then drops it.

**Alternative:** remove *Import from Google Drive* on web and keep device import only. The ADR's "no token on a device" then holds without exception.

## Rules and edge cases

- **Authorization comes from Google:** the Gateway calls Drive with the reader's own token, and `drive.file` sees only files this reader gave Iqra. One reader cannot read another's file by guessing an ID.
- **Upload session URL:** whoever holds it can upload only that one declared-size file into the reader's Drive, for up to a week. The PoC verifies that Drive rejects bytes beyond the declared size. If it does not, uploads go through the Worker instead.
- **Interrupted download:** the app resumes with `Range`; only bytes actually sent are counted.
- **Kill switches:** `transfer.uploads.enabled` and `transfer.downloads.enabled` on the server answer `403 feature_disabled`. The app-side switches with the same names already exist (`books/upload-queue.ts`, `sync/google-drive.ts`). Queued uploads stay queued.
- **Governor at 70%:** restores, prefetch and uploads over 50 MB get `503 busy` with `Retry-After`. Opening the book the reader is reading still works.
- **Deleted book:** `DELETE /books/files/{fileId}` deletes the Drive file. The app's `pendingDriveDeletes` keeps retrying while offline.
- **Large files:** a 300 MB book streams in about the same time as directly from Drive. The PoC measures this.

## Scenarios (acceptance)

1. Given a reader over 300 MB of downloads today, when they open another undownloaded book, then they get `429` with the time it resets, and books already on the device still open.
2. Given a new phone, when the reader restores 1.5 GB of books, then the restore succeeds without touching the daily cap.
3. Given a dropped connection at 60% of a 200 MB upload, then the upload resumes from the last chunk.
4. Given reader A's file ID, when reader B requests it, then Drive refuses and the Gateway returns `404`.

## Configuration

Server, per plan (free / subscriber), from the [ADR budgets](../../system/decisions/adr-drive-gateway.md#budgets-and-limits): `books.down.bytesPerDay` 300 MB / 1 GB, `books.down.bytesPer7Days` 1 GB / 5 GB, `books.restore.bytesPer30Days` 2 GB, `books.up.bytesPerDay` 750 MB, `picker.tokensPerDay` 5.
