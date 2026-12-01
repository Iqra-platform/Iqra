import { describe, expect, it } from 'vitest';
import type { Book, Category, Goal, ReadingSession } from '../core/models';
import { nextGoal, type GoalInput } from './next-goal';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2026, 12, 1, 18);
const book = { id: 'b', updatedAt: 0, deviceId: 'd', categoryIds: ['c1'] } as unknown as Book;
const cat = { id: 'c1', name: 'Fiction', updatedAt: 0, deviceId: 'd' } as unknown as Category;

function session(startedAt: number, pages: number): ReadingSession {
  return { id: `s${startedAt}`, updatedAt: 0, deviceId: 'd', bookId: 'b', startedAt, endedAt: startedAt + 60_000, activeMs: 60_000, pagesRead: Array.from({ length: pages }, (_, i) => startedAt + i) } as ReadingSession;
}
function goal(id: string, period: Goal['period'], target: number, categoryId: string | null = null, measure: Goal['measure'] = 'pages'): Goal {
  return { id, updatedAt: 0, deviceId: 'd', categoryId, measure, target, period };
}
const input = (goals: Goal[], sessions: ReadingSession[] = [session(at(2026, 12, 1, 9), 10)], categories: Category[] = [cat]): GoalInput => ({
  goals, categories, sessions, books: [book], now, weekStartsOn: 1,
});

describe('nextGoal', () => {
  it('returns null with no goals', () => {
    expect(nextGoal(input([]))).toBeNull();
  });

  it('prefers an unreached daily goal over a weekly one', () => {
    const r = nextGoal(input([goal('w', 'week', 100), goal('d', 'day', 30)]))!;
    expect(r.goal.id).toBe('d');
    expect(r.period).toBe('day');
    expect(r.value).toBe(10);
    expect(r.pct).toBe(33);
    expect(r.reached).toBe(false);
  });

  it('skips a reached daily goal and returns the weekly one', () => {
    const r = nextGoal(input([goal('d', 'day', 5), goal('w', 'week', 100)]))!;
    expect(r.goal.id).toBe('w');
    expect(r.reached).toBe(false);
  });

  it('returns the first goal with reached: true when all are reached', () => {
    const r = nextGoal(input([goal('w', 'week', 8), goal('d', 'day', 5)]))!;
    expect(r.goal.id).toBe('d');
    expect(r.reached).toBe(true);
    expect(r.pct).toBe(100);
  });

  it('ignores goals whose category is deleted and goals with target 0', () => {
    expect(nextGoal(input([goal('gone', 'day', 30, 'missing'), goal('zero', 'day', 0)]))).toBeNull();
    const deletedCat = { ...cat, deleted: true } as Category;
    expect(nextGoal(input([goal('c', 'day', 30, 'c1')], undefined, [deletedCat]))).toBeNull();
  });

  it('pct is clamped to 100 and rounded', () => {
    expect(nextGoal(input([goal('d', 'day', 3)]))!.pct).toBe(100);
    expect(nextGoal(input([goal('d', 'day', 30)]))!.pct).toBe(33);
  });
});
