import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../../auth/auth.service';
import { FakeAuthService } from '../../auth/fake-auth.service';
import { CLOCK } from '../../core/clock';
import { DB, IqraDb } from '../../core/db';
import { newId } from '../../core/ids';
import type { Book } from '../../core/models';
import { DRIVE_ADAPTER } from '../../sync/drive-adapter';
import { FakeDrive } from '../../sync/fake-drive';
import { COPY } from '../../ui/copy';
import { BookDetailsService } from './book-details.service';
import { BookDetailsSheetComponent } from './book-details.sheet';

function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book-1',
    deviceId: 'device-a',
    updatedAt: 1000,
    title: 'Kitab',
    author: 'Author',
    driveFileId: 'drive-1',
    fileName: 'kitab.pdf',
    sizeBytes: 18.4 * 1024 * 1024,
    sha256: 'abc',
    pageCount: 502,
    outline: [],
    language: 'en',
    direction: 'ltr',
    addedAt: 1000,
    status: 'to-read',
    categoryIds: [],
    tags: [],
    progressMode: 'last-page',
    pageMode: 'swipe',
    lastPageReached: 0,
    ...overrides,
  };
}

describe('BookDetailsSheetComponent', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<BookDetailsSheetComponent>;
  let el: HTMLElement;
  let details: BookDetailsService;

  beforeEach(async () => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      imports: [BookDetailsSheetComponent],
      providers: [
        provideRouter([]),
        { provide: DB, useValue: db },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: CLOCK, useValue: { now: () => 5000 } },
        { provide: DRIVE_ADAPTER, useValue: new FakeDrive() },
      ],
    });
    await db.books.put(makeBook());
    details = TestBed.inject(BookDetailsService);
    fixture = TestBed.createComponent(BookDetailsSheetComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    details.open('book-1', 'details');
    await waitFor(() => el.querySelector('#bd-title') !== null);
  });

  afterEach(async () => {
    await db.delete();
  });

  /** Polls until the DOM reflects a database read or a live query. */
  async function waitFor(check: () => boolean | Promise<boolean>): Promise<void> {
    await vi.waitFor(async () => {
      fixture.detectChanges();
      expect(await check()).toBe(true);
    });
    fixture.detectChanges();
  }

  function input(id: string): HTMLInputElement {
    return el.querySelector<HTMLInputElement>(`#${id}`)!;
  }

  function buttonByText(text: string): HTMLButtonElement {
    const found = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text);
    if (!found) throw new Error(`No button "${text}"`);
    return found;
  }

  function click(button: HTMLElement): void {
    button.click();
    fixture.detectChanges();
  }

  async function save(): Promise<void> {
    click(buttonByText(COPY.details.save));
    await waitFor(() => details.openBook() === null);
  }

  it('saves a changed title and keeps dir="auto" on the title input', async () => {
    const titleInput = input('bd-title');
    expect(titleInput.getAttribute('dir')).toBe('auto');

    titleInput.value = 'كليلة ودمنة';
    titleInput.dispatchEvent(new Event('input'));
    await save();

    const stored = await db.books.get('book-1');
    expect(stored?.title).toBe('كليلة ودمنة');
  });

  it('saves a rating from the slider and supports clearing it', async () => {
    details.open('book-1');
    fixture.detectChanges();
    click(buttonByText(COPY.details.addReview));
    await waitFor(() => !!input('bd-rating'));
    const slider = input('bd-rating');
    expect(slider.min).toBe('1');
    expect(slider.max).toBe('10');
    slider.value = '7';
    slider.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelector('.rate-value')?.textContent).toContain(COPY.details.ratingOf(7));
    await save();
    expect((await db.books.get('book-1'))?.rating).toBe(7);
    details.open('book-1');
    await waitFor(() => el.textContent!.includes(COPY.details.editReview));
    click(buttonByText(COPY.details.editReview));
    await waitFor(() => !!el.querySelector('.clear-rating'));
    click(buttonByText('Clear rating'));
    await save();
    expect((await db.books.get('book-1'))?.rating).toBeUndefined();
    expect(el.querySelector('#bd-reading, #bd-file-lbl')).toBeNull();
  });

  it('adds a category using the form and saves it on the book', async () => {
    click(el.querySelector<HTMLButtonElement>('.add-category')!);
    const field = el.querySelector<HTMLInputElement>('.category-entry input')!;
    field.value = '  Science  ';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    click(buttonByText(COPY.categoryBar.add));
    await waitFor(() => buttonByText('Science').getAttribute('aria-pressed') === 'true');
    await save();
    const category = (await db.categories.toArray())[0];
    expect(category.name).toBe('Science');
    expect((await db.books.get('book-1'))?.categoryIds).toEqual([category.id]);
  });

  it('confirms before resetting a finished book and keeps its annotations and reading history', async () => {
    const bookId = 'book-1';
    const meta = { bookId, deviceId: 'remote', updatedAt: 1000 };
    await db.books.put(makeBook({ status: 'finished', finishedAt: 1000, lastPageReached: 2, progressMode: 'marked', pageCount: 2 }));
    await db.positions.put({ ...meta, id: 'book-1:remote', page: 2, offset: 0.5, view: 'page', zoom: 1 });
    await db.readMarks.bulkPut([1, 2].map((page) => ({ ...meta, id: `book-1:${page}`, page, read: true })));
    await db.annotations.put({ ...meta, id: 'note', type: 'side-note', body: 'Keep this', page: 2, tags: [], createdAt: 1000 });
    await db.sessions.put({ ...meta, id: 'session', startedAt: 1000, endedAt: 7000, activeMs: 6000, pagesRead: [2] });
    await waitFor(() => details.openBook()?.status === 'finished');

    click(buttonByText(COPY.status.reading));
    click(buttonByText(COPY.details.save));
    await waitFor(() => el.textContent!.includes(COPY.reread.title));
    click(buttonByText(COPY.common.cancel));
    expect((await db.books.get(bookId))?.status).toBe('finished');
    expect((await db.readMarks.get('book-1:2'))?.read).toBe(true);

    click(buttonByText(COPY.details.save));
    await waitFor(() => el.textContent!.includes(COPY.reread.title));
    click(buttonByText(COPY.reread.confirm));
    await waitFor(() => details.openBook() === null);
    expect(await db.books.get(bookId)).toMatchObject({ status: 'reading', lastPageReached: 0, finishedAt: undefined });
    expect((await db.positions.get('book-1:remote'))?.deleted).toBe(true);
    expect((await db.readMarks.toArray()).map((mark) => mark.read)).toEqual([false, false]);
    expect((await db.annotations.get('note'))?.body).toBe('Keep this');
    expect((await db.sessions.get('session'))?.pagesRead).toEqual([2]);
  });

  it('does not show tag editing and keeps existing book tags on save', async () => {
    const book = (await db.books.get('book-1'))!;
    await db.books.put({ ...book, tags: ['big-question'] });
    expect(el.querySelector('#bd-tags-lbl')).toBeNull();
    input('bd-title').value = 'New title';
    input('bd-title').dispatchEvent(new Event('input'));
    await save();
    expect((await db.books.get('book-1'))?.tags).toEqual(['big-question']);
  });

  it('discards edits and leaves the store unchanged on Cancel', async () => {
    input('bd-title').value = 'Changed';
    input('bd-title').dispatchEvent(new Event('input'));
    click(buttonByText(COPY.common.cancel));
    await waitFor(() => details.openBook() === null);

    const stored = await db.books.get('book-1');
    expect(stored?.title).toBe('Kitab');
    expect(stored?.rating).toBeUndefined();
  });

  it('keeps a written review when information is edited and recognizes a review without a rating', async () => {
    details.open('book-1', 'review');
    await waitFor(() => !!el.querySelector('#bd-review'));
    const review = el.querySelector<HTMLTextAreaElement>('#bd-review')!;
    review.value = 'Worth reading';
    review.dispatchEvent(new Event('input'));
    await save();

    details.open('book-1');
    await waitFor(() => el.textContent!.includes(COPY.details.editReview));
    click(buttonByText(COPY.details.editInfo));
    await waitFor(() => !!input('bd-title'));
    input('bd-title').value = 'New title';
    input('bd-title').dispatchEvent(new Event('input'));
    await save();
    expect(await db.books.get('book-1')).toMatchObject({ title: 'New title', review: 'Worth reading' });
  });

  it('toggles a favorite from the menu without changing categories', async () => {
    await db.books.put(makeBook({ categoryIds: ['cat-1'] }));
    details.open('book-1');
    await waitFor(() => el.textContent!.includes(COPY.details.addFavorite));
    click(buttonByText(COPY.details.addFavorite));
    await waitFor(() => details.openBook() === null);
    expect(await db.books.get('book-1')).toMatchObject({ favorite: true, categoryIds: ['cat-1'] });

    details.open('book-1');
    await waitFor(() => el.textContent!.includes(COPY.details.removeFavorite));
    click(buttonByText(COPY.details.removeFavorite));
    await waitFor(() => details.openBook() === null);
    expect(await db.books.get('book-1')).toMatchObject({ favorite: false, categoryIds: ['cat-1'] });
  });

  it('shows the lazily loaded stats from the action menu', async () => {
    details.open('book-1');
    await waitFor(() => el.textContent!.includes(COPY.details.viewStats));
    click(buttonByText(COPY.details.viewStats));
    await waitFor(() => el.querySelector('iqra-book-stats') !== null);
    expect(el.querySelector('#bd-title')).toBeNull();
  });

  it('opens on the Stats tab when asked', async () => {
    details.close();
    await waitFor(() => details.openBook() === null);
    details.open('book-1', 'stats');
    await waitFor(() => el.querySelector('iqra-book-stats') !== null);
  });

  it('copies and downloads per-book Markdown from the action menu', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await db.annotations.put({
      id: 'a1', bookId: 'book-1', deviceId: 'dev', page: 4, type: 'highlight',
      text: { page: 4, start: { item: 0, offset: 0 }, end: { item: 0, offset: 30 }, quote: 'A calm sentence worth keeping.', rects: [] }, body: 'My reflection', tags: ['focus'],
      createdAt: 1000, updatedAt: 1000,
    });
    details.open('book-1');
    await waitFor(() => el.querySelector('[data-testid="book-copy-markdown"]') !== null);

    click(el.querySelector<HTMLButtonElement>('[data-testid="book-copy-markdown"]')!);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const md = writeText.mock.calls[0][0] as string;
    expect(md).toContain('# Kitab');
    expect(md).toContain('> A calm sentence worth keeping.');
    expect(md).toContain('My reflection');

    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-md');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickAnchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      click(el.querySelector<HTMLButtonElement>('[data-testid="book-download-markdown"]')!);
      await vi.waitFor(() => expect(createUrl).toHaveBeenCalledOnce());
      expect(clickAnchor).toHaveBeenCalledOnce();
    } finally {
      createUrl.mockRestore();
      revokeUrl.mockRestore();
      clickAnchor.mockRestore();
    }
  });
});
