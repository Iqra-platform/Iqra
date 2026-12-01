import type { Book, Category, Goal, ReadingSession } from '../core/models';
import { goalProgress } from './aggregate';
import { GOAL_PERIODS, goalPeriod, goalRange, type GoalPeriod } from './goal-period';
import type { WeekStartsOn } from './week';

export interface GoalInput {
  goals: Goal[];
  categories: Category[];
  sessions: ReadingSession[];
  books: Book[];
  now: number;
  weekStartsOn: WeekStartsOn;
}

export interface NextGoal {
  goal: Goal;
  period: GoalPeriod;
  value: number;
  /** Progress in the goal's current period, 0–100, rounded. */
  pct: number;
  reached: boolean;
}

/**
 * The nearest goal not reached yet: day, then week, month and year goals, in the order they were saved.
 * When every goal is reached, the first of them with `reached: true`. Null when there is no goal to show.
 * Goals whose category is gone, and goals with no target, are left out (as on the Stats page).
 */
export function nextGoal(i: GoalInput): NextGoal | null {
  const live = new Set(i.categories.filter((c) => !c.deleted).map((c) => c.id));
  const goals = i.goals.filter((g) => !g.deleted && g.target > 0 && (g.categoryId === null || live.has(g.categoryId)));
  let first: NextGoal | null = null;
  for (const period of GOAL_PERIODS) {
    for (const goal of goals.filter((g) => goalPeriod(g) === period)) {
      const { value } = goalProgress(goal, i.sessions, i.books, goalRange(period, i.now, i.weekStartsOn));
      const reached = value >= goal.target;
      const row: NextGoal = { goal, period, value, pct: Math.round(Math.min(1, value / goal.target) * 100), reached };
      if (!reached) return row;
      first ??= row;
    }
  }
  return first;
}
