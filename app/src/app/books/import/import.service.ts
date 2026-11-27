import { networkReason, operationFailed, operationStarted } from '../../analytics/events';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import { newId } from '../../core/ids';
import type { Book, ID, Settings } from '../../core/models';
import { Repo } from '../../core/repo';
import { DEFAULT_PAGE_MODE, DEFAULT_PROGRESS_MODE } from '../../core/defaults';
import { COPY } from '../../ui/copy';
import { ToastService } from '../../ui/toast.service';
import { UploadQueue } from '../upload-queue';
import { renderCover } from './cover';
import { sha256Hex } from './hash';
import { cleanTitle, readPdfMeta, UnreadablePdfError, type PdfMeta } from './pdf-meta';

/** The PDF work an import needs. Tests replace it so no real pdf.js runs. */
export interface PdfInspector {
  readMeta(blob: Blob): Promise<PdfMeta>;
  renderCover(blob: Blob): Promise<Blob>;
}

export const PDF_INSPECTOR = new InjectionToken<PdfInspector>('pdfInspector', {
  providedIn: 'root',
  factory: () => ({ readMeta: readPdfMeta, renderCover }),
});

export interface ImportResult {
  added: ID[];
  /** File names of files that were not added (duplicates or unreadable). */
  skipped: string[];
}

@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly toast = inject(ToastService);
  private readonly inspector = inject(PDF_INSPECTOR);
  private readonly uploads = inject(UploadQueue);

  /**
   * Imports files in order. A file that fails is skipped and the rest still import. One final toast
   * reports the outcome, so a success toast cannot hide a failure: the message for a single failure,
   * or a summary naming the failed files. A success count is prefixed when anything was added.
   */
  async importFiles(files: File[]): Promise<ImportResult> {
    const { added, skipped } = await this.importBatch(files, false);
    return { added, skipped };
  }

  /** Opening a file from the OS also restores the local copy of an existing library entry. */
  async importForReading(file: File): Promise<ID | undefined> {
    const result = await this.importBatch([file], true);
    return result.added[0] ?? result.existing[0];
  }

  private async importBatch(files: File[], openExisting: boolean): Promise<ImportResult & { existing: ID[] }> {
    const settings = await this.db.settings.get('settings');
    const added: ID[] = [];
    const existing: ID[] = [];
    const skipped: string[] = [];
    const failures: { name: string; message: string }[] = [];

    for (const file of files) {
      operationStarted('import');
      try {
        const book = await this.importOne(file, settings, openExisting);
        if (book.added) added.push(book.id);
        else if (openExisting) existing.push(book.id);
        else {
          failures.push({ name: file.name, message: COPY.import.duplicate(file.name) });
          skipped.push(file.name);
        }
      } catch (err) {
        operationFailed('import', err instanceof UnreadablePdfError ? 'unsupported' : networkReason(err));
        if (!(err instanceof UnreadablePdfError)) console.error('Import failed', err);
        failures.push({ name: file.name, message: COPY.import.unreadable(file.name) });
        skipped.push(file.name);
      }
    }

    if (failures.length > 0) {
      const failure =
        failures.length === 1 ? failures[0].message : COPY.import.importFailedMany(failures.map((f) => f.name));
      this.toast.show(added.length > 0 ? `${COPY.import.added(added.length)}. ${failure}` : failure);
    } else if (added.length > 0) {
      this.toast.show(COPY.import.added(added.length));
    }
    if (added.length > 0) void this.uploads.run();
    return { added, skipped, existing };
  }

  private async importOne(file: File, settings: Settings | undefined, openExisting: boolean): Promise<{ id: ID; added: boolean }> {
    const sha256 = await sha256Hex(file);
    const findExisting = () => this.db.books.where('sha256').equals(sha256).filter((b) => !b.deleted).first();
    const known = await this.db.transaction('rw', [this.db.books, this.db.pdfFiles], async () => {
      const book = await findExisting();
      if (book && openExisting) await this.keepLocalCopy(book.id, file, this.clock.now());
      return book;
    });
    if (known) return { id: known.id, added: false };

    const meta = await this.inspector.readMeta(file);
    const cover = await this.inspector.renderCover(file);

    const bookId = newId();
    const now = this.clock.now();
    return this.db.transaction('rw', [this.db.books, this.db.pdfFiles, this.db.covers, this.db.pendingUploads], async () => {
      const existing = await findExisting();
      if (existing) {
        if (openExisting) await this.keepLocalCopy(existing.id, file, now);
        return { id: existing.id, added: false };
      }
      await this.repo.put<Book>('books', {
        id: bookId,
        title: cleanTitle(meta.title, file.name),
        author: meta.author,
        driveFileId: '',
        fileName: file.name,
        sizeBytes: file.size,
        sha256,
        pageCount: meta.pageCount,
        outline: meta.outline,
        language: meta.language,
        direction: meta.language === 'ar' ? 'rtl' : 'ltr',
        addedAt: now,
        status: 'to-read',
        categoryIds: [],
        tags: [],
        progressMode: settings?.defaultProgressMode ?? DEFAULT_PROGRESS_MODE,
        pageMode: settings?.defaultPageMode ?? DEFAULT_PAGE_MODE,
        lastPageReached: 0,
      });
      await this.db.pdfFiles.put({ bookId, blob: file, sizeBytes: file.size, savedAt: now });
      await this.db.covers.put({ bookId, blob: cover });
      await this.db.pendingUploads.bulkPut([
        { id: newId(), bookId, kind: 'pdf', attempts: 0 },
        { id: newId(), bookId, kind: 'cover', attempts: 0 },
      ]);
      return { id: bookId, added: true };
    });
  }

  private async keepLocalCopy(bookId: ID, file: File, now: number): Promise<void> {
    if (!(await this.db.pdfFiles.get(bookId))) {
      await this.db.pdfFiles.put({ bookId, blob: file, sizeBytes: file.size, savedAt: now });
    }
  }
}
