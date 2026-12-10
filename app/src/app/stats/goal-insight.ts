import { translate } from '../core/app-language';
import type { Book, Goal, ReadingSession } from '../core/models';
import { AR, arCount } from '../core/plural';
import { goalProgress, type Range } from './aggregate';
import { formatMinutes } from './format';
import { goalPeriod, goalRange, type GoalPeriod } from './goal-period';
import type { WeekStartsOn } from './week';

const DAY = 86_400_000;

const every: Record<GoalPeriod, string> = {
  day: translate('every day', 'يوميًا'),
  week: translate('every week', 'أسبوعيًا'),
  month: translate('every month', 'شهريًا'),
  year: translate('every year', 'سنويًا'),
};

/** An amount of a measure: "30 min", "12 pages", "2 books". */
export function amountText(measure: Goal['measure'], n: number): string {
  const v = Math.max(0, Math.floor(n));
  if (measure === 'time') return formatMinutes(v);
  if (measure === 'pages') return translate(v === 1 ? '1 page' : `${v} pages`, arCount(v, AR.page));
  return translate(v === 1 ? '1 book' : `${v} books`, arCount(v, AR.book));
}

/** The goal as a sentence: "Read 30 min every day", "Read 300 pages of Language every week", "Finish 2 books every month". */
export function goalSentence(measure: Goal['measure'], target: number, period: GoalPeriod, scope: string | null): string {
  const amount = amountText(measure, target);
  const of = scope ? translate(` of ${scope}`, ` من ${scope}`) : '';
  return measure === 'books'
    ? translate(`Finish ${amount}${of} ${every[period]}`, `أنهِ ${amount}${of} ${every[period]}`)
    : translate(`Read ${amount}${of} ${every[period]}`, `اقرأ ${amount}${of} ${every[period]}`);
}

export type PaceKind = 'done' | 'to-go' | 'on-track' | 'behind';

export interface Pace {
  kind: PaceKind;
  text: string;
}

/**
 * Where a goal stands in its period. Daily goals say how much is left; longer goals compare progress with the share
 * of the period gone (with a little slack), and when behind say what a day now needs.
 */
export function goalPace(goal: Pick<Goal, 'measure' | 'target' | 'period'>, value: number, range: Range, now: number): Pace {
  const left = Math.max(0, goal.target - value);
  if (goal.target > 0 && left <= 0) return { kind: 'done', text: translate('Goal reached', 'تحقق الهدف') };
  const remaining = Math.ceil(left);
  if (goalPeriod(goal) === 'day') return { kind: 'to-go', text: translate(`${amountText(goal.measure, remaining)} to go`, `بقي ${amountText(goal.measure, remaining)}`) };
  const span = Math.max(1, range.to - range.from);
  const elapsed = Math.min(1, Math.max(0, (now - range.from) / span));
  const done = goal.target > 0 ? value / goal.target : 0;
  if (done + 0.1 >= elapsed) return { kind: 'on-track', text: translate('On track', 'على المسار') };
  if (goal.measure === 'books') {
    return { kind: 'behind', text: translate(`Behind · ${amountText('books', remaining)} to go`, `متأخر · بقي ${amountText('books', remaining)}`) };
  }
  const days = Math.max(1, Math.ceil((range.to - now) / DAY));
  const perDay = amountText(goal.measure, Math.ceil(remaining / days));
  return { kind: 'behind', text: translate(`Behind · ${perDay} a day needed`, `متأخر · تحتاج ${perDay} يوميًا`) };
}

/** When the period ends: "Resets at midnight", "Last day", "22 days left". */
export function periodEndText(period: GoalPeriod, range: Range, now: number): string {
  if (period === 'day') return translate('Resets at midnight', 'يتجدد عند منتصف الليل');
  const days = Math.max(1, Math.ceil((range.to - now) / DAY));
  return days === 1 ? translate('Last day', 'اليوم الأخير') : translate(`${days} days left`, `بقي ${arCount(days, AR.day)}`);
}

export type HistoryMark = 'hit' | 'miss' | 'none';

/** The last `count` finished periods, oldest first: hit or missed, or none before the goal was set. */
export function goalHistory(
  goal: Goal,
  sessions: ReadingSession[],
  books: Book[],
  now: number,
  weekStartsOn: WeekStartsOn,
  count = 7,
): { range: Range; mark: HistoryMark }[] {
  const period = goalPeriod(goal);
  const since = goal.createdAt ?? goal.updatedAt;
  const out: { range: Range; mark: HistoryMark }[] = [];
  let range = goalRange(period, now, weekStartsOn);
  for (let i = 0; i < count; i++) {
    range = goalRange(period, range.from - 1, weekStartsOn);
    const mark: HistoryMark = range.to <= since
      ? 'none'
      : goalProgress(goal, sessions, books, range).value >= goal.target ? 'hit' : 'miss';
    out.unshift({ range, mark });
  }
  return out;
}

/** Three sensible targets for a measure and period, smallest first. */
export function quickTargets(measure: Goal['measure'], period: GoalPeriod): number[] {
  const table: Record<Goal['measure'], Partial<Record<GoalPeriod, number[]>>> = {
    time: { day: [15, 30, 60], week: [90, 180, 300], month: [300, 600, 1200] },
    pages: { day: [10, 20, 50], week: [70, 150, 300], month: [300, 600, 1000] },
    books: { week: [1, 2, 3], month: [1, 2, 4], year: [12, 24, 52] },
  };
  return table[measure][period] ?? [1, 2, 3];
}

/**
 * A target drawn from the last four finished periods: their average, a little higher, rounded to a friendly number.
 * Null when nothing was read in them.
 */
export function suggestTarget(
  measure: Goal['measure'],
  period: GoalPeriod,
  categoryId: string | null,
  sessions: ReadingSession[],
  books: Book[],
  now: number,
  weekStartsOn: WeekStartsOn,
): number | null {
  const probe = { id: '', updatedAt: 0, createdAt: 0, deleted: false, categoryId, measure, target: 1, period } as unknown as Goal;
  let range = goalRange(period, now, weekStartsOn);
  let total = 0;
  for (let i = 0; i < 4; i++) {
    range = goalRange(period, range.from - 1, weekStartsOn);
    total += goalProgress(probe, sessions, books, range).value;
  }
  const average = total / 4;
  if (average <= 0) return null;
  const raised = average * 1.1;
  if (measure === 'books') return Math.max(1, Math.round(raised));
  const step = raised >= 100 ? 10 : 5;
  return Math.max(step, Math.round(raised / step) * step);
}
