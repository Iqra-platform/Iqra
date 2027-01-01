import { CoverCache } from '../books/cover-cache';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import type { Annotation, Book } from '../core/models';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { FakeDrive } from '../sync/fake-drive';
import { COPY } from '../ui/copy';
import { ViewportLayout } from '../core/viewport-layout';
import { ToastService } from '../ui/toast.service';
import { NotesPage } from './notes.page';

function makeBook(id: string, title: string): Book {
  return {
    id, deviceId: 'dev', updatedAt: 1, title, author: 'A', driveFileId: 'drive-' + id, fileName: id + '.pdf', sizeBytes: 1,
    sha256: id, pageCount: 50, outline: [], language: 'en', direction: 'ltr', addedAt: 1, status: 'to-read', categoryIds: [],
    tags: [], progressMode: 'last-page', pageMode: 'swipe', lastPageReached: 0,
  };
}

function makeAnn(over: Partial<Annotation> & Pick<Annotation, 'id' | 'bookId' | 'type'>): Annotation {
  return { deviceId: 'dev', updatedAt: 1, tags: [], createdAt: 1, ...over };
}

const anchor = (q: string) => ({ page: 3, start: { item: 0, offset: 0 }, end: { item: 0, offset: 1 }, rects: [{ x: 0.1, y: 0.4, w: 0.2, h: 0.02 }], quote: q });

describe('NotesPage', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<NotesPage>;
  let el: HTMLElement;

  async function waitFor(check: () => boolean): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(check()).toBe(true);
    });
  }
  async function create(): Promise<void> {
    fixture = TestBed.createComponent(NotesPage);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await waitFor(() => el.querySelector('.card, .empty') !== null);
  }
  const cards = () => [...el.querySelectorAll<HTMLElement>('.card')];
  /** Opens a card's ⋯ menu and returns its row named `label`, or undefined. */
  const menuItem = async (card: HTMLElement, label: string) => {
    card.querySelector<HTMLButtonElement>('[data-testid="note-more"]')!.click();
    await waitFor(() => !!el.querySelector('[data-testid="note-menu"]'));
    return [...el.querySelectorAll<HTMLButtonElement>('f-sheet .set-row')].find((b) => b.textContent?.trim() === label);
  };
  const rows = cards;

  beforeEach(async () => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [
        { provide: CoverCache, useValue: { get: () => () => undefined } },
        provideRouter([{ path: 'notes', component: NotesPage }]),
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => 5000 } },
        { provide: DRIVE_ADAPTER, useValue: new FakeDrive() },
      ],
    });
    await db.books.bulkPut([makeBook('b1', 'Darwin Letters'), makeBook('b2', 'Origin')]);
    await db.bookFiles.put({ bookId: 'b1', blob: new Blob(['%PDF']) } as never);
  });

  afterEach(async () => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('shows the empty state when there are no annotations', async () => {
    await create();
    expect(el.querySelector('.empty')!.textContent).toContain(COPY.annotations.hubEmpty);
  });

  it('renders cards with relative time and a full-date tooltip, the newest book first, with no view or sort button', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, color: 'green', text: anchor('natural selection'), createdAt: 5000 - 3 * 86_400_000 }),
      makeAnn({ id: 'n1', bookId: 'b2', type: 'note', page: 2, body: 'think about this', text: anchor('quote'), createdAt: 5000 - 120_000 }),
    ]);
    await create();
    await waitFor(() => cards().length === 2);
    expect(cards()[0].textContent).toContain('think about this');
    expect(el.querySelector('.group-head strong')!.textContent).toBe('Origin');
    expect(el.querySelector('[data-testid="notes-sort"]')).toBeNull();
    expect(cards()[0].querySelector('time')!.textContent).toBe('2 minutes ago');
    expect(cards()[1].querySelector('time')!.textContent).toBe('3 days ago');
    expect(cards()[1].querySelector('time')!.getAttribute('title')).toBeTruthy();
  });

  it('typing in the search narrows the results, and no match shows the no-results text', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }),
      makeAnn({ id: 'n1', bookId: 'b2', type: 'note', page: 2, body: 'think about this', text: anchor('quote') }),
    ]);
    await create();
    await waitFor(() => rows().length === 2);
    const input = el.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = 'think';
    input.dispatchEvent(new Event('input'));
    await waitFor(() => rows().length === 1);
    expect(rows()[0].textContent).toContain('think about this');
    input.value = 'zzzz';
    input.dispatchEvent(new Event('input'));
    await waitFor(() => el.querySelector('.empty') !== null);
    expect(el.querySelector('.empty')!.textContent).toContain(COPY.annotations.hubNoResults);
  });

  it('a type chip and a tag chip filter', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, tags: ['big-question'], text: anchor('natural selection') }),
      makeAnn({ id: 'n1', bookId: 'b2', type: 'note', page: 2, body: 'think about this', text: anchor('quote') }),
    ]);
    await create();
    await waitFor(() => rows().length === 2);
    const chip = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('.chip')].find((c) => c.firstChild?.textContent?.trim() === label)!;
    chip(COPY.annotations.filters.notes).click();
    await waitFor(() => rows().length === 1);
    chip(COPY.annotations.filters.notes).click();
    el.querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!.click();
    await waitFor(() => !!chip('Tags'));
    chip('Tags').click();
    await waitFor(() => !!el.querySelector('[aria-label="Search tags"]'));
    [...el.querySelectorAll<HTMLButtonElement>('.opt')].find((o) => o.textContent?.trim() === 'big-question')!.click();
    el.querySelector<HTMLButtonElement>('.done')!.click();
    await waitFor(() => rows().length === 1 && rows()[0].textContent!.includes('natural selection'));
  });

  it('presets the filter from ?book and ?type, and the Notes tab (no params) clears them', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }),
      makeAnn({ id: 'n1', bookId: 'b1', type: 'note', page: 2, body: 'a note', text: anchor('q') }),
      makeAnn({ id: 'h2', bookId: 'b2', type: 'highlight', page: 3, text: anchor('other book') }),
    ]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/notes?book=b1&type=highlight');
    await create();
    await waitFor(() => rows().length === 1);
    expect(rows()[0].textContent).toContain('natural selection');
    expect(el.querySelector('[data-testid="book-picker"]')!.textContent?.trim()).toBe('Filters \u00b7 1');

    await router.navigateByUrl('/notes');
    await waitFor(() => rows().length === 3);
    expect(el.querySelector('[data-testid="book-picker"]')!.textContent?.trim()).toBe('Filters');
  });

  it('Clear all removes the preset book filter after Done', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }),
      makeAnn({ id: 'h2', bookId: 'b2', type: 'highlight', page: 3, text: anchor('other book') }),
    ]);
    await TestBed.inject(Router).navigateByUrl('/notes?book=b1');
    await create();
    await waitFor(() => rows().length === 1);
    el.querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!.click();
    const clear = () => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === 'Clear all');
    await waitFor(() => !!clear());
    clear()!.click();
    expect(rows()).toHaveLength(1);
    el.querySelector<HTMLButtonElement>('.done')!.click();
    await waitFor(() => rows().length === 2);
  });

  it('types: All by default, areas count as highlights, and bookmarks are omitted from filter chips', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }),
      makeAnn({ id: 'a1', bookId: 'b1', type: 'area', page: 4, rect: { x: 0, y: 0, w: 0.5, h: 0.5 } }),
      makeAnn({ id: 'n1', bookId: 'b1', type: 'note', page: 2, body: 'a note', text: anchor('q') }),
      makeAnn({ id: 'k1', bookId: 'b1', type: 'bookmark', page: 9 }),
    ]);
    await create();
    await waitFor(() => rows().length === 4);
    const labels = () => [...el.querySelectorAll('[data-testid="type-chips"] .chip')].map((c) => c.textContent!.trim());
    expect(labels()).toEqual(['All 4', 'Highlights 2', 'Notes 1', 'Summaries 0']);
    expect(labels()).not.toContain('Areas');
    expect(labels().some((l) => l.startsWith('Bookmarks'))).toBe(false);
    expect(el.querySelector('[data-testid="type-chips"]')!.classList.contains('one-line')).toBe(true);
    expect(el.querySelector('[data-testid="type-chips"] .chip')!.getAttribute('aria-pressed')).toBe('true');
    const type = (l: string) => [...el.querySelectorAll<HTMLButtonElement>('[data-testid="type-chips"] .chip')].find((c) => c.firstChild?.textContent?.trim() === l)!;
    type('Highlights').click();
    await waitFor(() => rows().length === 2);
    expect(cards().map((c) => c.dataset['type']).sort()).toEqual(['area', 'highlight']);
    type('All').click();
    await waitFor(() => rows().length === 4);
  });

  it('opens the unified Share sheet with Copy text inside and hides standalone Copy', async () => {
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }));
    await create();
    await waitFor(() => cards().length === 1);
    expect(await menuItem(cards()[0], 'Copy text')).toBeUndefined();
    el.querySelector<HTMLButtonElement>('.close')?.click();
    cards()[0].querySelector<HTMLButtonElement>('[data-testid="note-share-quick"]')!.click();
    await waitFor(() => !!el.querySelector('[data-testid="quote-share-sheet"]'));
    expect(el.querySelector('[data-testid="quote-card-preview"]')?.textContent).toContain('natural selection');
    expect(el.querySelector('[data-testid="share-copy-text"]')?.textContent).toContain('Copy text');
    expect(el.querySelector('[data-testid="share-export-image"]')).not.toBeNull();
  });

  it('filters picker books by multiple categories and applies the selected books to Notes', async () => {
    await db.categories.bulkPut([
      { id: 'c1', deviceId: 'dev', updatedAt: 1, name: 'Fiqh', order: 0 },
      { id: 'c2', deviceId: 'dev', updatedAt: 1, name: 'History', order: 1 },
    ]);
    await db.books.bulkPut([
      { ...makeBook('b1', 'Darwin Letters'), categoryIds: ['c1'] },
      { ...makeBook('b2', 'Origin'), categoryIds: ['c2'] },
      makeBook('b3', 'Loose'),
    ]);
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('one') }),
      makeAnn({ id: 'h2', bookId: 'b2', type: 'highlight', page: 3, text: anchor('two') }),
      makeAnn({ id: 'h3', bookId: 'b3', type: 'highlight', page: 3, text: anchor('three') }),
    ]);
    await create();
    await waitFor(() => rows().length === 3);
    const picker = el.querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!;
    expect(el.querySelector('.category-rail')).toBeNull();
    picker.click();
    const options = () => [...el.querySelectorAll<HTMLButtonElement>('[data-testid="book-option"]')];
    const cat = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('.category-rail .chip')].find((c) => c.textContent!.trim() === label)!;
    await waitFor(() => options().length === 3);
    cat('Fiqh').click();
    cat('History').click();
    await waitFor(() => options().length === 2 && options().some((b) => b.textContent!.includes('Origin')));
    expect(rows()).toHaveLength(3);
    const selectAll = [...el.querySelectorAll<HTMLButtonElement>('.select-all')].find((b) => b.textContent?.trim() === 'Select all shown')!;
    selectAll.click();
    expect(rows()).toHaveLength(3);
    cat('All books').click();
    cat('Uncategorized').click();
    await waitFor(() => options().length === 1 && options()[0].textContent!.includes('Loose'));
    el.querySelector<HTMLButtonElement>('.done')!.click();
    await waitFor(() => !el.querySelector('.category-rail'));
    await waitFor(() => rows().length === 2);
    expect(picker.textContent?.trim()).toBe('Filters \u00b7 2');
    el.querySelector<HTMLButtonElement>('[aria-label="Remove book Darwin Letters"]')!.click();
    await waitFor(() => rows().length === 1 && rows()[0].textContent!.includes('two'));
  });

  it('a card shows both the selected passage and note, with independent inline expansion and card toggling', async () => {
    const long = 'word '.repeat(80);
    await db.annotations.bulkPut([
      makeAnn({ id: 'h1', bookId: 'b1', type: 'note', page: 3, text: anchor(long), body: 'my note '.repeat(60) }),
      makeAnn({ id: 'h2', bookId: 'b1', type: 'highlight', page: 4, text: anchor('short'), createdAt: 0 }),
    ]);
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await create();
    await waitFor(() => rows().length === 2);
    expect(cards()[1].querySelector('.more')).toBeNull();
    const controls = () => [...cards()[0].querySelectorAll<HTMLButtonElement>('p > .more')];
    expect(cards()[0].textContent).toContain('my note');
    expect(controls().map((b) => b.textContent?.trim())).toEqual(['Show more', 'Show more']);
    controls()[0].click();
    await waitFor(() => controls()[0].getAttribute('aria-expanded') === 'true');
    expect(controls()[1].getAttribute('aria-expanded')).toBe('false');
    (cards()[0] as HTMLElement).click();
    await waitFor(() => controls().every((b) => b.textContent?.trim() === 'Show less'));
    (cards()[0] as HTMLElement).click();
    await waitFor(() => controls().every((b) => b.textContent?.trim() === 'Show more'));
    expect(nav).not.toHaveBeenCalled();
  });

  it('"Open in book" opens the book at its page with the annotation id', async () => {
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('natural selection') }));
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await create();
    await waitFor(() => rows().length === 1);
    (await menuItem(cards()[0], 'Open in book'))!.click();
    await vi.waitFor(() => expect(nav).toHaveBeenCalledWith(['/read', 'b1'], { queryParams: { page: 3, a: 'h1' } }));
  });

  it('deletes a Notes card with Undo and keeps Delete out of its editor', async () => {
    await db.annotations.put(makeAnn({ id: 'n1', bookId: 'b1', type: 'note', page: 2, body: 'A note', text: anchor('quote') }));
    await create();
    await waitFor(() => rows().length === 1);
    (await menuItem(cards()[0], 'Edit note and tags'))!.click();
    await waitFor(() => !!el.querySelector('textarea.body'));
    expect(el.querySelector('iqra-text-editor-sheet .del')).toBeNull();
    el.querySelector<HTMLButtonElement>('iqra-text-editor-sheet .close')!.click();
    (await menuItem(cards()[0], 'Delete'))!.click();
    await waitFor(() => rows().length === 0);
    TestBed.inject(ToastService).undo();
    await waitFor(() => rows().length === 1);
  });

  it('a summary has Edit (opens the editor in place) and no Open in book', async () => {
    await db.annotations.put(makeAnn({ id: 's1', bookId: 'b1', type: 'summary', scope: { kind: 'book' }, body: 'The gist' }));
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await create();
    await waitFor(() => rows().length === 1);
    expect(await menuItem(cards()[0], 'Open in book')).toBeUndefined();
    (await menuItem(cards()[0], 'Edit note and tags'))!.click();
    await waitFor(() => el.querySelector<HTMLTextAreaElement>('textarea.body')?.value === 'The gist');
    expect(nav).not.toHaveBeenCalled();
  });
  it('opens By book, newest book first: one section per book in page order, collapsible', async () => {
    await db.annotations.bulkPut([
      makeAnn({ id: 'a', bookId: 'b1', type: 'highlight', page: 9, createdAt: 30, text: anchor('late page') }),
      makeAnn({ id: 'b', bookId: 'b1', type: 'highlight', page: 2, createdAt: 10, text: anchor('early page') }),
      makeAnn({ id: 'c', bookId: 'b2', type: 'highlight', page: 4, createdAt: 20, text: anchor('other book') }),
    ]);
    await create();
    await waitFor(() => el.querySelectorAll('.group').length === 2);
    const groups = [...el.querySelectorAll<HTMLElement>('.group')];
    expect(groups.map((g) => g.querySelector('.group-head strong')!.textContent)).toEqual(['Darwin Letters', 'Origin']);
    expect([...groups[0].querySelectorAll('.card')].map((c) => c.textContent!.includes('early page'))).toEqual([true, false]);
    expect(groups[0].querySelector('.card .book')).toBeNull();
    groups[0].querySelector<HTMLButtonElement>('.group-head')!.click();
    await waitFor(() => el.querySelectorAll('.card').length === 1);
  });

  it('adds a highlight to Review from the menu and then marks it as in Review', async () => {
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('to remember') }));
    await create();
    await waitFor(() => cards().length === 1);
    expect(cards()[0].querySelector('[data-testid="in-review"]')).toBeNull();
    (await menuItem(cards()[0], 'Add to Review'))!.click();
    await waitFor(() => !!cards()[0].querySelector('[data-testid="in-review"]'));
    expect((await db.review.toArray()).map((r) => r.annotationId)).toEqual(['h1']);
    expect((await menuItem(cards()[0], 'In Review'))!.disabled).toBe(true);
  });

  it('shows the tips once by itself and again from the help button', async () => {
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('tip') }));
    await create();
    const sheetOpen = () => !!el.querySelector('[data-testid="notes-help-sheet"]')?.closest('.panel.open');
    await waitFor(sheetOpen);
    el.querySelector<HTMLButtonElement>('.got-it')!.click();
    await waitFor(() => !sheetOpen());
    fixture.destroy();
    await create();
    await waitFor(() => cards().length === 1);
    expect(sheetOpen()).toBe(false);
    el.querySelector<HTMLButtonElement>('[data-testid="notes-help"]')!.click();
    await waitFor(sheetOpen);
  });

  it('hides swipe tips on wide web and does not auto-open them', async () => {
    const viewport = TestBed.inject(ViewportLayout);
    Object.defineProperty(viewport, 'wideWeb', { configurable: true, value: () => true });
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('desktop') }));
    await create();
    await waitFor(() => cards().length === 1);
    expect(el.querySelector('[data-testid="notes-help"]')).toBeNull();
    expect(el.querySelector('[data-testid="notes-help-sheet"]')?.closest('.panel.open')).toBeNull();
  });

  it('swiping a card toward the end adds it to Review, and toward the start deletes it', async () => {
    await db.annotations.put(makeAnn({ id: 'h1', bookId: 'b1', type: 'highlight', page: 3, text: anchor('swipe me') }));
    await create();
    await waitFor(() => cards().length === 1);
    const swipe = (dx: number) => {
      const li = el.querySelector<HTMLElement>('li.swipe')!;
      Object.defineProperty(li, 'clientWidth', { configurable: true, value: 300 });
      const ev = (type: string, x: number) => new PointerEvent(type, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 100, bubbles: true });
      li.dispatchEvent(ev('pointerdown', 150));
      li.dispatchEvent(ev('pointermove', 150 + dx / 2));
      li.dispatchEvent(ev('pointermove', 150 + dx));
      li.dispatchEvent(ev('pointerup', 150 + dx));
    };
    swipe(140);
    await waitFor(() => !!cards()[0].querySelector('[data-testid="in-review"]'));
    swipe(-140);
    await waitFor(() => cards().length === 0);
  });
});

describe('chapterTitle', () => {
  const outline = [
    { key: '1', title: 'Part One', page: 1, children: [
      { key: '1.1', title: 'Habits', page: 5, children: [] },
      { key: '1.2', title: 'Systems', page: 40, children: [] },
    ] },
    { key: '2', title: 'Part Two', page: 90, children: [] },
  ];

  it('names the deepest chapter that starts on or before the page', async () => {
    const { chapterTitle } = await import('./notes.page');
    expect(chapterTitle(outline, 60)).toBe('Systems');
    expect(chapterTitle(outline, 5)).toBe('Habits');
    expect(chapterTitle(outline, 2)).toBe('Part One');
    expect(chapterTitle(outline, 120)).toBe('Part Two');
  });

  it('is empty without an outline or a page', async () => {
    const { chapterTitle } = await import('./notes.page');
    expect(chapterTitle([], 10)).toBe('');
    expect(chapterTitle(outline, undefined)).toBe('');
  });
});
