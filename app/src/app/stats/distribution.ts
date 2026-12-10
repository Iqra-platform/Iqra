import type { Book, Category, ID, ReadingSession } from '../core/models';
import type { Range } from './aggregate';
import { primaryCategory, type HeatMeasure } from './heatmap';
import { dayKey } from './week';

/** Genre uses each book's optional subject (books/subject/subjects.ts); books without one group as null. */
export type SplitBy = 'category' | 'book' | 'genre';

/** Sessions that count in `range`: live, finite numbers, started inside it. */
function inRange(sessions: readonly ReadingSession[], range: Range): ReadingSession[] {
  return sessions.filter(
    (s) =>
      !s.deleted &&
      Number.isFinite(s.startedAt) &&
      Number.isFinite(s.activeMs) &&
      s.activeMs >= 0 &&
      s.startedAt >= range.from &&
      s.startedAt < range.to,
  );
}

/**
 * Books read in `range`: distinct books with a session that recorded a page or time there, and how many of `books`
 * were finished in it (status finished, `finishedAt` inside the range). Pass the filtered sessions and books.
 */
export function periodBooks(sessions: readonly ReadingSession[], books: readonly Book[], range: Range): { read: number; finished: number } {
  const read = new Set<ID>();
  for (const s of inRange(sessions, range)) {
    if (s.pagesRead.length > 0 || s.activeMs > 0) read.add(s.bookId);
  }
  const finished = books.filter(
    (b) => !b.deleted && b.status === 'finished' && Number.isFinite(b.finishedAt) && b.finishedAt! >= range.from && b.finishedAt! < range.to,
  ).length;
  return { read: read.size, finished };
}

export interface Slice {
  /** A category id, a book id, a subject id, null for uncategorized or no subject, or 'other' for the remainder. */
  key: ID | null | 'other';
  /** Unique pages or milliseconds. */
  value: number;
  /** Whole percent; the shares of a split add up to 100. */
  pct: number;
  /** How many groups the remainder holds; 1 for a plain slice. */
  count: number;
  /** The remainder's groups, largest first, with their whole percent of the total (only on 'other'). */
  members?: { key: ID | null; value: number; pct: number }[];
}

/** The most slices a split shows: with more groups, the top ones plus "Other". */
export const MAX_SLICES = 4;

/** Whole percentages that add up to exactly 100 (largest remainder). */
export function wholePercents(values: readonly number[]): number[] {
  const total = values.reduce((a, v) => a + v, 0);
  if (!(total > 0)) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/** Categories read in `range`, by the same rule as the split: each book's first live category, null for none. */
export function categoriesRead(
  sessions: readonly ReadingSession[],
  books: readonly Book[],
  categories: readonly Category[],
  range: Range,
): Set<ID | null> {
  const byId = new Map(books.map((b) => [b.id, b]));
  const out = new Set<ID | null>();
  for (const s of inRange(sessions, range)) {
    const book = byId.get(s.bookId);
    if (book) out.add(primaryCategory(book, categories));
  }
  return out;
}

/**
 * How the reading in `range` splits by category, book or genre (subject), largest first. Pages are unique (book, page, day), as in
 * the totals; time is active milliseconds. A book counts under its first live category; `forcedCategory` (an active
 * category filter) puts every book under that one. More than MAX_SLICES groups become the top ones plus "Other".
 */
export function distribution(
  sessions: readonly ReadingSession[],
  books: readonly Book[],
  categories: readonly Category[],
  range: Range,
  measure: HeatMeasure,
  by: SplitBy,
  forcedCategory?: ID,
): Slice[] {
  const byId = new Map(books.map((b) => [b.id, b]));
  const order = new Map(categories.map((c) => [c.id, c.order]));
  const groups = new Map<ID | null, { ms: number; pages: Set<string> }>();
  for (const s of inRange(sessions, range)) {
    const book = byId.get(s.bookId);
    if (!book) continue;
    const key = by === 'book' ? s.bookId : by === 'genre' ? (book.subject ?? null) : (forcedCategory ?? primaryCategory(book, categories));
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { ms: 0, pages: new Set() }));
    g.ms += s.activeMs;
    const day = dayKey(s.startedAt);
    for (const page of s.pagesRead) g.pages.add(`${s.bookId}:${page}:${day}`);
  }
  const rank = (id: ID | null) => (id === null ? Number.POSITIVE_INFINITY : (order.get(id) ?? Number.POSITIVE_INFINITY));
  const sorted = [...groups.entries()]
    .map(([key, g]) => ({ key, value: measure === 'pages' ? g.pages.size : g.ms }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value || (by === 'category' ? rank(a.key) - rank(b.key) : 0) || String(a.key).localeCompare(String(b.key)));
  const head = sorted.length > MAX_SLICES ? sorted.slice(0, MAX_SLICES - 1) : sorted;
  const rest = sorted.slice(head.length);
  const slices: Omit<Slice, 'pct'>[] = head.map((g) => ({ ...g, count: 1 }));
  if (rest.length > 0) {
    const total = sorted.reduce((a, g) => a + g.value, 0);
    const members = rest.map((g) => ({ ...g, pct: Math.round((g.value / total) * 100) }));
    slices.push({ key: 'other', value: rest.reduce((a, g) => a + g.value, 0), count: rest.length, members });
  }
  const pcts = wholePercents(slices.map((s) => s.value));
  return slices.map((s, i) => ({ ...s, pct: pcts[i] }));
}
