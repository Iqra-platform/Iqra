import type { IqraDb } from '../core/db';
import type { ID } from '../core/models';
import type { DriveAdapter } from '../sync/drive-adapter';
import type { PdfSession } from '../reader/pdf-session';

export async function openReviewPdf(db: IqraDb, drive: DriveAdapter, bookId: ID, localOnly = false): Promise<PdfSession> {
  const [file, book, { PdfSession }] = await Promise.all([
    db.bookFiles.get(bookId),
    db.books.get(bookId),
    import('../reader/pdf-session'),
  ]);
  if (book?.deleted || (!file && (localOnly || !book?.driveFileId))) throw new Error('Missing PDF.');
  const session = await PdfSession.open(file
    ? { kind: 'local', blob: file.blob }
    : { kind: 'drive', ...drive.mediaRequest(book!.driveFileId) });
  const direction = book?.textDirection;
  if (direction === 'rtl' || direction === 'ltr') session.setDirectionChoice(direction);
  return session;
}
