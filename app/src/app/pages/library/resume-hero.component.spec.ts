import { describe, expect, it } from 'vitest';
import type { Book, Position } from '../../core/models';
import { resumeFacts } from './resume-hero.component';

const book = (over: Partial<Book> = {}): Book =>
  ({
    id: 'b1', format: 'pdf', pageCount: 300, lastPageReached: 40, lastOpenedAt: 1_000,
    outline: [{ key: '0', title: 'One', page: 1, children: [] }, { key: '1', title: 'The Dry Season', page: 100, children: [] }],
    ...over,
  }) as unknown as Book;
const pos = (deviceId: string, page: number, updatedAt: number, deleted = false): Position =>
  ({ id: `b1:${deviceId}`, bookId: 'b1', page, offset: 0, zoom: 1, view: 'page', updatedAt, deviceId, deleted }) as Position;

describe('resumeFacts', () => {
  it('uses the newest live position, its chapter and whether it came from this device', () => {
    const f = resumeFacts(book(), [pos('me', 120, 2_000), pos('phone', 132, 3_000), pos('old', 290, 9_000, true)], 'me');
    expect(f).toEqual({ page: 132, chapter: 'The Dry Season', lastReadAt: 3_000, elsewhere: true });
    expect(resumeFacts(book(), [pos('me', 132, 3_000)], 'me').elsewhere).toBe(false);
  });

  it('falls back to the furthest page opened, and shows no page for an EPUB', () => {
    expect(resumeFacts(book(), [], 'me')).toEqual({ page: 40, chapter: 'One', lastReadAt: 1_000, elsewhere: false });
    expect(resumeFacts(book({ lastPageReached: 0 }), [], 'me')).toMatchObject({ page: 1, chapter: 'One' });
    expect(resumeFacts(book({ lastPageReached: 0, lastOpenedAt: undefined }), [], 'me')).toMatchObject({ page: null });
    expect(resumeFacts(book({ format: 'epub' }), [pos('me', 3, 2_000)], 'me')).toMatchObject({ page: null, chapter: null });
  });
});
