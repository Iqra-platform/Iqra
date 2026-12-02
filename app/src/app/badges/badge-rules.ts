import type { Annotation, Book, Goal, ReadingSession, ReviewItem } from '../core/models';
import { goalProgress } from '../stats/aggregate';
import { goalPeriod, goalRange } from '../stats/goal-period';
import { dayKey, type WeekStartsOn } from '../stats/week';
import type { SpecialId, TrackId } from './badge-catalog';

/**
 * Badge rules. Every badge is derived from synced reading data, so prior reading counts, and syncing or reinstalling
 * never duplicates or loses one. Thresholds are first proposals and live here, in code, until a backend serves them.
 */

export const THRESHOLDS: Readonly<Record<TrackId, readonly number[]>> = {
  horizons: [2, 3, 5, 7, 10, 13], // distinct subjects among finished books
  specialist: [2, 4, 7, 12, 20, 30], // finished books in one subject
  library: [1, 5, 15, 30, 60, 100], // finished books
  researcher: [10, 50, 150, 400, 1000, 2500], // points: highlight 1, note 3, summary 10
  review: [3, 10, 30, 60, 120, 250], // days with at least one review
  days: [7, 30, 60, 120, 250, 500], // reading days, not necessarily in a row
  hours: [1, 10, 50, 100, 500, 1000], // hours of active reading
  perseverance: [1, 3, 5, 10, 20, 35], // finished books of LONG_BOOK_PAGES or more
  goals: [1, 5, 15, 30, 60, 100], // goal periods achieved
};

/** Points per annotation type for the Researcher track. Editing an annotation adds nothing. */
export const ANNOTATION_POINTS: Readonly<Record<Annotation['type'], number>> = {
  highlight: 1,
  area: 1,
  note: 3,
  'side-note': 3,
  summary: 10,
  bookmark: 0,
};

export const LONG_BOOK_PAGES = 500;
export const SUMMIT_BOOK_PAGES = 1000;
/** A reading day needs this much active time or these many pages. */
export const READING_DAY_MS = 5 * 60_000;
export const READING_DAY_PAGES = 3;
/** Dawn and Night Reader: this much reading in their hours on one day, on this many different days. */
export const TIMED_SESSION_MS = 25 * 60_000;
export const TIMED_SESSION_DAYS = 20;
export const DAWN_HOURS: readonly [number, number] = [4, 7]; // from 4:00 to before 7:00, device time
export const NIGHT_HOURS: readonly [number, number] = [21, 24]; // from 9 PM to midnight, device time
/** Fresh Start: back after this many days without reading, then reading on FRESH_START_DAYS days within a week. */
export const FRESH_START_GAP_DAYS = 14;
export const FRESH_START_DAYS = 3;
/** Active Reader: reading, a note, a summary and a review, all within this many days. */
export const ACTIVE_WINDOW_DAYS = 7;
/** Balanced Reader: at least this level in at least this many tracks. */
export const BALANCED_LEVEL = 2;
export const BALANCED_TRACKS = 5;

export interface BadgeInput {
  books: Book[];
  sessions: ReadingSession[];
  annotations: Annotation[];
  goals: Goal[];
  review: ReviewItem[];
  weekStartsOn: WeekStartsOn;
  now: number;
}

export interface TrackResult {
  track: TrackId;
  /** The current measure, in the threshold's unit. */
  value: number;
  /** When each level was earned; undefined while it is locked. */
  earnedAt: (number | undefined)[];
  /** Highest earned level, 0 when none. */
  level: number;
}

export interface SpecialResult {
  id: SpecialId;
  earnedAt?: number;
}

interface Step {
  at: number;
  delta: number;
}

/** Accumulates time-stamped steps and finds when the running total first reached each threshold. */
export function crossings(steps: Step[], thresholds: readonly number[]): { value: number; earnedAt: (number | undefined)[] } {
  const sorted = steps.filter((s) => Number.isFinite(s.at) && s.delta > 0).sort((a, b) => a.at - b.at);
  const earnedAt: (number | undefined)[] = thresholds.map(() => undefined);
  let total = 0;
  for (const step of sorted) {
    total += step.delta;
    thresholds.forEach((t, i) => {
      if (earnedAt[i] === undefined && total >= t - 1e-9) earnedAt[i] = step.at;
    });
  }
  return { value: total, earnedAt };
}

const live = <T extends { deleted?: boolean }>(recs: T[]): T[] => recs.filter((r) => !r.deleted);

const finishedBooks = (books: Book[]): Book[] =>
  live(books).filter((b) => b.status === 'finished').map((b) => ({ ...b, finishedAt: b.finishedAt ?? b.updatedAt }));

/** EPUB page counts are spine items, not pages, so page-length badges count PDFs only. */
const pageLengthKnown = (b: Book): boolean => b.format !== 'epub' && Number.isFinite(b.pageCount);

const countsSubject = (b: Book): boolean => typeof b.subject === 'string' && b.subject !== 'other';

/** Local day index, stable across DST. */
function dayIndex(ms: number): number {
  const d = new Date(ms);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

const fromDayKey = (key: string): number => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

const validSessions = (sessions: ReadingSession[]): ReadingSession[] =>
  live(sessions).filter((s) => Number.isFinite(s.startedAt) && Number.isFinite(s.activeMs) && s.activeMs >= 0);

/** Start of each reading day: enough active time or enough pages that day. */
export function readingDays(sessions: ReadingSession[]): number[] {
  const days = new Map<string, { ms: number; pages: Set<string> }>();
  for (const s of validSessions(sessions)) {
    const key = dayKey(s.startedAt);
    const day = days.get(key) ?? { ms: 0, pages: new Set<string>() };
    day.ms += s.activeMs;
    for (const p of s.pagesRead ?? []) day.pages.add(`${s.bookId}:${p}`);
    days.set(key, day);
  }
  return [...days]
    .filter(([, d]) => d.ms >= READING_DAY_MS || d.pages.size >= READING_DAY_PAGES)
    .map(([key]) => fromDayKey(key))
    .sort((a, b) => a - b);
}

/** Start of each day with at least one review grade. */
export function reviewDays(items: ReviewItem[]): number[] {
  const keys = new Set<string>();
  for (const item of live(items)) for (const key of item.reviewDays ?? []) if (/^\d{4}-\d{2}-\d{2}$/.test(key)) keys.add(key);
  return [...keys].map(fromDayKey).sort((a, b) => a - b);
}

/**
 * Active reading time with overlapping sessions (two devices at once) counted once. A session's activeMs is
 * scaled by the share of its wall-clock span that no earlier session already covered.
 */
export function activeTimeSteps(sessions: ReadingSession[]): Step[] {
  const sorted = validSessions(sessions)
    .filter((s) => Number.isFinite(s.endedAt))
    .sort((a, b) => a.startedAt - b.startedAt);
  const steps: Step[] = [];
  let coveredTo = -Infinity;
  for (const s of sorted) {
    const span = Math.max(0, s.endedAt - s.startedAt);
    const fresh = span === 0 ? (s.startedAt >= coveredTo ? 1 : 0) : Math.max(0, s.endedAt - Math.max(s.startedAt, coveredTo)) / span;
    coveredTo = Math.max(coveredTo, s.endedAt);
    const ms = Math.min(s.activeMs, span || s.activeMs) * Math.min(1, fresh);
    if (ms > 0) steps.push({ at: s.endedAt, delta: ms / 3_600_000 });
  }
  return steps;
}

/** One step per goal period achieved, from the goal's creation up to now. Each period counts once. */
export function goalSteps(goals: Goal[], sessions: ReadingSession[], books: Book[], weekStartsOn: WeekStartsOn, now: number): Step[] {
  const steps: Step[] = [];
  const valid = validSessions(sessions);
  const firstActivity = Math.min(...valid.map((s) => s.startedAt), ...finishedBooks(books).map((b) => b.finishedAt!), now);
  for (const goal of live(goals)) {
    if (!(goal.target > 0)) continue;
    const period = goalPeriod(goal);
    const created = goal.createdAt ?? goal.updatedAt;
    let at = Math.max(Number.isFinite(created) ? created : now, firstActivity);
    for (let guard = 0; at <= now && guard < 5000; guard++) {
      const range = goalRange(period, at, weekStartsOn);
      const scoped = { from: range.from, to: Math.min(range.to, now + 1) };
      if (goalProgress(goal, valid.filter((s) => s.startedAt >= scoped.from && s.startedAt < scoped.to), books, scoped).fraction >= 1) {
        steps.push({ at: Math.min(range.to - 1, now), delta: 1 });
      }
      at = range.to;
    }
  }
  return steps;
}

function trackSteps(track: TrackId, input: BadgeInput): Step[] {
  const finished = finishedBooks(input.books);
  switch (track) {
    case 'library':
      return finished.map((b) => ({ at: b.finishedAt!, delta: 1 }));
    case 'horizons': {
      const seen = new Set<string>();
      return finished
        .filter(countsSubject)
        .sort((a, b) => a.finishedAt! - b.finishedAt!)
        .filter((b) => !seen.has(b.subject!) && !!seen.add(b.subject!))
        .map((b) => ({ at: b.finishedAt!, delta: 1 }));
    }
    case 'specialist': {
      const counts = new Map<string, number>();
      let best = 0;
      const steps: Step[] = [];
      for (const b of finished.filter(countsSubject).sort((x, y) => x.finishedAt! - y.finishedAt!)) {
        const n = (counts.get(b.subject!) ?? 0) + 1;
        counts.set(b.subject!, n);
        if (n > best) {
          steps.push({ at: b.finishedAt!, delta: n - best });
          best = n;
        }
      }
      return steps;
    }
    case 'researcher':
      return live(input.annotations).map((a) => ({ at: a.createdAt, delta: ANNOTATION_POINTS[a.type] ?? 0 }));
    case 'review':
      return reviewDays(input.review).map((at) => ({ at, delta: 1 }));
    case 'days':
      return readingDays(input.sessions).map((at) => ({ at, delta: 1 }));
    case 'hours':
      return activeTimeSteps(input.sessions);
    case 'perseverance':
      return finished.filter((b) => pageLengthKnown(b) && b.pageCount >= LONG_BOOK_PAGES).map((b) => ({ at: b.finishedAt!, delta: 1 }));
    case 'goals':
      return goalSteps(input.goals, input.sessions, input.books, input.weekStartsOn, input.now);
  }
}

export function evaluateTrack(track: TrackId, input: BadgeInput): TrackResult {
  const { value, earnedAt } = crossings(trackSteps(track, input), THRESHOLDS[track]);
  return { track, value, earnedAt, level: earnedAt.filter((t) => t !== undefined).length };
}

function freshStart(days: number[]): number | undefined {
  const idx = days.map(dayIndex);
  for (let i = 1; i < idx.length; i++) {
    if (idx[i] - idx[i - 1] <= FRESH_START_GAP_DAYS) continue;
    const back = i + FRESH_START_DAYS - 1;
    if (back < idx.length && idx[back] - idx[i] < 7) return days[back];
  }
  return undefined;
}

function timedSession(sessions: ReadingSession[], [from, to]: readonly [number, number]): number | undefined {
  const hits = validSessions(sessions)
    .filter((s) => {
      const h = new Date(s.startedAt).getHours();
      return h >= from && h < to;
    })
    .map((s) => ({ day: dayKey(s.startedAt), ms: s.activeMs, at: Number.isFinite(s.endedAt) ? s.endedAt : s.startedAt }))
    .sort((a, b) => a.at - b.at);
  // Sessions in the same night add up; a day counts once its reading reaches TIMED_SESSION_MS.
  const perDay = new Map<string, number>();
  let days = 0;
  for (const hit of hits) {
    const before = perDay.get(hit.day) ?? 0;
    perDay.set(hit.day, before + hit.ms);
    if (before < TIMED_SESSION_MS && before + hit.ms >= TIMED_SESSION_MS && ++days === TIMED_SESSION_DAYS) return hit.at;
  }
  return undefined;
}

/** The first day by which reading, a note, a summary and a review all happened within ACTIVE_WINDOW_DAYS. */
function activeReader(input: BadgeInput): number | undefined {
  const notes = live(input.annotations).filter((a) => a.type === 'note' || a.type === 'side-note').map((a) => a.createdAt);
  const summaries = live(input.annotations).filter((a) => a.type === 'summary').map((a) => a.createdAt);
  const sets = [readingDays(input.sessions), notes, summaries, reviewDays(input.review)]
    .map((list) => list.filter(Number.isFinite).map((ms) => ({ ms, day: dayIndex(ms) })));
  if (sets.some((s) => !s.length)) return undefined;
  const candidates = [...new Set(sets.flat().map((x) => x.day))].sort((a, b) => a - b);
  for (const day of candidates) {
    const inWindow = sets.map((s) => s.filter((x) => x.day <= day && x.day > day - ACTIVE_WINDOW_DAYS));
    if (inWindow.every((s) => s.length)) return Math.max(...inWindow.map((s) => Math.min(...s.map((x) => x.ms))));
  }
  return undefined;
}

export function evaluateSpecials(input: BadgeInput, tracks: TrackResult[]): SpecialResult[] {
  const finished = finishedBooks(input.books);
  const summit = finished.filter((b) => pageLengthKnown(b) && b.pageCount >= SUMMIT_BOOK_PAGES).map((b) => b.finishedAt!);
  const balancedAt = tracks
    .map((t) => t.earnedAt[BALANCED_LEVEL - 1])
    .filter((t): t is number => t !== undefined)
    .sort((a, b) => a - b)[BALANCED_TRACKS - 1];
  return [
    { id: 'fresh-start', earnedAt: freshStart(readingDays(input.sessions)) },
    { id: 'dawn', earnedAt: timedSession(input.sessions, DAWN_HOURS) },
    { id: 'night', earnedAt: timedSession(input.sessions, NIGHT_HOURS) },
    { id: 'thousand', earnedAt: summit.length ? Math.min(...summit) : undefined },
    { id: 'active', earnedAt: activeReader(input) },
    { id: 'balanced', earnedAt: balancedAt },
  ];
}
