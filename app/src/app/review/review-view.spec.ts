import { askReversed, groupReviewByBook, questionOf, sortReview } from './review-view';

const item = (id: string, bookId: string, page: number, createdAt: number, due: number, lapses = 0, ease = 2.5) => ({
  id, bookId, page, createdAt, srs: { due, intervalDays: 0, ease, reps: 0, lapses },
});
const titles: Record<string, string> = { b1: 'Zebra', b2: 'Apple' };

describe('review view', () => {
  const items = [item('a', 'b1', 9, 1, 30, 0, 2.9), item('b', 'b2', 2, 3, 10, 2, 2.1), item('c', 'b1', 1, 2, 20, 2, 1.9)];
  const ids = (list: { id: string }[]) => list.map((r) => r.id);
  const titleOf = (id: string) => titles[id];

  it('sorts by due date, newest, hardest, easiest and book then page', () => {
    expect(ids(sortReview(items, 'due', titleOf))).toEqual(['b', 'c', 'a']);
    expect(ids(sortReview(items, 'newest', titleOf))).toEqual(['b', 'c', 'a']);
    expect(ids(sortReview(items, 'hardest', titleOf))).toEqual(['c', 'b', 'a']);
    expect(ids(sortReview(items, 'easiest', titleOf))).toEqual(['a', 'b', 'c']);
    expect(ids(sortReview(items, 'book', titleOf))).toEqual(['b', 'c', 'a']);
  });

  it('groups by book title and keeps the given order inside each book', () => {
    const groups = groupReviewByBook(sortReview(items, 'due', titleOf), titleOf);
    expect(groups.map((g) => g.title)).toEqual(['Apple', 'Zebra']);
    expect(ids(groups[1].items)).toEqual(['c', 'a']);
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
