# E4 Transfers and Calendar (Lane D)

**After M0.** Build against fakes until E2.2 lands. [Master plan](../README.md)

Main specs: [Book transfers](../../../features/drive-gateway/book-transfers.md), [Gateway API › books](../../../features/drive-gateway/api.md#books) and [calendar](../../../features/drive-gateway/api.md#calendar), [Reader ledger › budgets](../../../features/drive-gateway/reader-ledger.md#budgets-reserve-and-commit).

---

## E4.1 Downloads, Range and restore

**Effort** 5 · **Type** feature · **Depends on** E0.3 (E2.2 for real budgets)

**Scope:**

- **`GET /v1/books/files/{fileId}`:**
  - optional `Range`;
  - `?restore=1` uses `restore_grants` for this install;
  - reserve the range length (or the file size from a metadata read, included in the estimate) and 200 units;
  - stream from Drive with the reader's token and stop at the reserved length;
  - on early disconnect, commit the bytes actually sent;
  - `206` for ranges;
  - `Cache-Control: private, no-store`;
  - a governor `defer` refuses restores with `503 busy`.

**Touches:** `src/http/books/download.ts`, `core/books/download.ts`, `adapters/google/drive.ts` (`get`, `getMedia`).

**Errors:** `404` (Drive refuses: another reader's file, or deleted), `416` for an invalid range, `429`, `503 busy`.

**Tests:** transfer scenarios 1, 2 and 4; a disconnect at 60% commits about 60%; memory stays flat while streaming 300 MB (synthetic).

**Manual review:** download a 300 MB synthetic book on Dev. It streams at a speed comparable to direct Drive, and `/me` usage shows about 300 MB.

---

## E4.2 Uploads: resumable session, completion

**Effort** 5 · **Type** feature · **Depends on** E4.1 (shared Drive client only)

**Scope:**

- **`POST /v1/books/uploads`:**
  - validate the name, MIME type and size;
  - reserve the declared size;
  - ensure the reader's Iqra folder exists (`books_folder_id`);
  - open a Drive resumable session for exactly `sizeBytes`;
  - return `uploadUrl`.
- **`POST /v1/books/uploads/{fileId}/complete`:**
  - read the size from Drive;
  - a smaller file commits the difference;
  - a larger file is deleted and answered with `413`.
- **PoC check:** does Drive refuse bytes beyond the declared size?

**Touches:** `src/http/books/upload.ts`, `core/books/upload.ts`, `adapters/google/drive.ts` (`createResumable`, `get`, `delete`).

**Tests:** transfer scenario 3 (resume after a drop); the oversize path; the upload budget at 100%.

**Manual review:** upload a 200 MB synthetic file from the Dev app, interrupt the network at about 60%, and restore it. The upload resumes, and the file appears in the reader's Iqra folder.

---

## E4.3 Calendar proxy (G5)

**Effort** 3 · **Type** feature · **Depends on** E1.1

**Scope:**

- the `/v1/calendar/*` endpoints mirroring `reminders/google-calendar.ts`;
- a budget of `calendar.callsPerDay` 200;
- the `calendar` scope required, otherwise `403 scope_required`;
- `POST /v1/auth/google/scopes` for incremental consent.

**Touches:** `src/http/calendar/*`, `adapters/google/calendar.ts`, `core/calendar/*`.

**Tests:** each endpoint against a stubbed Calendar API; the budget; the missing-scope path.

**Manual review:** on Dev, turn on Calendar reminders with a test account. An event appears in Google Calendar, and turning reminders off deletes it.
