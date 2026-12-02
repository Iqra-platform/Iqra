import { describe, expect, it } from 'vitest';
import type { Annotation, Book, Goal, ReadingSession, ReviewItem } from '../core/models';
import { activeTimeSteps, crossings, evaluateSpecials, evaluateTrack, readingDays, type BadgeInput } from './badge-rules';

const DAY = 864e5;
const T0 = new Date(2026, 0, 5, 12).getTime(); // a Monday noon, local time
const at = (day: number, hour = 12) => {
  const d = new Date(T0 + day * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};

const book = (id: string, over: Partial<Book> = {}): Book =>
  ({ id, updatedAt: 0, deviceId: 'd', status: 'finished', finishedAt: at(0), pageCount: 200, format: 'pdf', categoryIds: [], ...over }) as Book;
const session = (start: number, minutes: number, over: Partial<ReadingSession> = {}): ReadingSession =>
  ({ id: `s${start}`, updatedAt: 0, deviceId: 'd', bookId: 'b', startedAt: start, endedAt: start + minutes * 60_000, activeMs: minutes * 60_000, pagesRead: [], ...over }) as ReadingSession;
const note = (type: Annotation['type'], createdAt: number): Annotation =>
  ({ id: `${type}${createdAt}`, updatedAt: 0, deviceId: 'd', bookId: 'b', type, tags: [], createdAt }) as Annotation;
const reviewItem = (days: string[]): ReviewItem => ({ id: 'r', updatedAt: 0, deviceId: 'd', reviewDays: days }) as ReviewItem;

const input = (over: Partial<BadgeInput> = {}): BadgeInput => ({
  books: [], sessions: [], annotations: [], goals: [], review: [], weekStartsOn: 6, now: at(400), ...over,
});

describe('crossings', () => {
  it('records when the running total first reaches each threshold', () => {
    const r = crossings([{ at: 3, delta: 2 }, { at: 1, delta: 1 }, { at: 5, delta: 4 }], [1, 3, 10]);
    expect(r.value).toBe(7);
    expect(r.earnedAt).toEqual([1, 3, undefined]);
  });
});

describe('library', () => {
  it('counts finished books, ignoring deleted and unfinished ones', () => {
    const r = evaluateTrack('library', input({
      books: [book('a', { finishedAt: at(1) }), book('b', { status: 'reading' }), book('c', { deleted: true })],
    }));
    expect(r.value).toBe(1);
    expect(r.level).toBe(1);
    expect(r.earnedAt[0]).toBe(at(1));
  });
});

describe('subject tracks', () => {
  const books = [
    book('1', { subject: 'history', finishedAt: at(1) }),
    book('2', { subject: 'history', finishedAt: at(2) }),
    book('3', { subject: 'science', finishedAt: at(3) }),
    book('4', { subject: 'other', finishedAt: at(4) }),
    book('5', { finishedAt: at(5) }),
  ];

  it('Broad-Minded counts distinct subjects, never Other', () => {
    const r = evaluateTrack('horizons', input({ books }));
    expect(r.value).toBe(2);
    expect(r.earnedAt[0]).toBe(at(3));
  });

  it('Specialist counts the most books in one subject', () => {
    const r = evaluateTrack('specialist', input({ books }));
    expect(r.value).toBe(2);
    expect(r.earnedAt[0]).toBe(at(2));
  });
});

describe('researcher', () => {
  it('weighs highlights 1, notes 3 and summaries 10', () => {
    const r = evaluateTrack('researcher', input({
      annotations: [note('highlight', at(1)), note('note', at(2)), note('summary', at(3)), note('bookmark', at(4))],
    }));
    expect(r.value).toBe(14);
    expect(r.earnedAt[0]).toBe(at(3));
  });
});

describe('reading days and time', () => {
  it('needs five minutes or three pages for a reading day', () => {
    const days = readingDays([
      session(at(1), 6),
      session(at(2), 2),
      session(at(3), 1, { pagesRead: [1, 2, 3] }),
      session(at(4), 1, { pagesRead: [1] }),
    ]);
    expect(days.length).toBe(2);
  });

  it('counts overlapping sessions from two devices once', () => {
    const steps = activeTimeSteps([session(at(1), 60), session(at(1), 60, { id: 'other', deviceId: 'e' })]);
    expect(steps.reduce((s, x) => s + x.delta, 0)).toBeCloseTo(1);
  });

  it('reaches the first hour level after an hour of reading', () => {
    const r = evaluateTrack('hours', input({ sessions: [session(at(1), 30), session(at(2), 30)] }));
    expect(r.level).toBe(1);
  });
});

describe('perseverance', () => {
  it('counts finished PDFs of 500 pages or more, not EPUB spine counts', () => {
    const r = evaluateTrack('perseverance', input({
      books: [book('a', { pageCount: 500 }), book('b', { pageCount: 900, format: 'epub' }), book('c', { pageCount: 499 })],
    }));
    expect(r.value).toBe(1);
  });
});

describe('review', () => {
  it('counts distinct review days across items', () => {
    const r = evaluateTrack('review', input({ review: [reviewItem(['2026-01-01', '2026-01-02']), { ...reviewItem(['2026-01-02', '2026-01-03']), id: 'r2' }] }));
    expect(r.value).toBe(3);
    expect(r.level).toBe(1);
  });
});

describe('goals', () => {
  it('counts each achieved period once from the goal creation', () => {
    const goal = { id: 'g', updatedAt: at(10), deviceId: 'd', categoryId: null, measure: 'time', target: 10, period: 'day', createdAt: at(0, 0) } as Goal;
    const sessions = [session(at(1), 15), session(at(1, 18), 15), session(at(2), 5), session(at(3), 12)];
    const r = evaluateTrack('goals', input({ goals: [goal], sessions, books: [book('b', { status: 'reading' })], now: at(5) }));
    expect(r.value).toBe(2);
  });
});

describe('specials', () => {
  it('earns Dawn and Night after 25 minutes in their hours on 20 different days', () => {
    // Nights: 15 + 15 minutes add up to a counted night; the 20th night completes at 23:15.
    const nights = Array.from({ length: 20 }, (_, d) => [session(at(d, 21), 15, { id: `n${d}a` }), session(at(d, 23), 15, { id: `n${d}b` })]).flat();
    // Dawns: 19 full days, plus short and out-of-hours reading that never counts.
    const dawns = Array.from({ length: 19 }, (_, d) => session(at(d, 5), 30, { id: `d${d}` }));
    const extra = [session(at(30, 3), 40, { id: 'too-early' }), session(at(31, 5), 20, { id: 'too-short' })];
    const r = evaluateSpecials(input({ sessions: [...nights, ...dawns, ...extra] }), []);
    expect(r.find((s) => s.id === 'night')?.earnedAt).toBe(at(19, 23) + 15 * 60_000);
    expect(r.find((s) => s.id === 'dawn')?.earnedAt).toBeUndefined();
  });

  it('earns Fresh Start after a two-week break and three days back', () => {
    const sessions = [session(at(0), 10), session(at(20), 10), session(at(21), 10), session(at(23), 10)];
    const r = evaluateSpecials(input({ sessions }), []);
    expect(r.find((s) => s.id === 'fresh-start')?.earnedAt).toBe(at(23, 0));
  });

  it('earns Thousand-Page Summit for a finished 1000-page PDF', () => {
    const r = evaluateSpecials(input({ books: [book('a', { pageCount: 1000 })] }), []);
    expect(r.find((s) => s.id === 'thousand')?.earnedAt).toBe(at(0));
  });

  it('earns Active Reader when reading, a note, a summary and a review fall in one week', () => {
    const d = new Date(at(3));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const r = evaluateSpecials(input({
      sessions: [session(at(1), 10)],
      annotations: [note('note', at(2)), note('summary', at(4))],
      review: [reviewItem([key])],
    }), []);
    expect(r.find((s) => s.id === 'active')?.earnedAt).toBe(at(4));
  });
});
