import { describe, expect, it } from 'vitest';
import type { Book, Category, ID, ReadingSession } from '../core/models';
import { categoriesRead, distribution, periodBooks, wholePercents } from './distribution';

const local = (y: number, month: number, d: number, h = 0) => new Date(y, month - 1, d, h).getTime();
const MIN = 60_000;
const NOV = { from: local(2026, 11, 1), to: local(2026, 12, 1) };

function session(over: Partial<ReadingSession> & { id: ID; bookId: ID; startedAt: number }): ReadingSession {
  return { updatedAt: 0, deviceId: 'device', endedAt: over.startedAt + 10 * MIN, activeMs: 10 * MIN, pagesRead: [], ...over };
}

function book(over: Partial<Book> & { id: ID }): Book {
  return {
    updatedAt: 0, deviceId: 'device', title: over.id, author: '', driveFileId: '', fileName: '', sizeBytes: 0, sha256: '', pageCount: 100,
    outline: [], language: 'en', direction: 'ltr', addedAt: 0, status: 'reading', categoryIds: [], tags: [], progressMode: 'last-page',
    pageMode: 'swipe', lastPageReached: 0, ...over,
  };
}

const cat = (id: ID, order: number): Category => ({ id, name: id, order, updatedAt: 0, deviceId: 'device' });

describe('periodBooks', () => {
  it('counts distinct books read in the range and books finished in it', () => {
    const books = [
      book({ id: 'a', status: 'finished', finishedAt: local(2026, 11, 20) }),
      book({ id: 'b' }),
      book({ id: 'c', status: 'finished', finishedAt: local(2026, 10, 30) }),
      book({ id: 'd', status: 'reading', finishedAt: local(2026, 11, 5) }), // reopened: no longer finished
    ];
    const sessions = [
      session({ id: '1', bookId: 'a', startedAt: local(2026, 11, 2, 9), pagesRead: [1] }),
      session({ id: '2', bookId: 'a', startedAt: local(2026, 11, 3, 9), pagesRead: [2] }),
      session({ id: '3', bookId: 'b', startedAt: local(2026, 11, 4, 9), pagesRead: [] }),
      session({ id: '4', bookId: 'c', startedAt: local(2026, 10, 31, 9), pagesRead: [3] }),
      session({ id: '5', bookId: 'd', startedAt: local(2026, 11, 4, 9), pagesRead: [], activeMs: 0 }),
      session({ id: '6', bookId: 'd', startedAt: local(2026, 11, 5, 9), pagesRead: [4], deleted: true }),
    ];
    expect(periodBooks(sessions, books, NOV)).toEqual({ read: 2, finished: 1 });
  });
});

describe('wholePercents', () => {
  it('adds up to 100', () => {
    expect(wholePercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholePercents([2, 1])).toEqual([67, 33]);
    expect(wholePercents([0, 0])).toEqual([0, 0]);
  });
});

describe('distribution', () => {
  const cats = [cat('fiqh', 0), cat('history', 1), cat('novels', 2), cat('poetry', 3), cat('science', 4)];
  const books = [
    book({ id: 'f1', categoryIds: ['fiqh'] }),
    book({ id: 'f2', categoryIds: ['fiqh', 'history'] }), // first live category by order: fiqh
    book({ id: 'h', categoryIds: ['history'] }),
    book({ id: 'n', categoryIds: ['novels'] }),
    book({ id: 'p', categoryIds: ['poetry'] }),
    book({ id: 's', categoryIds: ['science'] }),
    book({ id: 'u' }),
  ];
  const day = local(2026, 11, 10, 9);
  const sessions = [
    session({ id: '1', bookId: 'f1', startedAt: day, pagesRead: [1, 2, 3, 4], activeMs: 40 * MIN }),
    session({ id: '2', bookId: 'f1', startedAt: day + 1000, pagesRead: [4], activeMs: 5 * MIN }), // page 4 again the same day
    session({ id: '3', bookId: 'f2', startedAt: day, pagesRead: [1, 2], activeMs: 10 * MIN }),
    session({ id: '4', bookId: 'h', startedAt: day, pagesRead: [1, 2, 3], activeMs: 30 * MIN }),
    session({ id: '5', bookId: 'n', startedAt: day, pagesRead: [1, 2], activeMs: 20 * MIN }),
    session({ id: '6', bookId: 'p', startedAt: day, pagesRead: [1], activeMs: 5 * MIN }),
    session({ id: '7', bookId: 's', startedAt: day, pagesRead: [1], activeMs: 5 * MIN }),
    session({ id: '8', bookId: 'u', startedAt: local(2026, 10, 10), pagesRead: [1], activeMs: 5 * MIN }), // outside
  ];

  it('splits unique pages by first category, top three plus Other', () => {
    const slices = distribution(sessions, books, cats, NOV, 'pages', 'category');
    expect(slices.map((s) => [s.key, s.value, s.count])).toEqual([
      ['fiqh', 6, 1],
      ['history', 3, 1],
      ['novels', 2, 1],
      ['other', 2, 2],
    ]);
    expect(slices.reduce((a, s) => a + s.pct, 0)).toBe(100);
  });

  it('splits time by book', () => {
    const slices = distribution(sessions, books, cats, NOV, 'time', 'book');
    expect(slices.map((s) => [s.key, s.value / MIN])).toEqual([
      ['f1', 45],
      ['h', 30],
      ['n', 20],
      ['other', 20],
    ]);
  });

  it('shows every group as its own slice when Other is opened', () => {
    const slices = distribution(sessions, books, cats, NOV, 'time', 'book', undefined, Number.POSITIVE_INFINITY);
    expect(slices.map((s) => [s.key, s.value / MIN])).toEqual([
      ['f1', 45],
      ['h', 30],
      ['n', 20],
      ['f2', 10],
      ['p', 5],
      ['s', 5],
    ]);
    expect(slices.reduce((a, s) => a + s.pct, 0)).toBe(100);
  });

  it('splits by genre from each book subject, with no subject under null', () => {
    const withSubjects = books.map((b) => (b.id === 'f1' || b.id === 'h' ? { ...b, subject: 'history' as const } : b.id === 'n' ? { ...b, subject: 'literature' as const } : b));
    const slices = distribution(sessions, withSubjects, cats, NOV, 'pages', 'genre');
    expect(slices.map((s) => [s.key, s.value])).toEqual([
      ['history', 7],
      [null, 4],
      ['literature', 2],
    ]);
  });

  it('puts every book under a forced category, and uncategorized under null', () => {
    expect(distribution(sessions, books, cats, NOV, 'pages', 'category', 'history').map((s) => s.key)).toEqual(['history']);
    const only = distribution([session({ id: 'x', bookId: 'u', startedAt: day, pagesRead: [1] })], books, cats, NOV, 'pages', 'category');
    expect(only).toEqual([{ key: null, value: 1, pct: 100, count: 1 }]);
  });

  it('shows four groups without an Other slice', () => {
    const four = sessions.filter((s) => s.bookId !== 's');
    expect(distribution(four, books, cats, NOV, 'pages', 'category').map((s) => s.key)).toEqual(['fiqh', 'history', 'novels', 'poetry']);
  });

  it('lists the categories read', () => {
    expect([...categoriesRead(sessions, books, cats, NOV)].sort()).toEqual(['fiqh', 'history', 'novels', 'poetry', 'science']);
  });
});
