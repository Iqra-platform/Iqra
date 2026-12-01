import type { Category, Goal } from '../core/models';
import { formatMinutes } from './format';
import { goalPeriod } from './goal-period';
import { STATS_COPY as L } from './stats-copy';

/** A goal's progress line ("Pages · 12 of 30") and scope line ("Fiction · Weekly"), as on the Stats page. */
export function goalText(goal: Goal, value: number, categories: Category[]): { text: string; scope: string } {
  const names = new Map(categories.filter((c) => !c.deleted).map((c) => [c.id, c.name]));
  const gone = goal.categoryId !== null && !names.has(goal.categoryId);
  const scope = goal.categoryId === null ? L.allBooks : gone ? L.categoryGone : names.get(goal.categoryId)!;
  const text =
    goal.measure === 'books'
      ? L.progressOf(L.booksLabel, String(value), String(goal.target))
      : goal.measure === 'time'
      ? L.progressOf(L.readingLabel, formatMinutes(value), formatMinutes(goal.target))
      : L.progressOf(L.pagesLabel, String(Math.floor(value)), String(goal.target));
  const per = { day: L.goals.periodDay, week: L.goals.periodWeek, month: L.goals.periodMonth, year: L.goals.periodYear }[goalPeriod(goal)];
  return { text, scope: L.goals.scopeLine(scope, per) };
}
