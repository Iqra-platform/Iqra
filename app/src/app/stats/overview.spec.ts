import { describe, expect, it } from 'vitest';
import type { Goal, ReadingSession } from '../core/models';
import { todayOverview } from './overview';
import { STATS_COPY as L } from './stats-copy';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2026, 12, 1, 18);
const session = (startedAt: number, activeMs: number, pages: number): ReadingSession =>
  ({ id: `s${startedAt}`, updatedAt: 0, deviceId: 'd', bookId: 'b', startedAt, endedAt: startedAt + activeMs, activeMs, pagesRead: Array.from({ length: pages }, (_, i) => i + 1) }) as ReadingSession;

describe('todayOverview', () => {
  it('today tiles show time and pages with no goal', () => {
    const tiles = todayOverview([session(at(2026, 12, 1, 9), 30 * 60_000, 4)], [], now, 1);
    expect(tiles.map((t) => t.key)).toEqual(['time', 'pages']);
    expect(tiles[1].value).toBe('4');
    for (const t of tiles) {
      expect(t.sub).toBe(L.overview.noGoal);
      expect(t.pct).toBeNull();
    }
  });

  it('a daily time goal of 60 with 30 minutes read gives pct 50', () => {
    const g: Goal = { id: 'g', updatedAt: 0, deviceId: 'd', categoryId: null, measure: 'time', target: 60, period: 'day' };
    const tiles = todayOverview([session(at(2026, 12, 1, 9), 30 * 60_000, 4)], [g], now, 1);
    expect(tiles[0].pct).toBe(50);
    expect(tiles[1].pct).toBeNull();
  });
});
