import { CoverCache } from '../books/cover-cache';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesService } from '../books/files.service';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { devicePrefKey } from '../core/device-prefs';
import { newId } from '../core/ids';
import type { Book } from '../core/models';
import { ToastService } from '../ui/toast.service';
import { ReviewPage } from './review.page';
import { ReviewService } from './review.service';

const NOW = 10 * 86_400_000;

function book(id: string, title: string): Book {
  return { id, title, author: '', updatedAt: 1, deviceId: 'd', pageCount: 9, outline: [], categoryIds: [], tags: [] } as unknown as Book;
}

describe('ReviewPage', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<ReviewPage>;
  let reviews: ReviewService;
  const open = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(el().querySelectorAll('[data-testid="review-item"]'));
  /** Opens a card's ⋯ menu and returns its row named `label`. */
  const menuItem = async (card: Element, label: string) => {
    card.querySelector<HTMLButtonElement>('[data-testid="review-more"]')!.click();
    await settle();
    return [...el().querySelectorAll<HTMLButtonElement>('[data-testid="review-menu"] .set-row, f-sheet .set-row.danger')].find((b) => b.textContent?.trim() === label)!;
  };
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  async function seed() {
    await db.books.bulkPut([book('b1', 'Dune'), book('b2', 'Kalila')]);
    await reviews.add({ text: 'serendipity', translation: 'صدفة', sourceLang: 'en', bookId: 'b1', page: 3, context: 'A happy serendipity.' });
    await reviews.add({ text: 'break the ice', translation: 'كسر الجليد', sourceLang: 'en', bookId: 'b2', page: 5, context: '' });
    await reviews.add({ text: 'كتاب', translation: 'book', sourceLang: 'ar', bookId: 'b2', page: 6, context: '' });
  }

  beforeEach(() => {
    open.mockClear();
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CoverCache, useValue: { get: () => () => undefined } }, { provide: DB, useValue: db }, { provide: FilesService, useValue: { openBook: open } }, { provide: CLOCK, useValue: { now: () => NOW } }],
    });
    reviews = TestBed.inject(ReviewService);
  });
  afterEach(async () => {
    localStorage.removeItem(devicePrefKey('reviewDailyLimit'));
    TestBed.resetTestingModule();
    await db.delete();
  });

  async function create() {
    fixture = TestBed.createComponent(ReviewPage);
    fixture.detectChanges();
    await settle();
  }

  it('shows helpful copy when nothing is saved', async () => {
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(el().querySelector('[data-testid="review-empty"]')?.textContent).toContain('Save a word, highlight, or note to Review');
    });
    expect(el().querySelector('[data-testid="start-practice"]')).toBeNull();
  });

  it('shows the saved daily limit while keeping all due rows visible', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => { await settle(); expect(rows()).toHaveLength(3); });
    reviews.setDailyLimit(1);
    await settle();
    expect(el().querySelector('[data-testid="start-practice"]')?.textContent).toContain('1 due today');
    expect(el().querySelector('[data-testid="review-deferred"]')?.textContent).toContain('2 due cards');
    expect(rows()).toHaveLength(3);
  });

  it('keeps translation context collapsed until requested and shows it in place', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
    const context = el().querySelector<HTMLDetailsElement>('details.context')!;
    expect(context.open).toBe(false);
    context.querySelector('summary')!.click();
    expect(context.open).toBe(true);
    expect(context.textContent).toContain('A happy serendipity.');
    context.querySelector('summary')!.click();
    expect(context.open).toBe(false);
  });

  it('lists saved items and filters with multi-select chips and by book; there is no search box', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
    expect(el().querySelector('input[type="search"]')).toBeNull();
    const chip = (name: string) => Array.from(el().querySelectorAll<HTMLButtonElement>('.chips .chip')).find((b) => b.firstChild?.textContent?.trim() === name)!;
    expect(Array.from(el().querySelectorAll('.chips .chip')).map((b) => b.textContent?.trim())).toEqual(['All 3', 'Notes 0', 'Highlights 0', 'Words 2', 'Sentences 1']); // every kind shows, even at 0
    chip('Sentences').click();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('break the ice');
    chip('Words').click();
    await settle();
    expect(rows()).toHaveLength(3);
    expect(chip('All').getAttribute('aria-pressed')).toBe('false');
    chip('All').click();
    await settle();
    expect(chip('Words').getAttribute('aria-pressed')).toBe('false');
    el().querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!.click();
    await settle();
    const kalila = [...el().querySelectorAll<HTMLButtonElement>('[data-testid="book-option"]')]
      .find((option) => option.textContent?.trim() === 'Kalila')!;
    kalila.click();
    await settle();
    el().querySelector<HTMLButtonElement>('iqra-book-picker .done')!.click();
    await settle();
    expect(rows()).toHaveLength(2);
    chip('Sentences').click();
    await settle();
    const practice = el().querySelector<HTMLButtonElement>('[data-testid="start-practice"]')!;
    expect(practice.textContent).toContain('1 due today');
    practice.click();
    await settle();
    expect(el().querySelector('iqra-practice')?.textContent).toContain('break the ice');
    expect(el().querySelector('iqra-practice')?.textContent).not.toContain('serendipity');
  });

  it('lists highlights and notes under their chips, without a translation line', async () => {
    await seed();
    const anchor = { page: 2, start: { item: 0, offset: 0 }, end: { item: 0, offset: 5 }, rects: [], quote: 'A quoted line' };
    const base = { bookId: 'b1', page: 2, tags: [], createdAt: 1, updatedAt: 1, deviceId: 'd', text: anchor };
    await reviews.addAnnotation({ ...base, id: 'h1', type: 'highlight', color: 'yellow' });
    await reviews.addAnnotation({ ...base, id: 'n1', type: 'note', body: 'Why?' });
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(5);
    });
    const chip = (name: string) => Array.from(el().querySelectorAll<HTMLButtonElement>('.chips .chip')).find((b) => b.firstChild?.textContent?.trim() === name)!;
    chip('Notes').click();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Why?');
    expect(rows()[0].querySelector('.tr')).toBeNull();
    chip('Highlights').click();
    await settle();
    expect(rows()).toHaveLength(2);
  });

  it('deleting shows Undo, and Undo brings the item back', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
    (await menuItem(rows()[0], 'Delete')).click();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(2);
    });
    const toast = TestBed.inject(ToastService);
    expect(toast.current()?.message).toBe('Deleted');
    toast.undo();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
  });

  it('edits an item through the sheet', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
    const item = (await db.review.toArray()).find((r) => r.text === 'serendipity')!;
    const card = rows().find((row) => row.querySelector('.text')?.textContent?.trim() === item.text)!;
    (await menuItem(card, 'Edit')).click();
    await settle();
    const fields = el().querySelectorAll<HTMLTextAreaElement>('.field textarea');
    expect(fields).toHaveLength(2);
    const [translation, note] = fields;
    translation.value = 'A happy accident';
    translation.dispatchEvent(new Event('input'));
    note.value = 'Remember this';
    note.dispatchEvent(new Event('input'));
    const tag = el().querySelector<HTMLInputElement>('iqra-tag-input input')!;
    tag.value = 'Vocabulary';
    tag.dispatchEvent(new Event('input'));
    tag.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    el().querySelector<HTMLButtonElement>('[data-testid="save-edit"]')!.click();
    await vi.waitFor(async () => {
      await settle();
      expect(await db.review.get(item.id)).toMatchObject({
        text: item.text, translation: 'A happy accident', note: 'Remember this', tags: ['vocabulary'],
      });
      expect(el().querySelector('[data-testid="save-edit"]')).toBeNull();
    });
    el().querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!.click();
    await settle();
    const button = (label: string) => [...el().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim() === label)!;
    button('Tags').click();
    await settle();
    await vi.waitFor(async () => { await settle(); expect(button('vocabulary')).toBeDefined(); });
    button('vocabulary').click();
    button('Done').click();
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Remember this');
  });

  it('Open in book opens the book at the saved page', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
    });
    (await menuItem(rows().find((r) => r.textContent?.includes('serendipity'))!, 'Open in book')).click();
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }), { page: 3 });
  });

  it('Practice starts a session with the due items and offers no direction choice', async () => {
    await seed();
    await create();
    await vi.waitFor(async () => {
      await settle();
      expect(el().querySelector('[data-testid="start-practice"]')?.textContent).toContain('3 due today');
    });
    expect(el().querySelector('.review-tools [role="radio"], .practice-row [role="radio"]')).toBeNull();
    el().querySelector<HTMLButtonElement>('[data-testid="start-practice"]')!.click();
    await settle();
    expect(el().querySelector('iqra-practice [data-testid="progress"]')?.textContent).toBe('0 of 3');
  });
  it('lists cards under Overdue, Due now and Later with no sort or view button', async () => {
    await seed();
    const later = (await db.review.toArray()).find((r) => r.text === 'كتاب')!;
    await db.review.put({ ...later, srs: { ...later.srs, due: NOW + 3 * 86_400_000 } });
    const old = (await db.review.toArray()).find((r) => r.text === 'break the ice')!;
    await db.review.put({ ...old, srs: { ...old.srs, due: NOW - 3 * 86_400_000 } });
    await create();
    const headers = () => [...el().querySelectorAll('[data-testid="review-group"]')].map((h) => h.textContent!.trim());
    await vi.waitFor(async () => {
      await settle();
      expect(rows()).toHaveLength(3);
      expect(headers()).toEqual(['Overdue · 1', 'Due now · 1', 'Later · 1']);
    });
    expect(rows()[0].textContent).toContain('break the ice');
    expect(el().querySelector('[data-testid="item-due"]')).toBeNull();
    expect(el().querySelector('[data-testid="review-sort"]')).toBeNull();
  });

  it('saves an optional question on a highlight, shows it on the card and asks it first in practice', async () => {
    await db.books.put(book('b1', 'Dune'));
    await db.annotations.put({ id: 'h1', bookId: 'b1', type: 'highlight', page: 2, tags: [], deviceId: 'd', updatedAt: 1, createdAt: 1,
      text: { page: 2, start: { item: 0, offset: 0 }, end: { item: 0, offset: 1 }, rects: [], quote: 'Fear is the mind-killer.' } } as never);
    await reviews.addAnnotation((await db.annotations.get('h1'))!);
    await create();
    await vi.waitFor(async () => { await settle(); expect(rows()).toHaveLength(1); });
    (await menuItem(rows()[0], 'Edit question, note and tags')).click();
    await settle();
    const q = el().querySelector<HTMLTextAreaElement>('[data-testid="question-input"]')!;
    q.value = 'What kills the mind?';
    q.dispatchEvent(new Event('input'));
    el().querySelector<HTMLButtonElement>('[data-testid="save-edit"]')!.click();
    await vi.waitFor(async () => {
      await settle();
      expect(rows()[0].querySelector('[data-testid="item-question"]')?.textContent).toContain('What kills the mind?');
    });
    el().querySelector<HTMLButtonElement>('[data-testid="start-practice"]')!.click();
    await settle();
    expect(el().querySelector('iqra-practice [data-testid="question"]')?.textContent).toBe('What kills the mind?');
    expect(el().querySelector('iqra-practice [data-testid="whole-text"]')).toBeNull();
    el().querySelector<HTMLButtonElement>('iqra-practice [data-testid="flip"]')!.click();
    await settle();
    expect(el().querySelector('iqra-practice [data-testid="whole-text"]')?.textContent).toContain('Fear is the mind-killer.');
  });

  it('swiping a due card toward the end snoozes it for 2 days with Undo', async () => {
    await db.books.put(book('b1', 'Dune'));
    await reviews.add({ text: 'serendipity', translation: 'صدفة', sourceLang: 'en', bookId: 'b1', page: 3, context: '' });
    await create();
    const headers = () => [...el().querySelectorAll('[data-testid="review-group"]')].map((h) => h.textContent!.trim());
    await vi.waitFor(async () => {
      await settle();
      expect(headers()).toEqual(['Due now · 1']);
    });
    const li = el().querySelector<HTMLElement>('li.swipe')!;
    Object.defineProperty(li, 'clientWidth', { configurable: true, value: 300 });
    const ev = (type: string, x: number) => new PointerEvent(type, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 100, bubbles: true });
    li.dispatchEvent(ev('pointerdown', 100));
    li.dispatchEvent(ev('pointermove', 170));
    li.dispatchEvent(ev('pointermove', 240));
    li.dispatchEvent(ev('pointerup', 240));
    await vi.waitFor(async () => {
      await settle();
      expect(headers()).toEqual(['Later · 1']);
    });
    const toast = TestBed.inject(ToastService);
    expect(toast.current()?.message).toBe('Snoozed for 2 days');
    toast.undo();
    await vi.waitFor(async () => {
      await settle();
      expect(headers()).toEqual(['Due now · 1']);
    });
  });

  it('Show in Notes opens Notes at the card\'s source note', async () => {
    await db.books.put(book('b1', 'Dune'));
    await db.annotations.put({ id: 'h1', bookId: 'b1', type: 'highlight', page: 2, tags: [], deviceId: 'd', updatedAt: 1, createdAt: 1,
      text: { page: 2, start: { item: 0, offset: 0 }, end: { item: 0, offset: 1 }, rects: [], quote: 'Fear' } } as never);
    await reviews.addAnnotation((await db.annotations.get('h1'))!);
    const router = TestBed.inject(Router);
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await create();
    await vi.waitFor(async () => { await settle(); expect(rows()).toHaveLength(1); });
    (await menuItem(rows()[0], 'Show in Notes')).click();
    expect(nav).toHaveBeenCalledWith(['/notes'], { queryParams: { book: 'b1', note: 'h1' } });
  });
});
