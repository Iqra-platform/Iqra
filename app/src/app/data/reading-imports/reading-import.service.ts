import { Injectable, inject } from '@angular/core';
import { sha256Hex } from '../../books/import/hash';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import { DEVICE_ID } from '../../core/ids';
import type { Annotation, Book, ReadingImport, ReadingImportEntry, SyncRecord } from '../../core/models';
import { DRIVE_ADAPTER } from '../../sync/drive-adapter';
import { shardFor } from '../../sync/shards';
import { SyncEngine } from '../../sync/sync-engine';
import { importedText } from './formats';
import { verifyLinks, type VerifiedImportLink } from './match';

export type ImportItem = ReadingImportEntry & { id: string };

export interface ImportSelection {
  key: string;
  items: ImportItem[];
  bookId?: string;
  verified?: Map<string, VerifiedImportLink>;
  keepUnlinked: boolean;
}

export interface ImportCounts {
  linked: number;
  unlinked: number;
  skipped: number;
  duplicates: number;
  unavailable: number;
}

export function emptyCounts(): ImportCounts {
  return { linked: 0, unlinked: 0, skipped: 0, duplicates: 0, unavailable: 0 };
}

export interface ImportReport extends ImportCounts {
  books: Map<string, ImportCounts>;
}

function stableIdentity(row: ReadingImportEntry): string {
  const text = importedText((row.kind === 'note' ? row.body : row.quote) ?? '').normalize('NFC');
  const details = row.sourceItem ? [row.sourceItem]
    : [row.locator ?? row.sourcePage ?? row.sourceDateLabel ?? row.sourceDate ?? '',
      text, row.kind === 'progress' ? [row.percent, row.status, row.finishedAt] : undefined];
  return JSON.stringify([row.source, row.sourceBook, row.kind, ...details]);
}

export async function identifyEntries(rows: ReadingImportEntry[]): Promise<ImportItem[]> {
  const items: ImportItem[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const batch = await Promise.all(rows.slice(i, i + 100).map(async (row) => ({
      ...row, id: 'import-' + await sha256Hex(new Blob([stableIdentity(row)])),
    })));
    items.push(...batch);
  }
  return items;
}

export function groupItems(items: ImportItem[]): ImportSelection[] {
  const groups = new Map<string, ImportSelection>();
  for (const item of items) {
    const key = JSON.stringify([item.source, item.sourceBook]);
    let group = groups.get(key);
    if (!group) {
      group = { key, items: [], keepUnlinked: false };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  return [...groups.values()].sort((a, b) => a.items[0].title.localeCompare(b.items[0].title));
}

export function canRepairEmbeddedHighlight(annotation: Annotation | undefined, item: ImportItem): boolean {
  return !!annotation?.embeddedPdf && !annotation.deleted && annotation.type === 'highlight'
    && !annotation.embeddedRects?.length && item.source === 'pdf' && !!item.embeddedRects?.length;
}

/** A durable receipt and a native annotation share the same ID, including when a saved note is linked later. */
@Injectable({ providedIn: 'root' })
export class ReadingImportService {
  private readonly db = inject(DB);
  private readonly clock = inject(CLOCK);
  private readonly device = inject(DEVICE_ID);
  private readonly sync = inject(SyncEngine);
  private readonly drive = inject(DRIVE_ADAPTER);

  async verify(items: ImportItem[], book: Book, signal?: AbortSignal): Promise<Map<string, VerifiedImportLink>> {
    let blob: Blob | undefined;
    if (items.some((item) => item.quote && item.sha256 !== book.sha256)) {
      blob = (await this.db.bookFiles.get(book.id))?.blob;
      if (!blob && book.driveFileId && navigator.onLine) {
        blob = await this.drive.downloadBlob(book.driveFileId, undefined, signal, book.sizeBytes);
      }
      if (blob && await sha256Hex(blob) !== book.sha256) blob = undefined;
    }
    signal?.throwIfAborted();
    return verifyLinks(items, book, blob, signal);
  }

  async save(selections: ImportSelection[], invalid: number, linkSaved = false, signal?: AbortSignal): Promise<ImportReport> {
    const totals: ImportReport = { ...emptyCounts(), skipped: invalid, unavailable: invalid, books: new Map() };
    await this.db.transaction('rw', [this.db.readingImports, this.db.annotations, this.db.books, this.db.syncState], async () => {
      const dirty = new Set<string>();
      const seen = new Set<string>();
      const now = this.clock.now();
      for (const selection of selections) {
        const counts = emptyCounts();
        for (const item of selection.items) {
          signal?.throwIfAborted();
          const old = await this.db.readingImports.get(item.id);
          const existing = item.kind === 'progress' ? undefined : await this.db.annotations.get(item.id);
          const candidate = selection.verified?.get(item.id);
          const live = candidate && await this.db.books.get(candidate.book.id);
          const verified = live && !live.deleted && live.sha256 === candidate?.book.sha256
            && live.textDirection === candidate.book.textDirection ? candidate : undefined;
          if (!seen.has(item.id) && !old?.deleted && existing && verified?.book.id === existing.bookId && canRepairEmbeddedHighlight(existing, item)) {
            const original = old?.updatedAt === existing.updatedAt && old.deviceId === existing.deviceId;
            const repaired: Annotation = { ...existing, embeddedRects: item.embeddedRects,
              importedQuote: item.quote ?? existing.importedQuote,
              body: original ? item.body ?? existing.body : existing.body, updatedAt: now, deviceId: this.device };
            await this.db.annotations.put(repaired);
            dirty.add(shardFor('annotations', repaired as unknown as SyncRecord));
            seen.add(item.id);
            counts.linked++;
            continue;
          }
          if (seen.has(item.id) || existing || old?.deleted || old?.annotationId || (old && (!linkSaved || old.bookId)) || (linkSaved && !old)) {
            counts.duplicates++;
            continue;
          }
          seen.add(item.id);
          if ((!verified && !selection.keepUnlinked) || (!verified && old)) {
            counts.skipped++;
            continue;
          }
          const saved: ReadingImport = { ...item, updatedAt: now, deviceId: this.device };
          if (verified) {
            saved.bookId = verified.book.id;
            saved.resumePage = verified.resumePage;
            if (verified.annotation) {
              const annotation: Annotation = { ...verified.annotation, id: saved.id, bookId: saved.bookId,
                color: item.color, body: item.body, tags: [], createdAt: item.sourceDate ?? now,
                updatedAt: now, deviceId: this.device };
              await this.db.annotations.add(annotation);
              dirty.add(shardFor('annotations', annotation as unknown as SyncRecord));
              saved.annotationId = annotation.id;
              // The native annotation owns the editable text after linking.
              delete saved.quote;
              delete saved.body;
            }
            counts.linked++;
          } else {
            counts.unlinked++;
          }
          await this.db.readingImports.put(saved);
          dirty.add(shardFor('readingImports', saved as unknown as SyncRecord));
        }
        totals.books.set(selection.key, counts);
        totals.linked += counts.linked;
        totals.unlinked += counts.unlinked;
        totals.skipped += counts.skipped;
        totals.duplicates += counts.duplicates;
      }
      for (const shard of dirty) {
        const current = await this.db.syncState.get(shard);
        await this.db.syncState.put({ ...current, shard, dirty: true });
      }
      signal?.throwIfAborted();
    });
    if (totals.linked || totals.unlinked) void this.sync.syncNow();
    return totals;
  }

  async removeSaved(id: string): Promise<void> {
    const changed = await this.db.transaction('rw', [this.db.readingImports, this.db.syncState], async () => {
      const current = await this.db.readingImports.get(id);
      if (!current || current.deleted || current.annotationId) return false;
      const deleted: ReadingImport = { id, source: current.source, sourceBook: '', title: '', kind: current.kind,
        deleted: true, updatedAt: this.clock.now(), deviceId: this.device };
      await this.db.readingImports.put(deleted);
      const shard = shardFor('readingImports', deleted as unknown as SyncRecord);
      const state = await this.db.syncState.get(shard);
      await this.db.syncState.put({ ...state, shard, dirty: true });
      return true;
    });
    if (changed) void this.sync.syncNow();
  }
}
