import { describe, expect, it } from 'vitest';
import type { Book, Goal, ReadingSession } from '../core/models';
import { goalHistory, goalPace, goalSentence, periodEndText, quickTargets, suggestTarget } from './goal-insight';
import { goalRange } from './goal-period';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const book = { id: 'b', updatedAt: 0, deviceId: 'd', categoryIds: [] } as unknown as Book;
const session = (startedAt: number, pages: number): ReadingSession =>
  ({ id: `s${startedAt}`, updatedAt: 0, deviceId: 'd', bookId: 'b', startedAt, endedAt: startedAt + 60_000, activeMs: 60_000, pagesRead: Array.from({ length: pages }, (_, i) => i + 1) }) as ReadingSession;
const goal = (period: Goal['period'], target: number, measure: Goal['measure'] = 'pages', createdAt?: number): Goal =>
  ({ id: 'g', updatedAt: 0, deviceId: 'd', categoryId: null, measure, target, period, createdAt });

describe('goal insight', () => {
  it('writes the goal as a sentence, with its scope', () => {
    expect(goalSentence('time', 30, 'day', null)).toBe('Read 30 min every day');
    expect(goalSentence('pages', 300, 'week', 'Language')).toBe('Read 300 pages of Language every week');
    expect(goalSentence('books', 2, 'month', null)).toBe('Finish 2 books every month');
    expect(goalSentence('books', 1, 'year', null)).toBe('Finish 1 book every year');
  });

  it('says how much is left today, on track, behind or reached', () => {
    const now = at(2026, 12, 9, 18); // a Wednesday
    const day = goalRange('day', now, 1);
    expect(goalPace(goal('day', 30, 'time'), 24, day, now)).toEqual({ kind: 'to-go', text: '6 min to go' });
    expect(goalPace(goal('day', 30, 'time'), 30, day, now).kind).toBe('done');
    const month = goalRange('month', now, 1);
    expect(goalPace(goal('month', 2, 'books'), 1, month, now).kind).toBe('on-track');
    const week = goalRange('week', now, 1);
    const behind = goalPace(goal('week', 300), 20, week, now);
    expect(behind.kind).toBe('behind');
    expect(behind.text).toBe('Behind · 56 pages a day needed');
  });

  it('names when the period ends', () => {
    const now = at(2026, 12, 9, 18);
    expect(periodEndText('day', goalRange('day', now, 1), now)).toBe('Resets at midnight');
    expect(periodEndText('month', goalRange('month', now, 1), now)).toBe('23 days left');
    expect(periodEndText('week', goalRange('week', at(2026, 12, 13, 9), 1), at(2026, 12, 13, 9))).toBe('Last day');
  });

  it('marks the last seven periods hit or missed, and none before the goal was set', () => {
    const now = at(2026, 12, 9, 18);
    const sessions = [session(at(2026, 12, 8, 9), 12), session(at(2026, 12, 6, 9), 4), session(at(2026, 12, 5, 9), 10)];
    const marks = goalHistory(goal('day', 10, 'pages', at(2026, 12, 5, 8)), sessions, [book], now, 1).map((h) => h.mark);
    expect(marks).toEqual(['none', 'none', 'none', 'hit', 'miss', 'miss', 'hit']);
  });

  it('offers three quick targets and suggests one from recent reading', () => {
    expect(quickTargets('books', 'year')).toEqual([12, 24, 52]);
    expect(quickTargets('time', 'day')).toEqual([15, 30, 60]);
    const now = at(2026, 12, 9, 18);
    const sessions = [1, 2, 3, 4].map((d) => session(at(2026, 12, 9 - d, 9), 20));
    expect(suggestTarget('pages', 'day', null, sessions, [book], now, 1)).toBe(20);
    expect(suggestTarget('pages', 'day', null, [], [book], now, 1)).toBeNull();
  });
});
