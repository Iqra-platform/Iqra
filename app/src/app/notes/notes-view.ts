import { getDevicePref, setDevicePref } from '../core/device-prefs';

/** How Notes lists its cards: one newest-first stream, or a section per book. */
export type NotesView = 'stream' | 'book';
export type NotesSort = 'newest' | 'oldest' | 'edited' | 'book';
export const NOTES_VIEWS: readonly NotesView[] = ['stream', 'book'];
export const NOTES_SORTS: readonly NotesSort[] = ['newest', 'oldest', 'edited', 'book'];

/** Renamed when By book became the default, so earlier saved choices reset to it. */
const VIEW_KEY = 'notes.layout';
const SORT_KEY = 'notes.sort';
export const NOTES_TIP_PREF = 'notes.tipSeen';
const TIP_KEY = NOTES_TIP_PREF;

export function savedNotesView(): NotesView {
  const v = getDevicePref<string>(VIEW_KEY, 'book');
  return NOTES_VIEWS.includes(v as NotesView) ? (v as NotesView) : 'book';
}
export function saveNotesView(v: NotesView): void {
  setDevicePref(VIEW_KEY, v);
}
export function savedNotesSort(): NotesSort {
  const v = getDevicePref<string>(SORT_KEY, 'newest');
  return NOTES_SORTS.includes(v as NotesSort) ? (v as NotesSort) : 'newest';
}
export function saveNotesSort(s: NotesSort): void {
  setDevicePref(SORT_KEY, s);
}
export function notesTipSeen(): boolean {
  return getDevicePref(TIP_KEY, false);
}
export function markNotesTipSeen(): void {
  setDevicePref(TIP_KEY, true);
}

/** The fields sorting needs. */
export interface SortableNote {
  a: { id: string; createdAt: number; updatedAt: number; page?: number };
  book: { id: string; title: string };
}

export interface BookGroup<T extends SortableNote> {
  book: T['book'];
  items: T[];
}

const byTitle = (x: SortableNote, y: SortableNote) => x.book.title.localeCompare(y.book.title);
const byPage = (x: SortableNote, y: SortableNote) => (x.a.page ?? 0) - (y.a.page ?? 0) || x.a.createdAt - y.a.createdAt;

/** A sorted copy of `rows`. Ties fall back to the newest first, so the order is stable between renders. */
export function sortNotes<T extends SortableNote>(rows: readonly T[], sort: NotesSort): T[] {
  const newest = (x: T, y: T) => y.a.createdAt - x.a.createdAt || x.a.id.localeCompare(y.a.id);
  const compare: Record<NotesSort, (x: T, y: T) => number> = {
    newest,
    oldest: (x, y) => -newest(x, y),
    edited: (x, y) => y.a.updatedAt - x.a.updatedAt || newest(x, y),
    book: (x, y) => byTitle(x, y) || x.book.id.localeCompare(y.book.id) || byPage(x, y),
  };
  return [...rows].sort(compare[sort]);
}

/**
 * One group per book. Inside a book the cards are always in page order; `sort` orders the books: by their newest or
 * oldest card, their latest edit, or their title.
 */
export function groupNotesByBook<T extends SortableNote>(rows: readonly T[], sort: NotesSort): BookGroup<T>[] {
  const groups = new Map<string, BookGroup<T>>();
  for (const row of rows) {
    const group = groups.get(row.book.id) ?? { book: row.book, items: [] as T[] };
    group.items.push(row);
    groups.set(row.book.id, group);
  }
  const list = [...groups.values()];
  for (const g of list) g.items.sort(byPage);
  const max = (g: BookGroup<T>, f: (r: T) => number) => Math.max(...g.items.map(f));
  const min = (g: BookGroup<T>, f: (r: T) => number) => Math.min(...g.items.map(f));
  const compare: Record<NotesSort, (x: BookGroup<T>, y: BookGroup<T>) => number> = {
    newest: (x, y) => max(y, (r) => r.a.createdAt) - max(x, (r) => r.a.createdAt),
    oldest: (x, y) => min(x, (r) => r.a.createdAt) - min(y, (r) => r.a.createdAt),
    edited: (x, y) => max(y, (r) => r.a.updatedAt) - max(x, (r) => r.a.updatedAt),
    book: () => 0,
  };
  return list.sort((x, y) => compare[sort](x, y) || x.book.title.localeCompare(y.book.title) || x.book.id.localeCompare(y.book.id));
}
