import type { Goal, ReadingSession } from '../core/models';
import { dayStats } from './aggregate';
import { formatDuration, formatMinutes } from './format';
import { goalPeriod, goalRange } from './goal-period';
import { STATS_COPY as L } from './stats-copy';
import type { WeekStartsOn } from './week';

export interface OverviewTile {
  key: 'time' | 'pages';
  label: string;
  value: string;
  sub: string;
  /** Progress toward the daily goal, or null when there is none. */
  pct: number | null;
}

/** The daily goal over all books for a measure; none when the reader has not set one. Weekly and monthly goals are not split into days. */
function dailyTarget(goals: Goal[], measure: 'time' | 'pages'): number | null {
  const g = goals.find((x) => !x.deleted && goalPeriod(x) === 'day' && x.measure === measure && x.categoryId === null && x.target > 0);
  return g ? g.target : null;
}

/** Today's reading time and pages, each with progress toward its daily goal. */
export function todayOverview(sessions: ReadingSession[], goals: Goal[], now: number, weekStartsOn: WeekStartsOn): OverviewTile[] {
  const t = dayStats(sessions, goalRange('day', now, weekStartsOn)).reduce((a, d) => ({ pages: a.pages + d.pages, ms: a.ms + d.ms }), { pages: 0, ms: 0 });
  const minutes = Math.floor(t.ms / 60_000);
  const timeGoal = dailyTarget(goals, 'time');
  const pagesGoal = dailyTarget(goals, 'pages');
  const pct = (v: number, goal: number | null) => (goal === null ? null : Math.min(100, Math.round((v / goal) * 100)));
  return [
    { key: 'time', label: L.overview.todayTime, value: formatDuration(t.ms), sub: timeGoal === null ? L.overview.noGoal : L.overview.ofGoal(formatMinutes(timeGoal)), pct: pct(minutes, timeGoal) },
    { key: 'pages', label: L.overview.todayPages, value: String(t.pages), sub: pagesGoal === null ? L.overview.noGoal : L.overview.ofGoal(String(pagesGoal)), pct: pct(t.pages, pagesGoal) },
  ];
}
