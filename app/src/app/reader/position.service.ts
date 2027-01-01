import { Injectable, inject } from '@angular/core';
import { readingMilestone, type ReadingMilestone } from '../analytics/events';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { DEVICE_ID } from '../core/ids';
import type { Book, EpubLocation, ID, Position } from '../core/models';
import { Repo } from '../core/repo';
import type { Place } from './jump-history';
import { clampZoom } from './zoom';

const SAVE_DELAY_MS = 800;

export interface RestoredPosition {
  place: Place;
  zoom: number;
  view: 'page' | 'reflow';
  fromOtherDevice: boolean;
  previousLocal?: Place;
  epub?: EpubLocation;
}

export interface PositionUpdate {
  page: number;
  offset: number;
  zoom: number;
  view: 'page' | 'reflow';
  epub?: EpubLocation;
  epubProgress?: number;
}

interface PendingWrite extends PositionUpdate {
  bookId: ID;
}

function clampPage(page: number, book: Book): number {
  const floor = Math.max(1, Math.floor(page) || 1);
  return book.pageCount > 0 ? Math.min(floor, book.pageCount) : floor;
}

function clampOffset(offset: number): number {
  return Number.isFinite(offset) ? Math.min(1, Math.max(0, offset)) : 0;
}

/** Saves and restores where the reader is in each book, one position record per device. */
@Injectable({ providedIn: 'root' })
export class PositionService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly deviceId = inject(DEVICE_ID);

  private pending: PendingWrite | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writes: Promise<void> = Promise.resolve();

  /** Where to open a book: the newest position of any device, or the last page reached. */
  async restore(book: Book): Promise<RestoredPosition> {
    const positions = await this.db.positions.where('bookId').equals(book.id).toArray();
    const live = positions.filter((p) => !p.deleted).sort((a, b) => b.updatedAt - a.updatedAt);
    const newest = live[0];

    if (!newest) {
      const imported = book.lastPageReached === 0
        ? (await this.db.readingImports.where('bookId').equals(book.id).toArray())
          .filter((entry) => !entry.deleted && entry.kind === 'progress' && entry.sha256 === book.sha256 && entry.resumePage)
          .sort((a, b) => (b.sourceDate ?? b.updatedAt) - (a.sourceDate ?? a.updatedAt))[0]
        : undefined;
      const settings = book.format === 'epub' ? undefined : await this.db.settings.get('settings');
      return {
        place: { page: clampPage(imported?.resumePage ?? Math.max(1, book.lastPageReached), book), offset: 0 },
        zoom: 1,
        view: settings?.defaultView === 'reflow' ? 'reflow' : 'page',
        fromOtherDevice: false,
      };
    }

    const result: RestoredPosition = {
      place: { page: clampPage(newest.page, book), offset: newest.view === 'page' ? clampOffset(newest.offset) : 0 },
      zoom: newest.view === 'page' ? clampZoom(newest.zoom, 'page') : 1,
      view: 'page',
      fromOtherDevice: false,
      ...(newest.epub && { epub: newest.epub }),
    };

    const own = live.find((p) => p.deviceId === this.deviceId);
    if (newest.deviceId !== this.deviceId && own && own.page !== newest.page) {
      result.fromOtherDevice = true;
      result.previousLocal = { page: clampPage(own.page, book), offset: own.view === 'page' ? clampOffset(own.offset) : 0 };
    }
    return result;
  }

  /** Records the current place. Writes after 800 ms without a new change. */
  schedule(book: Book, p: PositionUpdate): void {
    if (this.pending && this.pending.bookId !== book.id) this.flushQuietly();

    this.pending = { bookId: book.id, ...p };

    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushQuietly(), SAVE_DELAY_MS);
  }

  /** Writes the pending place now. Resolves when every write so far has finished. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const snapshot = this.pending;
    this.pending = null;
    const run = this.writes.then(() => (snapshot ? this.write(snapshot) : undefined));
    this.writes = run.catch(() => undefined);
    return run;
  }

  /**
   * Records that a book was opened: lastOpenedAt, and to-read becomes reading. Writes the Book only,
   * never a Position, so merely opening a book cannot outrank real reading on another device.
   */
  markOpened(book: Book): Promise<void> {
    const run = this.writes.then(async () => {
      await this.repo.update<Book>('books', book.id, (current) => ({
        lastOpenedAt: this.clock.now(),
        ...(current.status === 'to-read' ? { status: 'reading' as const } : {}),
      }), { syncClass: 'readingState' });
    });
    this.writes = run.catch(() => undefined);
    return run;
  }

  /** A flush nobody awaits: a failed write is logged, never an unhandled rejection. */
  private flushQuietly(): void {
    this.flush().catch((err) => console.warn('Saving the reading position failed', err));
  }

  private async write(w: PendingWrite): Promise<void> {
    await this.repo.put<Position>('positions', {
      id: `${w.bookId}:${this.deviceId}`,
      bookId: w.bookId,
      page: w.page,
      offset: w.offset,
      zoom: w.zoom,
      view: w.view,
      ...(w.epub && { epub: w.epub }),
    });

    await this.repo.update<Book>('books', w.bookId, (book) => {
      const reached = book.format === 'epub' ? Math.min(book.pageCount, w.epubProgress ?? 0) : w.page;
      if (reached <= book.lastPageReached) return null;
      if (book.pageCount > 0) {
        const prevPct = (book.lastPageReached * 100) / book.pageCount;
        const nextPct = (reached * 100) / book.pageCount;
        const fmt = book.format === 'epub' ? 'epub' : 'pdf';
        for (const m of [25, 50, 100] as const) {
          if (prevPct < m && nextPct >= m) {
            readingMilestone(fmt, String(m) as ReadingMilestone);
          }
        }
      }
      return { lastPageReached: reached };
    }, { syncClass: 'readingState' });
  }
}
