# Book transfers

**Status:** Approved design; Drive Picker (G4) pending · **Mega feature:** [Drive Gateway](README.md), [Library](../library/README.md) · **Last reviewed:** 10 December 2026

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

**G4 is pending.** The owner asked whether a custom picker can run through the Gateway without giving the browser a Google access token. Findings:

| Option | Token on the client | Works with `drive.file` | Limits |
| --- | --- | --- | --- |
| **A. Custom picker served by the Gateway** (the Gateway lists the reader's Drive) | None | **No.** With `drive.file`, Iqra sees only files it created or that the reader picked. Listing the whole Drive needs `drive.readonly`, a *restricted* scope with Google verification and a yearly third-party security assessment | Not feasible without the restricted scope |
| **B. Google Picker with the reader's access token** (the earlier recommendation) | Yes: the reader's full token (`drive.file`, `drive.appdata`, and Calendar if granted), for up to 1 hour | Yes | The Picker needs `setOAuthToken` in the browser ([Picker overview](https://developers.google.com/workspace/drive/picker/guides/overview)). Google documents no way to narrow a token's scopes at refresh, and revoking an access token revokes the whole grant, so the token can be neither narrowed nor cut short. A copied token could write `appDataFolder` and skip compare-and-swap for that reader |
| **C. A second, Picker-only OAuth client** (browser token flow asking only for `drive.file`) | Yes: a `drive.file`-only token, never Iqra's stored grant | Yes, when both clients are in the same Cloud project (`setAppId`) | Anyone can mint such tokens from the browser for their own account. That uses project quota outside Gateway budgets, bounded only by Google's per-user quota, which the owner set to 10,000 units a minute. The ADR's "a public client can mint tokens" risk returns for `drive.file` |
| **D. No Picker: system file pickers** | None | Not needed: the app uploads the bytes | Android's system picker includes Google Drive as a source. Web uses a file input, which shows Drive on Android browsers but not on desktop. The book is copied into the reader's Iqra folder, so it uses their Drive storage twice |
| **E. Drive "Open with Iqra"** (Drive UI integration) | None: Drive redirects with the file ID and the Gateway exchanges the code | Yes: opening the file grants `drive.file` | Needs Drive UI integration and a Google Workspace Marketplace listing with review. Readers start from drive.google.com, not from Iqra |

**Recommendation:**

- **Launch with D.** No token anywhere, and it works today on Android.
- **Evaluate E as a later feature** (task E9.2 in the [plan](../../plans/backend/epics/E9-launch.md)).
- **Keep B only if the owner wants web Drive import at launch.** Then the token is issued at most 5 times a day, logged, and kept in memory only for the Picker.
- **Reject A and C.**

The `POST /books/picker-token` endpoint is built only if B is chosen.

## Rules and edge cases

- **Budgets:** a download reserves the requested range (or the whole file) and 200 units before the Drive call. An upload reserves its declared size when the session is opened. Only interrupted downloads or smaller completed uploads send an adjusting commit ([reader ledger › budgets](reader-ledger.md#budgets-reserve-and-commit)).
- **Upload completion check:** `complete` reads the file's size from Drive. A file bigger than declared is deleted and the reader gets `413` (the PoC checks whether Drive already refuses extra bytes).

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

Server, per plan (free / subscriber), from the [ADR budgets](../../system/decisions/adr-drive-gateway.md#budgets-and-limits): `books.down.bytesPerDay` 300 MB / 1 GB, `books.down.bytesPer7Days` 1 GB / 5 GB, `books.restore.bytesPer30Days` 2 GB, `books.up.bytesPerDay` 750 MB; `picker.tokensPerDay` 5 only if G4 option B is chosen.
