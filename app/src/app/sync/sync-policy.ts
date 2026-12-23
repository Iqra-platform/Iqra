import type { NumberKey } from '../core/remote-config';
import type { SyncRecord, TableName } from '../core/models';

/** Data classes of the sync policy (docs/features/sync/sync-policy.md). Each has its own timing. */
export type SyncClass = 'annotations' | 'readingState' | 'library' | 'settings' | 'review' | 'imports';

export interface Timing {
  /** Quiet time after the last change of this class before its shard is due. */
  debounceMs: number;
  /** Longest a change of this class waits, counted from the first unsent change. */
  maxWaitMs: number;
}

/** Reads one number from the remote configuration (already clamped to its safe range). */
export type ConfigNum = (key: NumberKey) => number;

export function syncClassOf(table: TableName): SyncClass {
  switch (table) {
    case 'annotations':
      return 'annotations';
    case 'positions':
    case 'readMarks':
    case 'sessions':
      return 'readingState';
    case 'books':
    case 'categories':
    case 'upNext':
      return 'library';
    case 'settings':
    case 'goals':
      return 'settings';
    case 'review':
      return 'review';
    case 'readingImports':
      return 'imports';
  }
}

/** A book added or deleted: other devices should learn about it at once (start or stop downloading it). */
function isUrgentLibraryChange(table: TableName, rec: SyncRecord): boolean {
  if (table !== 'books') return false;
  if (rec.deleted) return true;
  // Just imported: added within the last minute.
  return typeof rec['addedAt'] === 'number' && rec.updatedAt - rec['addedAt'] < 60_000;
}

export function timingFor(cls: SyncClass, table: TableName, rec: SyncRecord, num: ConfigNum, live = false): Timing {
  const s = (key: NumberKey): number => num(key) * 1000;
  switch (cls) {
    case 'annotations':
      return { debounceMs: s(live ? 'sync.live.annotationDebounceSec' : 'sync.class.annotations.debounceSec'), maxWaitMs: s('sync.class.annotations.maxWaitSec') };
    case 'readingState': {
      // No timer while reading: the page turns keep coming, so the position waits for a flush or the max wait.
      const wait = s('sync.class.readingState.maxWaitSec');
      return { debounceMs: live && table === 'positions' ? s('sync.live.positionSettleSec') : wait, maxWaitMs: wait };
    }
    case 'library': {
      const debounce = isUrgentLibraryChange(table, rec) ? s('sync.class.library.urgentDebounceSec') : s('sync.class.library.debounceSec');
      return { debounceMs: debounce, maxWaitMs: s('sync.class.library.maxWaitSec') };
    }
    case 'settings':
      return { debounceMs: s('sync.class.settings.debounceSec'), maxWaitMs: s('sync.class.settings.maxWaitSec') };
    case 'review':
      return { debounceMs: s(live ? 'sync.live.reviewDebounceSec' : 'sync.class.review.debounceSec'), maxWaitMs: s('sync.class.review.maxWaitSec') };
    case 'imports':
      return { debounceMs: s('sync.class.library.urgentDebounceSec'), maxWaitMs: s('sync.class.library.urgentDebounceSec') };
  }
}

interface Pending {
  firstAt: number;
  lastAt: number;
  timing: Timing;
  liveTiming: Timing;
  dueAt: number;
}

/**
 * When each dirty shard is due. A shard can hold several classes (a book's annotations and its position): it is due at
 * the earliest deadline among them. A class's deadline is `last change + debounce`, capped at `first change + max wait`.
 * In memory only: a shard still dirty after a restart has no entry and counts as due.
 */
export class ShardDeadlines {
  private readonly pending = new Map<string, Map<SyncClass, Pending>>();

  /** Records a change and returns the shard's new due time. */
  note(shard: string, cls: SyncClass, timing: Timing, now: number, liveTiming = timing, live = false): number {
    const classes = this.pending.get(shard) ?? new Map<SyncClass, Pending>();
    const firstAt = classes.get(cls)?.firstAt ?? now;
    const selected = live ? liveTiming : timing;
    classes.set(cls, { firstAt, lastAt: now, timing, liveTiming, dueAt: Math.min(now + selected.debounceMs, firstAt + selected.maxWaitMs) });
    this.pending.set(shard, classes);
    return this.dueAt(shard)!;
  }

  /** Recalculate pending deadlines on a Live/Solo transition, preserving both last-change and max-wait anchors. */
  retime(live: boolean): void {
    for (const classes of this.pending.values()) {
      for (const pending of classes.values()) {
        const timing = live ? pending.liveTiming : pending.timing;
        pending.dueAt = Math.min(pending.lastAt + timing.debounceMs, pending.firstAt + timing.maxWaitMs);
      }
    }
  }

  dueAt(shard: string): number | undefined {
    const classes = this.pending.get(shard);
    if (!classes || classes.size === 0) return undefined;
    return Math.min(...[...classes.values()].map((p) => p.dueAt));
  }

  /** Due now, or unknown to this session (left dirty by an earlier one). */
  isDue(shard: string, now: number): boolean {
    const due = this.dueAt(shard);
    return due === undefined || due <= now;
  }

  /** The earliest due time among all shards, or undefined when nothing waits. */
  earliest(): number | undefined {
    let min: number | undefined;
    for (const shard of this.pending.keys()) {
      const due = this.dueAt(shard);
      if (due !== undefined && (min === undefined || due < min)) min = due;
    }
    return min;
  }

  /** The shard was pushed: its waiting changes are on Drive. */
  clear(shard: string): void {
    this.pending.delete(shard);
  }

  clearAll(): void {
    this.pending.clear();
  }
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A sliding count of events in the last hour and day, kept on this device. */
export class EventWindow {
  private times: number[];

  constructor(
    private readonly load: () => number[],
    private readonly save: (times: number[]) => void,
  ) {
    this.times = load().filter((t) => typeof t === 'number');
  }

  record(now: number): void {
    this.prune(now);
    this.times.push(now);
    this.save(this.times);
  }

  countSince(now: number, spanMs: number): number {
    return this.times.filter((t) => t > now - spanMs).length;
  }

  last(): number | undefined {
    return this.times.at(-1);
  }

  /** The earliest time at which fewer than `limit` events fall inside `spanMs`. */
  freeAt(now: number, spanMs: number, limit: number): number {
    const inside = this.times.filter((t) => t > now - spanMs);
    if (inside.length < limit) return now;
    return inside[inside.length - limit] + spanMs;
  }

  private prune(now: number): void {
    this.times = this.times.filter((t) => t > now - DAY);
  }
}

export interface Allowance {
  allowed: boolean;
  /** When it is allowed again (equal to now when allowed). */
  at: number;
}

/** Manual syncs: a cooldown plus hourly and daily counts. */
export function manualAllowance(window: EventWindow, now: number, num: ConfigNum): Allowance {
  const last = window.last();
  const cooldownAt = last === undefined ? now : last + num('sync.manual.cooldownSec') * 1000;
  const at = Math.max(
    cooldownAt,
    window.freeAt(now, HOUR, num('sync.manual.perHour')),
    window.freeAt(now, DAY, num('sync.manual.perDay')),
  );
  return { allowed: at <= now, at: Math.max(at, now) };
}

/** Automatic passes: hourly and daily budgets. Flush passes are never refused, but they count. */
export function autoAllowance(window: EventWindow, now: number, num: ConfigNum): Allowance {
  const at = Math.max(window.freeAt(now, HOUR, num('sync.auto.passesPerHour')), window.freeAt(now, DAY, num('sync.auto.passesPerDay')));
  return { allowed: at <= now, at: Math.max(at, now) };
}

/** The delay before retry number `attempt` (0-based): exponential with jitter, capped. */
export function retryDelayMs(attempt: number, num: ConfigNum, random: () => number = Math.random): number {
  const base = num('sync.retry.baseSec') * 1000 * num('sync.retry.factor') ** attempt;
  const capped = Math.min(base, num('sync.retry.maxSec') * 1000);
  const jitter = num('sync.retry.jitter');
  return Math.round(capped * (1 - jitter + 2 * jitter * random()));
}
