import { bookAdded, networkReason, operationFailed, operationSucceeded, type BookSource } from '../../analytics/events';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { translate } from '../../core/app-language';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import { newId } from '../../core/ids';
import type { Book, ID } from '../../core/models';
import { Repo } from '../../core/repo';
import { readingDefaults } from '../../core/reading-preferences';
import { COPY } from '../../ui/copy';
import { ToastService } from '../../ui/toast.service';
import { UploadQueue } from '../upload-queue';
import { bookFileFormat, EPUB_ID_PREFIX, EPUB_MIME, MAX_EPUB_BYTES, PDF_MIME } from '../book-format';
import { EpubError, epubErrorMessage } from '../../epub/epub-error';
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
  cancelled?: boolean;
}

export interface ImportProgress {
  current: number;
  total: number;
  fileName: string;
  added: number;
  skipped: number;
  phase: 'downloading' | 'importing';
}

@Injectable({ providedIn: 'root' })
export class ImportService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly toast = inject(ToastService);
  private readonly inspector = inject(PDF_INSPECTOR);
  private readonly uploads = inject(UploadQueue);
  private readonly progressSignal = signal<ImportProgress | null>(null);
  /** Live batch import progress shown non-blockingly in the Library. */
  readonly progress = this.progressSignal.asReadonly();
  private cancelled = false;
  private externalAbort: AbortController | null = null;

  /** Cancels the running batch import (after the current file finishes) or aborts Drive downloads. */
  cancel(): void {
    this.cancelled = true;
    this.externalAbort?.abort();
  }

  /** Reports progress for multi-file Drive downloads using the shared progress banner. */
  setExternalProgress(progress: ImportProgress | null, controller?: AbortController): void {
    this.externalAbort = progress ? (controller ?? this.externalAbort) : null;
    this.progressSignal.set(progress);
  }

  /**
   * Imports files in order. A file that fails is skipped and the rest still import. One final toast
   * reports the outcome, so a success toast cannot hide a failure: the message for a single failure,
   * or a summary naming the failed files. A success count is prefixed when anything was added.
   */
  async importFiles(files: File[], source: BookSource = 'local', opts?: { silent?: boolean }): Promise<ImportResult> {
    const { added, skipped, cancelled } = await this.importBatch(files, false, source, opts?.silent === true);
    return { added, skipped, ...(cancelled ? { cancelled: true } : {}) };
  }

  /** Opening a file from the OS also restores the local copy of an existing library entry. */
  async importForReading(file: File): Promise<ID | undefined> {
    const result = await this.importBatch([file], true, 'local', false);
    return result.added[0] ?? result.existing[0];
  }

  private async importBatch(files: File[], openExisting: boolean, source: BookSource, silent = false): Promise<ImportResult & { existing: ID[] }> {
    const added: ID[] = [];
    const existing: ID[] = [];
    const skipped: string[] = [];
    const failures: { name: string; message: string; duplicate?: boolean }[] = [];
    const showProgress = files.length > 1;
    this.cancelled = false;

    try {
      for (let i = 0; i < files.length; i++) {
        if (this.cancelled) break;
        const file = files[i];
        if (showProgress) {
          this.progressSignal.set({
            current: i + 1,
            total: files.length,
            fileName: file.name,
            added: added.length,
            skipped: skipped.length,
            phase: 'importing',
          });
        }
        try {
          const book = await this.importOne(file, openExisting);
          if (book.added) {
            added.push(book.id);
            const format = bookFileFormat(file) ?? 'pdf';
            operationSucceeded('import');
            bookAdded(format, source);
          } else if (openExisting) existing.push(book.id);
          else {
            failures.push({ name: file.name, message: COPY.import.duplicate(file.name), duplicate: true });
            skipped.push(file.name);
          }
        } catch (err) {
          const unsupported = err instanceof EpubError || err instanceof UnreadablePdfError;
          operationFailed('import', unsupported ? 'unsupported' : networkReason(err));
          if (!unsupported) console.error('Import failed', err);
          failures.push({ name: file.name, message: err instanceof EpubError ? COPY.import.rejected(file.name, epubErrorMessage(err)) : COPY.import.unreadable(file.name) });
          skipped.push(file.name);
        }
      }
    } finally {
      if (showProgress) this.progressSignal.set(null);
    }

    const cancelled = this.cancelled;
    if (!silent) {
      if (cancelled) {
        const msg = added.length > 0
          ? translate(`Import cancelled · ${COPY.import.added(added.length)}`, `تم إلغاء الاستيراد · ${COPY.import.added(added.length)}`)
          : translate('Import cancelled', 'تم إلغاء الاستيراد');
        this.toast.show(msg);
      } else if (failures.length > 0) {
        const failure =
          failures.length === 1 ? failures[0].message : COPY.import.importFailedMany(failures.map((f) => f.name));
        const message = added.length > 0 ? `${COPY.import.added(added.length)}. ${failure}` : failure;
        // A book already in the library is news, not a problem; anything else needs reading.
        if (failures.every((f) => f.duplicate)) this.toast.show(message);
        else this.toast.show(message, { tone: 'error' });
      } else if (added.length > 0) {
        this.toast.show(COPY.import.added(added.length));
      }
    }
    if (added.length > 0) void this.uploads.run();
    return { added, skipped, existing, cancelled };
  }

  private async importOne(file: File, openExisting: boolean): Promise<{ id: ID; added: boolean }> {
    const format = bookFileFormat(file);
    if (!format) throw new UnreadablePdfError();
    if (format === 'epub' && file.size > MAX_EPUB_BYTES) throw new EpubError('large');
    const mime = format === 'epub' ? EPUB_MIME : PDF_MIME;
    const blob = file.type === mime ? file : file.slice(0, file.size, mime);
    const sha256 = await sha256Hex(blob);
    const findExisting = () => this.db.books.where('sha256').equals(sha256).filter((b) => !b.deleted).first();
    const known = await this.db.transaction('rw', [this.db.books, this.db.bookFiles], async () => {
      const book = await findExisting();
      if (book && openExisting) await this.keepLocalCopy(book.id, blob, this.clock.now());
      return book;
    });
    if (known) return { id: known.id, added: false };

    const { meta, cover, direction } = format === 'epub'
      ? await this.inspectEpub(blob)
      : { meta: await this.inspector.readMeta(file), cover: await this.inspector.renderCover(file), direction: undefined };

    const bookId = format === 'epub' ? EPUB_ID_PREFIX + newId() : newId();
    const now = this.clock.now();
    return this.db.transaction('rw', [this.db.books, this.db.bookFiles, this.db.covers, this.db.pendingUploads, this.db.settings], async () => {
      const existing = await findExisting();
      if (existing) {
        if (openExisting) await this.keepLocalCopy(existing.id, blob, now);
        return { id: existing.id, added: false };
      }
      const settings = await this.db.settings.get('settings');
      await this.repo.put<Book>('books', {
        id: bookId,
        format,
        title: cleanTitle(meta.title, file.name),
        author: meta.author,
        driveFileId: '',
        fileName: file.name,
        sizeBytes: file.size,
        sha256,
        pageCount: meta.pageCount,
        outline: meta.outline,
        language: meta.language,
        direction: direction ?? (meta.language === 'ar' ? 'rtl' : 'ltr'),
        addedAt: now,
        status: 'to-read',
        categoryIds: [],
        tags: [],
        ...readingDefaults(format, settings),
        lastPageReached: 0,
      });
      await this.db.bookFiles.put({ bookId, blob, sizeBytes: file.size, savedAt: now });
      await this.db.pendingUploads.put({ id: newId(), bookId, kind: format, attempts: 0 });
      if (cover) {
        await this.db.covers.put({ bookId, blob: cover });
        await this.db.pendingUploads.put({ id: newId(), bookId, kind: 'cover', attempts: 0 });
      }
      return { id: bookId, added: true };
    });
  }

  private async keepLocalCopy(bookId: ID, file: Blob, now: number): Promise<void> {
    if (!(await this.db.bookFiles.get(bookId))) {
      await this.db.bookFiles.put({ bookId, blob: file, sizeBytes: file.size, savedAt: now });
    }
  }

  private async inspectEpub(blob: Blob): Promise<{ meta: PdfMeta; cover?: Blob; direction: 'rtl' | 'ltr' }> {
    const { EpubPublication } = await import('../../epub/publication');
    const book = await EpubPublication.open(blob);
    try {
      await book.section(book.spine[0].path);
      const language = book.language.toLowerCase().split('-')[0];
      return {
        direction: book.direction,
        cover: await book.cover(),
        meta: { title: book.title, author: book.author, language: language === 'ar' || language === 'en' ? language : 'other', pageCount: book.spine.length, outline: book.outline() },
      };
    } finally {
      await book.close();
    }
  }
}
