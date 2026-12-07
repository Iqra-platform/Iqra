import { featureUsed, operationFailed, operationStarted, networkReason } from '../analytics/events';
import { annotationQuote } from '../annotations/annotation-quote';
import { Injectable, Injector, Signal, computed, inject, runInInjectionContext, signal } from '@angular/core';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { newId } from '../core/ids';
import type { Annotation, ID, ReviewItem, ReviewLang } from '../core/models';
import { Repo } from '../core/repo';
import { dayKey } from '../stats/week';
import { detectLang, grade, kindFor, newSrs, normalizeSelection, type Grade } from './review-logic';

export interface NewReviewItem {
  text: string;
  translation: string;
  sourceLang: ReviewLang;
  bookId: ID;
  page: number;
  context: string;
}

const TICK_MS = 60_000;

/** The only writer of the language notebook. All writes go through Repo so they sync; deleting is a soft delete. */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly repo = inject(Repo);
  private readonly db = inject(DB);
  private readonly clock = inject(CLOCK);
  private readonly injector = inject(Injector);
  private readonly now = signal(this.clock.now());
  private everything?: Signal<ReviewItem[] | undefined>;
  private ticker?: ReturnType<typeof setInterval>;

  /** Live items, not deleted, newest first. Undefined until the first read. */
  items(): Signal<ReviewItem[] | undefined> {
    this.everything ??= runInInjectionContext(this.injector, () =>
      this.repo.live(async () => (await this.db.review.filter((r) => !r.deleted).toArray()).sort((a, b) => b.createdAt - a.createdAt)),
    );
    return this.everything;
  }

  /** How many items are due now. Follows the clock once a minute. */
  dueCount(): Signal<number> {
    const items = this.items();
    this.ticker ??= setInterval(() => this.now.set(this.clock.now()), TICK_MS);
    return computed(() => {
      const now = Math.max(this.now(), this.clock.now());
      return (items() ?? []).filter((r) => r.srs.due <= now).length;
    });
  }

  /**
   * Saves an item. The same text from the same book is kept once: saving it again refreshes the translation
   * and context but keeps the schedule. Returns the stored item and whether it already existed.
   */
  async add(input: NewReviewItem): Promise<{ item: ReviewItem; existed: boolean }> {
    return this.saveReview(() => this.addTranslation(input));
  }

  private async addTranslation(input: NewReviewItem): Promise<{ item: ReviewItem; existed: boolean }> {
    const text = normalizeSelection(input.text);
    const key = text.toLowerCase();
    const same = (await this.db.review.where('bookId').equals(input.bookId).toArray()).find(
      (r) => !r.deleted && r.annotationId === undefined && r.text.toLowerCase() === key,
    );
    const now = this.clock.now();
    if (same) {
      const item = await this.repo.put<ReviewItem>('review', { ...same, translation: input.translation, context: input.context || same.context, page: input.page });
      return { item, existed: true };
    }
    const item = await this.repo.put<ReviewItem>('review', {
      id: newId(),
      text,
      translation: input.translation,
      kind: kindFor(text),
      sourceLang: input.sourceLang,
      bookId: input.bookId,
      page: input.page,
      context: input.context,
      srs: newSrs(now),
      createdAt: now,
    });
    return { item, existed: false };
  }

  /** The ids of the highlights and notes that are in Review. */
  annotationIds(): Signal<ReadonlySet<ID>> {
    const items = this.items();
    return computed(() => new Set((items() ?? []).flatMap((r) => (r.annotationId ? [r.annotationId] : []))));
  }

  /**
   * Adds a highlight or note to Review, linked to the annotation. One annotation is one item: adding it again
   * changes nothing and reports whether it existed. Areas keep their page rectangle for a PDF preview.
   */
  async addAnnotation(a: Annotation): Promise<{ item: ReviewItem; existed: boolean } | undefined> {
    return this.saveReview(() => this.addFromAnnotation(a));
  }

  private async addFromAnnotation(a: Annotation): Promise<{ item: ReviewItem; existed: boolean } | undefined> {
    const area = a.type === 'area' ? a.rect : undefined;
    const textAnchor = a.type === 'highlight' || a.type === 'note' ? a.text : undefined;
    const page = a.page ?? textAnchor?.page;
    const epubQuote = (a.type === 'highlight' || a.type === 'note') && a.epub && 'quote' in a.epub;
    if ((!area && !textAnchor && !epubQuote) || page === undefined) return undefined;
    const same = (await this.db.review.where('bookId').equals(a.bookId).toArray()).find((r) => !r.deleted && r.annotationId === a.id);
    if (same) return { item: same, existed: true };
    const now = this.clock.now();
    const text = normalizeSelection(area ? '' : annotationQuote(a));
    const note = a.type === 'note' || area ? (a.body ?? '').trim() : '';
    const item = await this.repo.put<ReviewItem>('review', {
      id: newId(),
      text,
      translation: '',
      kind: a.type === 'note' ? 'note' : 'highlight',
      ...(area ? { area } : {}),
      sourceLang: detectLang(text),
      bookId: a.bookId,
      page,
      context: '',
      ...(note ? { note } : {}),
      tags: a.tags,
      annotationId: a.id,
      srs: newSrs(now),
      createdAt: now,
    });
    return { item, existed: false };
  }

  private async saveReview<T extends { existed: boolean } | undefined>(save: () => Promise<T>): Promise<T> {
    operationStarted('review');
    try {
      const result = await save();
      if (result && !result.existed) featureUsed('review', 'save');
      else if (!result) operationFailed('review', 'unsupported');
      return result;
    } catch (error) {
      operationFailed('review', networkReason(error));
      throw error;
    }
  }

  update(id: ID, patch: Partial<Pick<ReviewItem, 'text' | 'translation' | 'note' | 'question' | 'context' | 'tags'>>): Promise<ReviewItem | undefined> {
    return this.repo.update<ReviewItem>('review', id, (cur) => ({
      ...patch,
      // A highlight or note keeps its kind when its text is edited; a word, phrase or sentence is re-sized by length.
      ...(patch.text !== undefined
        ? { text: normalizeSelection(patch.text), ...(cur.annotationId ? {} : { kind: kindFor(patch.text) }) }
        : {}),
    }));
  }

  /** Linked cards edit the source annotation's tags, so Notes and Review stay in sync. */
  async updateTags(item: ReviewItem, tags: string[]): Promise<void> {
    if (item.annotationId) {
      const linked = await this.repo.update<Annotation>('annotations', item.annotationId, (a) =>
        a.bookId === item.bookId ? { tags } : null);
      if (linked) return;
    }
    await this.update(item.id, { tags });
  }

  /** Soft-deletes; returns the item as it was so the delete can be undone. */
  async remove(id: ID): Promise<ReviewItem | undefined> {
    const existing = await this.db.review.get(id);
    if (!existing || existing.deleted) return undefined;
    await this.repo.softDelete('review', id);
    return existing;
  }

  async restore(rec: ReviewItem): Promise<void> {
    const { deleted: _deleted, ...live } = rec;
    await this.repo.put<ReviewItem>('review', live);
  }

  /** Records a practice grade and reschedules the item. */
  gradeItem(id: ID, g: Grade): Promise<ReviewItem | undefined> {
    const now = this.clock.now();
    const today = dayKey(now);
    return this.repo.update<ReviewItem>('review', id, (cur) => ({
      srs: grade(cur.srs, g, now),
      ...(cur.reviewDays?.includes(today) ? {} : { reviewDays: [...(cur.reviewDays ?? []), today] }),
    }));
  }
}
