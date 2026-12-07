import { Injectable, computed, inject, signal } from '@angular/core';
import type { Book, BookSubject } from '../../core/models';
import { Repo } from '../../core/repo';
import { isSubject } from './subjects';

/** Offers a one-tap subject choice once a book is finished. Skipping never asks again for that book in this run. */
@Injectable({ providedIn: 'root' })
export class SubjectPromptService {
  private readonly repo = inject(Repo);
  private readonly asked = new Set<string>();
  private readonly queue = signal<Book[]>([]);

  /** The finished book waiting for a subject, or null. */
  readonly book = computed(() => this.queue()[0] ?? null);

  /** Opens the prompt for a finished book that has no subject yet. */
  ask(book: Book): void {
    if (book.deleted || book.status !== 'finished' || isSubject(book.subject) || this.asked.has(book.id)) return;
    this.asked.add(book.id);
    this.queue.update((q) => [...q, book]);
  }

  /** Asks about each of these finished books in turn, including ones skipped earlier. */
  askAll(books: Book[]): void {
    for (const book of books) this.asked.delete(book.id);
    for (const book of books) this.ask(book);
  }

  async choose(subject: BookSubject): Promise<void> {
    const book = this.book();
    this.queue.update((q) => q.slice(1));
    if (!book) return;
    await this.repo.update<Book>('books', book.id, (current) => (isSubject(current.subject) ? null : { subject }));
  }

  /** Skips this book and moves to the next one waiting, if any. */
  skip(): void {
    this.queue.update((q) => q.slice(1));
  }

  /** Closes the prompt without asking about the remaining books. */
  dismiss(): void {
    this.queue.set([]);
  }
}
