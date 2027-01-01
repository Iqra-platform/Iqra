import type { Book, Category, Goal, ReadingSession } from '../../core/models';
import { dayStats, totals } from '../../stats/aggregate';
import { formatDuration, formatMinutes } from '../../stats/format';
import { goalRange } from '../../stats/goal-period';
import { nextGoal } from '../../stats/next-goal';
import { streaks } from '../../stats/streaks';
import type { WeekStartsOn } from '../../stats/week';
import { TOP_COPY } from './top-copy';

export const LONG_ABSENCE_MS = 3 * 24 * 60 * 60 * 1000;

/** The first word of a profile name, or '' when there is none. */
export function firstName(name: string | undefined | null): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Contextual greeting based on absence duration and local time of day. */
export function greetingText(
  name: string | undefined | null,
  now: number,
  lastVisitAt?: number | null,
): string {
  const first = firstName(name) || undefined;
  if (lastVisitAt != null && Number.isFinite(lastVisitAt) && now - lastVisitAt >= LONG_ABSENCE_MS) {
    return TOP_COPY.greetingBack(first);
  }
  const hour = new Date(now).getHours();
  if (hour >= 5 && hour < 12) return TOP_COPY.greetingMorning(first);
  if (hour >= 12 && hour < 17) return TOP_COPY.greetingAfternoon(first);
  return TOP_COPY.greetingEvening(first);
}

/**
 * Consecutive local days with reading, counted back from today. A day with no reading yet today does not
 * break the streak: it continues from yesterday.
 */
export function currentStreak(sessions: ReadingSession[], now: number): number {
  return streaks(sessions, now).current;
}

export interface WelcomeStats {
  streak: number;
  /** All-time active reading time. */
  ms: number;
  finished: number;
}

export function welcomeStats(sessions: ReadingSession[], finished: number, now: number): WelcomeStats {
  return { streak: currentStreak(sessions, now), ms: totals(sessions).ms, finished };
}

export interface StatLineInput {
  sessions: ReadingSession[];
  books: Book[];
  categories: Category[];
  goals: Goal[];
  finished: number;
  now: number;
  weekStartsOn: WeekStartsOn;
}

/**
 * What is left of the nearest goal that is not reached yet (day, week, month, then year), worded for its period.
 * 'reached' when goals exist and every one is done; null when there is nothing to show (no goals).
 */
function goalLine(i: StatLineInput): string | 'reached' | null {
  const next = nextGoal(i);
  if (next === null) return null;
  if (next.reached) return 'reached';
  const { goal, period, value } = next;
  const left = goal.target - value;
  if (goal.measure === 'books') return TOP_COPY.booksLeft(Math.ceil(left), period);
  return goal.measure === 'time'
    ? TOP_COPY.timeLeft(formatMinutes(Math.ceil(left)), period)
    : TOP_COPY.pagesLeft(Math.ceil(left), period);
}

/**
 * The lines the greeting rotates through: read time today, pages today, what is left of the goal, all-time pages,
 * all-time time and books finished. Lines with nothing to say are left out (no goal; no finished book).
 */
export function statLines(i: StatLineInput): string[] {
  const c = TOP_COPY;
  const day = goalRange('day', i.now, i.weekStartsOn);
  const today = dayStats(i.sessions, day).reduce((a, d) => ({ ms: a.ms + d.ms, pages: a.pages + d.pages }), { ms: 0, pages: 0 });
  const all = totals(i.sessions);
  const lines = [c.timeToday(formatDuration(today.ms)), c.pagesToday(today.pages)];
  const goal = goalLine(i);
  if (goal === 'reached') lines.push(c.goalReached);
  else if (goal !== null) lines.push(goal);
  lines.push(c.pagesAll(all.pages), c.timeAll(formatDuration(all.ms)));
  if (i.finished > 0) lines.push(c.finishedCount(i.finished));
  return lines;
}
