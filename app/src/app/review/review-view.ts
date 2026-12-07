import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { ReviewItem } from '../core/models';
import { isWholeCard } from './review-logic';

/** How Review lists its cards: one list, or a section per book. */
export type ReviewView = 'list' | 'book';
export type ReviewSort = 'due' | 'newest' | 'hardest' | 'easiest' | 'book';
export const REVIEW_VIEWS: readonly ReviewView[] = ['list', 'book'];
export const REVIEW_SORTS: readonly ReviewSort[] = ['due', 'newest', 'hardest', 'easiest', 'book'];
export const REVIEW_TIP_PREF = 'review.tipSeen';

const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  const v = getDevicePref<string>(key, fallback);
  return allowed.includes(v as T) ? (v as T) : fallback;
};
export const savedReviewView = (): ReviewView => pick('review.view', REVIEW_VIEWS, 'list');
export const savedReviewSort = (): ReviewSort => pick('review.sort', REVIEW_SORTS, 'due');
export const saveReviewView = (v: ReviewView): void => setDevicePref('review.view', v);
export const saveReviewSort = (s: ReviewSort): void => setDevicePref('review.sort', s);
export const reviewTipSeen = (): boolean => getDevicePref(REVIEW_TIP_PREF, false);
export const markReviewTipSeen = (): void => setDevicePref(REVIEW_TIP_PREF, true);

type Sortable = Pick<ReviewItem, 'id' | 'bookId' | 'page' | 'createdAt' | 'srs'>;

/** How hard a card has been: more lapses first, then the lower ease. */
const difficulty = (a: Sortable, b: Sortable) => b.srs.lapses - a.srs.lapses || a.srs.ease - b.srs.ease;

/** A sorted copy. `titleOf` names a book for the Book order. Ties fall back to the due date, then the id. */
export function sortReview<T extends Sortable>(items: readonly T[], sort: ReviewSort, titleOf: (bookId: string) => string): T[] {
  const due = (a: T, b: T) => a.srs.due - b.srs.due || a.id.localeCompare(b.id);
  const compare: Record<ReviewSort, (a: T, b: T) => number> = {
    due,
    newest: (a, b) => b.createdAt - a.createdAt || due(a, b),
    hardest: (a, b) => difficulty(a, b) || due(a, b),
    easiest: (a, b) => -difficulty(a, b) || due(a, b),
    book: (a, b) => titleOf(a.bookId).localeCompare(titleOf(b.bookId)) || a.bookId.localeCompare(b.bookId) || a.page - b.page || due(a, b),
  };
  return [...items].sort(compare[sort]);
}

/** One section per book, by title. Inside a book the cards keep the order they arrive in. */
export function groupReviewByBook<T extends Sortable>(items: readonly T[], titleOf: (bookId: string) => string): { bookId: string; title: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(item.bookId, [...(groups.get(item.bookId) ?? []), item]);
  return [...groups.entries()]
    .map(([bookId, list]) => ({ bookId, title: titleOf(bookId), items: list }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.bookId.localeCompare(b.bookId));
}

/**
 * Words and sentences are asked in both directions: from the saved text on even repetitions and from the translation on
 * odd ones, so a card that is going well alternates. Cards without a translation, highlights and notes keep one side.
 */
export function askReversed(item: Pick<ReviewItem, 'kind' | 'translation' | 'srs'>): boolean {
  return !isWholeCard(item) && item.translation.trim() !== '' && item.srs.reps % 2 === 1;
}

/** The question a highlight or note asks first in practice, or '' to show it whole. */
export function questionOf(item: Pick<ReviewItem, 'kind' | 'question'>): string {
  return isWholeCard(item) ? (item.question ?? '').trim() : '';
}
