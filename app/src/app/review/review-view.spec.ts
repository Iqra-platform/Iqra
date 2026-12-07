import { askReversed, groupByDue, questionOf } from './review-view';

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
