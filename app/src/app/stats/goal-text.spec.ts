import { describe, expect, it } from 'vitest';
import type { Category, Goal } from '../core/models';
import { goalText } from './goal-text';

const cat = { id: 'c1', name: 'Fiction', updatedAt: 0, deviceId: 'd' } as unknown as Category;
const goal = (measure: Goal['measure'], target: number, period: Goal['period'], categoryId: string | null = null): Goal =>
  ({ id: 'g', updatedAt: 0, deviceId: 'd', categoryId, measure, target, period });

describe('goalText', () => {
  it('words a pages goal over all books', () => {
    expect(goalText(goal('pages', 30, 'day'), 12.6, [cat])).toEqual({ text: 'Pages · 12 of 30', scope: 'All books · Daily' });
  });

  it('words a time goal in a category', () => {
    expect(goalText(goal('time', 120, 'week', 'c1'), 45, [cat])).toEqual({ text: 'Reading · 45 min of 2 h', scope: 'Fiction · Weekly' });
  });

  it('words a books goal and a goal whose category is gone', () => {
    expect(goalText(goal('books', 3, 'month', 'gone'), 1, [cat])).toEqual({ text: 'Books · 1 of 3', scope: 'All books (category removed) · Monthly' });
  });

  it('treats a goal saved before periods existed as weekly', () => {
    expect(goalText(goal('books', 3, undefined), 0, []).scope).toBe('All books · Weekly');
  });
});
