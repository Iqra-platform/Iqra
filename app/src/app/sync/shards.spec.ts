import { shardFor } from './shards';

describe('shardFor', () => {
  it('routes PDF and EPUB positions to lightweight shards', () => {
    expect(shardFor('positions', { id: 'pdf:device', bookId: 'pdf' } as never)).toBe('positions.json');
    expect(shardFor('positions', { id: 'epub-book:device', bookId: 'epub-book' } as never)).toBe('epub-positions.json');
    expect(shardFor('annotations', { id: 'note', bookId: 'pdf' } as never)).toBe('book-pdf.json');
  });

  it('maps sessions to a UTC year-month file', () => {
    expect(shardFor('sessions', { startedAt: Date.UTC(2026, 10, 30, 23) } as never)).toBe(
      'sessions-2026-11.json',
    );
  });

  it('keeps the language notebook in review.json', () => {
    expect(shardFor('review', { id: 'r' } as never)).toBe('review.json');
  });
});
