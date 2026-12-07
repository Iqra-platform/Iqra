import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { ReviewItem } from '../core/models';
import { isWholeCard } from './review-logic';

export const REVIEW_TIP_PREF = 'review.tipSeen';

export const reviewTipSeen = (): boolean => getDevicePref(REVIEW_TIP_PREF, false);
export const markReviewTipSeen = (): void => setDevicePref(REVIEW_TIP_PREF, true);

/** Where a card sits in the list: due before today, due now, or not due yet. */
export type DueBucket = 'overdue' | 'now' | 'later';
export const DUE_BUCKETS: readonly DueBucket[] = ['overdue', 'now', 'later'];

type Sortable = Pick<ReviewItem, 'id' | 'srs'>;

/** Cards by due date, in Overdue, Due now and Later sections; empty sections are left out. */
export function groupByDue<T extends Sortable>(items: readonly T[], now: number): { bucket: DueBucket; items: T[] }[] {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const sorted = [...items].sort((a, b) => a.srs.due - b.srs.due || a.id.localeCompare(b.id));
  const bucketOf = (item: T): DueBucket => (item.srs.due > now ? 'later' : item.srs.due < today ? 'overdue' : 'now');
  return DUE_BUCKETS
    .map((bucket) => ({ bucket, items: sorted.filter((item) => bucketOf(item) === bucket) }))
    .filter((group) => group.items.length > 0);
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
