import { askReversed, dueDayOffset, dueForecast, groupByDue, minutesFor, pageGroups, questionOf } from './review-view';

describe('review view', () => {
  const ids = (list: { id: string }[]) => list.map((r) => r.id);

  it('groups cards by due date into Overdue, Due now and Later, earliest first', () => {
    const now = new Date(2026, 5, 10, 12).getTime();
    const day = 86_400_000;
    const at = (id: string, due: number) => ({ id, srs: { due, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0 } });
    const groups = groupByDue([at('later', now + day), at('today', now - 3_600_000), at('old', now - 2 * day), at('older', now - 5 * day)], now);
    expect(groups.map((g) => g.bucket)).toEqual(['overdue', 'now', 'later']);
    expect(ids(groups[0].items)).toEqual(['older', 'old']);
    expect(groupByDue([at('later', now + day)], now).map((g) => g.bucket)).toEqual(['later']);
  });

  it('asks words from the translation on odd repetitions, and only highlights and notes have questions', () => {
    const srs = (reps: number) => ({ due: 0, intervalDays: 0, ease: 2.5, reps, lapses: 0 });
    expect(askReversed({ kind: 'word', translation: 'صدفة', srs: srs(0) })).toBe(false);
    expect(askReversed({ kind: 'word', translation: 'صدفة', srs: srs(1) })).toBe(true);
    expect(askReversed({ kind: 'word', translation: ' ', srs: srs(1) })).toBe(false);
    expect(askReversed({ kind: 'highlight', translation: '', srs: srs(1) })).toBe(false);
    expect(questionOf({ kind: 'note', question: ' Why? ' })).toBe('Why?');
    expect(questionOf({ kind: 'word', question: 'Why?' })).toBe('');
  });
});

describe('review today panel helpers', () => {
  const day = 86_400_000;
  const now = new Date(2026, 5, 10, 12).getTime();
  const at = (due: number) => ({ srs: { due, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0 } });

  it('forecasts seven days, counting overdue and later-today cards on today', () => {
    const f = dueForecast([at(now - 3 * day), at(now - 1000), at(now + 3_600_000), at(now + day), at(now + 6 * day), at(now + 9 * day)], now);
    expect(f).toHaveLength(7);
    expect(f.map((d) => d.count)).toEqual([3, 1, 0, 0, 0, 0, 1]);
    expect(f[0].start).toBe(new Date(2026, 5, 10).getTime());
  });

  it('estimates about 20 seconds a card, at least a minute', () => {
    expect(minutesFor(0)).toBe(0);
    expect(minutesFor(1)).toBe(1);
    expect(minutesFor(9)).toBe(3);
  });

  it('counts calendar days to the due date', () => {
    expect(dueDayOffset(now - 2 * day, now)).toBe(-2);
    expect(dueDayOffset(now + 3_600_000 * 11, now)).toBe(0);
    expect(dueDayOffset(now + 13 * 3_600_000, now)).toBe(1);
  });

  it('pages rows at the limit and skips collapsed groups', () => {
    const groups = [
      { bucket: 'overdue' as const, items: [1, 2, 3] },
      { bucket: 'now' as const, items: [4, 5, 6] },
      { bucket: 'later' as const, items: [7, 8] },
    ];
    const page = pageGroups(groups, 4, new Set(['later' as const]));
    expect(page.groups.map((g) => g.items)).toEqual([[1, 2, 3], [4], []]);
    expect(page.groups[2]).toMatchObject({ total: 2, collapsed: true });
    expect(page.hidden).toBe(2);
  });
});
