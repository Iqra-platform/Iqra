import { groupNotesByBook, savedNotesSort, savedNotesView, saveNotesSort, saveNotesView, sortNotes } from './notes-view';

const row = (id: string, book: string, createdAt: number, page: number, updatedAt = createdAt) => ({
  a: { id, createdAt, updatedAt, page },
  book: { id: book, title: book === 'b1' ? 'Zebra' : 'Apple' },
});

describe('notes view', () => {
  const rows = [row('x', 'b1', 10, 9, 50), row('y', 'b2', 30, 4), row('z', 'b1', 20, 2)];
  const ids = (list: { a: { id: string } }[]) => list.map((r) => r.a.id);

  afterEach(() => localStorage.clear());

  it('sorts by newest, oldest, last edit, and book then page', () => {
    expect(ids(sortNotes(rows, 'newest'))).toEqual(['y', 'z', 'x']);
    expect(ids(sortNotes(rows, 'oldest'))).toEqual(['x', 'z', 'y']);
    expect(ids(sortNotes(rows, 'edited'))).toEqual(['x', 'y', 'z']);
    expect(ids(sortNotes(rows, 'book'))).toEqual(['y', 'z', 'x']);
  });

  it('groups by book with page order inside, and the sort orders the books', () => {
    const newest = groupNotesByBook(rows, 'newest');
    expect(newest.map((g) => g.book.id)).toEqual(['b2', 'b1']);
    expect(ids(newest[1].items)).toEqual(['z', 'x']);
    expect(groupNotesByBook(rows, 'oldest').map((g) => g.book.id)).toEqual(['b1', 'b2']);
    expect(groupNotesByBook(rows, 'edited').map((g) => g.book.id)).toEqual(['b1', 'b2']);
    expect(groupNotesByBook(rows, 'book').map((g) => g.book.title)).toEqual(['Apple', 'Zebra']);
  });

  it('remembers the view and sort on the device, ignoring unknown values', () => {
    expect(savedNotesView()).toBe('stream');
    expect(savedNotesSort()).toBe('newest');
    saveNotesView('book');
    saveNotesSort('edited');
    expect(savedNotesView()).toBe('book');
    expect(savedNotesSort()).toBe('edited');
    localStorage.setItem('iqra.device.notes.sort', '"bogus"');
    expect(savedNotesSort()).toBe('newest');
  });
});
