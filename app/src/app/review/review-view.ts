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

/** One day of the 7-day forecast: its start (local midnight) and how many cards fall due that day. */
export interface ForecastDay {
  start: number;
  count: number;
}

/**
 * Cards due on each of the next `days` days, today first. Today also holds every overdue card, so the first bar
 * matches the due count. Derived from the saved SRS due dates only.
 */
export function dueForecast(items: readonly Pick<ReviewItem, 'srs'>[], now: number, days = 7): ForecastDay[] {
  const starts: number[] = [];
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i <= days; i++) {
    starts.push(d.getTime());
    d.setDate(d.getDate() + 1);
  }
  const counts = new Array<number>(days).fill(0);
  for (const item of items) {
    const due = item.srs.due;
    if (due < starts[1]) {
      counts[0]++;
      continue;
    }
    for (let i = 1; i < days; i++) {
      if (due >= starts[i] && due < starts[i + 1]) {
        counts[i]++;
        break;
      }
    }
  }
  return counts.map((count, i) => ({ start: starts[i], count }));
}

/** About how long the due cards take, at roughly 20 seconds a card; at least a minute when any are due. */
export function minutesFor(dueCount: number): number {
  return dueCount > 0 ? Math.max(1, Math.round((dueCount * 20) / 60)) : 0;
}

/** Calendar days from today to `due`: negative when overdue, 0 today. */
export function dueDayOffset(due: number, now: number): number {
  const a = new Date(now);
  a.setHours(0, 0, 0, 0);
  const b = new Date(due);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/**
 * Splits grouped rows into the slice to show: up to `limit` rows in order, skipping groups that are collapsed.
 * `hidden` is how many rows of the shown groups are left for "Show more".
 */
export function pageGroups<T>(
  groups: readonly { bucket: DueBucket; items: T[] }[],
  limit: number,
  collapsed: ReadonlySet<DueBucket>,
): { groups: { bucket: DueBucket; total: number; items: T[]; collapsed: boolean }[]; hidden: number } {
  let left = limit;
  let hidden = 0;
  const out = groups.map((g) => {
    const isCollapsed = collapsed.has(g.bucket);
    const take = isCollapsed ? 0 : Math.min(left, g.items.length);
    if (!isCollapsed) {
      left -= take;
      hidden += g.items.length - take;
    }
    return { bucket: g.bucket, total: g.items.length, items: g.items.slice(0, take), collapsed: isCollapsed };
  });
  return { groups: out, hidden };
}
