import { Injectable, inject, signal } from '@angular/core';
import type { Book, BookSubject } from '../../core/models';
import { Repo } from '../../core/repo';
import { isSubject } from './subjects';

/** Offers a one-tap subject choice once a book is finished. Skipping never asks again for that book in this run. */
@Injectable({ providedIn: 'root' })
export class SubjectPromptService {
  private readonly repo = inject(Repo);
  private readonly asked = new Set<string>();
  private readonly pending = signal<Book | null>(null);

  /** The finished book waiting for a subject, or null. */
  readonly book = this.pending.asReadonly();

  /** Opens the prompt for a finished book that has no subject yet. */
  ask(book: Book): void {
    if (book.deleted || book.status !== 'finished' || isSubject(book.subject) || this.asked.has(book.id)) return;
    this.asked.add(book.id);
    this.pending.set(book);
  }

  async choose(subject: BookSubject): Promise<void> {
    const book = this.pending();
    this.pending.set(null);
    if (!book) return;
    await this.repo.update<Book>('books', book.id, (current) => (isSubject(current.subject) ? null : { subject }));
  }

  skip(): void {
    this.pending.set(null);
  }
}
