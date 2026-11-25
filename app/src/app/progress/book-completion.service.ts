import { Injectable, inject } from '@angular/core';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import type { Book } from '../core/models';
import { Repo } from '../core/repo';

@Injectable({ providedIn: 'root' })
export class BookCompletionService {
  private readonly repo = inject(Repo);
  private readonly db = inject(DB);
  private readonly clock = inject(CLOCK);
  private readonly finishing = new Map<string, Promise<Book | undefined>>();

  finish(book: Book, reached = book.lastPageReached, markedPages = 0): Promise<Book | undefined> {
    const progress = book.progressMode === 'marked' ? markedPages : reached;
    if (book.status === 'finished' || book.pageCount < 1 || !(progress >= book.pageCount)) return Promise.resolve(undefined);
    const pending = this.finishing.get(book.id);
    if (pending) return pending;
    const { books, readMarks } = this.db;
    const write = this.db.transaction('rw', books, readMarks, async () => {
      const current = await books.get(book.id);
      if (!current || current.deleted || current.status === 'finished' ||
          current.progressMode !== book.progressMode || current.pageCount < 1 || progress < current.pageCount) return undefined;
      if (current.progressMode === 'marked') {
        const marks = await readMarks.where('bookId').equals(book.id).toArray();
        const pages = new Set(marks.filter((m) => !m.deleted && m.read && Number.isInteger(m.page) &&
          m.page >= 1 && m.page <= current.pageCount).map((m) => m.page));
        if (pages.size < current.pageCount) return undefined;
      }
      return this.repo.update<Book>('books', book.id, () => ({
        status: 'finished',
        finishedAt: this.clock.now(),
        ...(current.progressMode === 'last-page' && reached > current.lastPageReached
          ? { lastPageReached: Math.min(reached, current.pageCount) }
          : {}),
      }));
    }).finally(() => this.finishing.delete(book.id));
    this.finishing.set(book.id, write);
    return write;
  }
}
