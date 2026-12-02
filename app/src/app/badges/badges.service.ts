import { Injectable, Signal, computed, inject } from '@angular/core';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { Repo } from '../core/repo';
import { SettingsService } from '../core/settings.service';
import {
  TRACKS,
  specialBadgeId,
  trackBadgeId,
  visibleSpecials,
  visibleTracks,
  type SpecialEntry,
  type TrackEntry,
} from './badge-catalog';
import { evaluateSpecials, evaluateTrack, THRESHOLDS, type BadgeInput, type SpecialResult, type TrackResult } from './badge-rules';

export interface BadgeBoard {
  tracks: { entry: TrackEntry; result: TrackResult }[];
  specials: { entry: SpecialEntry; result: SpecialResult }[];
  /** Earned badge id → when it was earned, for visible badges only. */
  earned: Map<string, number>;
}

/** Badges earned this recently are still celebrated when the baseline is set. */
const BASELINE_RECENT_MS = 24 * 3_600_000;

/** Evaluates every badge from the given data. Pure apart from the catalog. */
export function buildBoard(input: BadgeInput): BadgeBoard {
  const all = TRACKS.map((entry) => ({ entry, result: evaluateTrack(entry.id, input) }));
  const specials = evaluateSpecials(input, all.map((t) => t.result));
  const tracks = visibleTracks().map((entry) => all.find((t) => t.entry.id === entry.id)!);
  const shownSpecials = visibleSpecials().map((entry) => ({ entry, result: specials.find((s) => s.id === entry.id)! }));
  const earned = new Map<string, number>();
  for (const { entry, result } of tracks) {
    result.earnedAt.forEach((at, i) => at !== undefined && earned.set(trackBadgeId(entry.id, i + 1), at));
  }
  for (const { entry, result } of shownSpecials) if (result.earnedAt !== undefined) earned.set(specialBadgeId(entry.id), result.earnedAt);
  return { tracks, specials: shownSpecials, earned };
}

/** Progress toward the next level of a track, or null at the top level. */
export function nextLevel(result: TrackResult): { level: number; value: number; target: number; fraction: number } | null {
  if (result.level >= 6) return null;
  const thresholds = THRESHOLDS[result.track];
  const target = thresholds[result.level];
  const from = result.level ? thresholds[result.level - 1] : 0;
  const fraction = Math.max(0, Math.min(1, (result.value - from) / (target - from)));
  return { level: result.level + 1, value: result.value, target, fraction };
}

/** Badges from the reader's synced data, plus the seen and celebrated state kept in Settings. */
@Injectable({ providedIn: 'root' })
export class BadgesService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly settingsService = inject(SettingsService);

  private readonly books = this.repo.live(() => this.db.books.toArray());
  private readonly sessions = this.repo.live(() => this.db.sessions.toArray());
  private readonly annotations = this.repo.live(() => this.db.annotations.toArray());
  private readonly goals = this.repo.live(() => this.db.goals.toArray());
  private readonly review = this.repo.live(() => this.db.review.toArray());

  /** The board, or null until the data has loaded. */
  readonly board: Signal<BadgeBoard | null> = computed(() => {
    const books = this.books();
    const sessions = this.sessions();
    const annotations = this.annotations();
    const goals = this.goals();
    const review = this.review();
    if (!books || !sessions || !annotations || !goals || !review) return null;
    return buildBoard({ books, sessions, annotations, goals, review, weekStartsOn: this.settingsService.settings().weekStartsOn, now: this.clock.now() });
  });

  readonly introSeen = computed(() => this.settingsService.settings().badgesIntroSeen === true);
  readonly viewed = computed(() => new Set(this.settingsService.settings().badgesViewed ?? []));

  /** Reads the data once, without live queries. Used at the end of a reading session. */
  async loadBoard(): Promise<BadgeBoard> {
    const [books, sessions, annotations, goals, review] = await Promise.all([
      this.db.books.toArray(),
      this.db.sessions.toArray(),
      this.db.annotations.toArray(),
      this.db.goals.toArray(),
      this.db.review.toArray(),
    ]);
    return buildBoard({ books, sessions, annotations, goals, review, weekStartsOn: this.settingsService.settings().weekStartsOn, now: this.clock.now() });
  }

  async markViewed(ids: Iterable<string>): Promise<void> {
    await this.addTo('badgesViewed', ids);
  }

  async markCelebrated(ids: Iterable<string>): Promise<void> {
    await this.addTo('badgesCelebrated', ids);
  }

  /** Closes the introduction for good. Badges earned so far are summarized there, so they are not celebrated again. */
  async finishIntro(earned: Iterable<string>): Promise<void> {
    const ids = [...earned];
    const s = await this.currentSettings();
    await this.settingsService.update({
      badgesIntroSeen: true,
      badgesCelebrated: union(s.badgesCelebrated, ids),
    });
  }

  /**
   * Earned badges not celebrated yet, oldest first. The first check ever sets a baseline: badges earned more than a
   * day earlier come from reading before badges existed and are summarized in the introduction instead.
   */
  async takeUncelebrated(board: BadgeBoard): Promise<string[]> {
    const s = await this.currentSettings();
    if (s.badgesCelebrated === undefined) {
      const cutoff = this.clock.now() - BASELINE_RECENT_MS;
      await this.addTo('badgesCelebrated', [...board.earned].filter(([, at]) => at < cutoff).map(([id]) => id));
      return this.takeUncelebrated(board);
    }
    const done = new Set(s.badgesCelebrated);
    const fresh = [...board.earned].filter(([id]) => !done.has(id)).sort((a, b) => a[1] - b[1]).map(([id]) => id);
    if (fresh.length) await this.addTo('badgesCelebrated', fresh);
    return fresh;
  }

  private async currentSettings() {
    return (await this.db.settings.get('settings')) ?? this.settingsService.settings();
  }

  private async addTo(key: 'badgesViewed' | 'badgesCelebrated', ids: Iterable<string>): Promise<void> {
    const list = [...ids];
    const s = await this.currentSettings();
    const current = s[key];
    if (current !== undefined && list.every((id) => current.includes(id))) return;
    await this.settingsService.update({ [key]: union(current, list) });
  }
}

const union = (a: readonly string[] | undefined, b: readonly string[]): string[] => [...new Set([...(a ?? []), ...b])];
