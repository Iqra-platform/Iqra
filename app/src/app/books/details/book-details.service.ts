import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import type { Book, ID, ReadMark } from '../../core/models';
import { Repo } from '../../core/repo';
import { PositionService } from '../../reader/position.service';

export type BookDetailsView = 'menu' | 'details' | 'review' | 'stats';

type BookDetailsEdits = Pick<Book, 'title' | 'author' | 'status' | 'categoryIds' | 'subject'>
  & Partial<Pick<Book, 'progressMode' | 'pageMode' | 'pageCurl' | 'useDefaultCover'>>;

/** Opens and closes the book details sheet. The sheet is mounted once in AppComponent. */
@Injectable({ providedIn: 'root' })
export class BookDetailsService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly positionService = inject(PositionService);

  private readonly booksRec = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());
  private readonly openId = signal<ID | null>(null);
  private readonly view = signal<BookDetailsView>('menu');

  /** The book the details sheet shows, or null when it is closed. */
  readonly openBook: Signal<Book | null> = computed(() => {
    const id = this.openId();
    if (id === null) return null;
    return this.booksRec()?.find((b) => b.id === id) ?? null;
  });

  readonly openView = this.view.asReadonly();

  open(bookId: ID, view: BookDetailsView = 'menu'): void {
    this.view.set(view);
    this.openId.set(bookId);
  }

  saveReview(bookId: ID, edits: Pick<Book, 'rating' | 'review'>): Promise<Book | undefined> {
    return this.repo.update<Book>('books', bookId, () => edits);
  }

  setFavorite(bookId: ID, favorite: boolean): Promise<Book | undefined> {
    return this.repo.update<Book>('books', bookId, (book) => !!book.favorite === favorite ? null : { favorite });
  }

  /** Closes the sheet and discards any unsaved edits. */
  close(): void {
    this.openId.set(null);
  }

  /** Saves the details and, after confirmation, clears the progress for another read. */
  async save(bookId: ID, edits: BookDetailsEdits, resetConfirmed: boolean): Promise<Book | 'confirm' | undefined> {
    if (resetConfirmed) await this.positionService.flush();
    const { books, positions, readMarks } = this.db;
    return this.db.transaction('rw', books, positions, readMarks, async () => {
      const current = await books.get(bookId);
      if (!current || current.deleted) return undefined;
      const reset = current.status === 'finished' && edits.status !== 'finished';
      if (reset && !resetConfirmed) return 'confirm';
      if (reset) {
        for (const position of await positions.where('bookId').equals(bookId).toArray()) {
          if (!position.deleted) await this.repo.softDelete('positions', position.id);
        }
        for (const mark of await readMarks.where('bookId').equals(bookId).toArray()) {
          if (!mark.deleted && mark.read) await this.repo.update<ReadMark>('readMarks', mark.id, () => ({ read: false }));
        }
      }
      return this.repo.update<Book>('books', bookId, () => ({
        ...edits,
        ...(edits.status === 'finished' && current.status !== 'finished' ? { finishedAt: this.clock.now() } : {}),
        ...(reset ? { lastPageReached: 0, finishedAt: undefined } : {}),
      }));
    });
  }
}
