import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UNCATEGORIZED } from '../books/library/library-query';
import type { Book, Category } from '../core/models';
import { StatsFiltersComponent } from './filters.component';

const cat = (id: string, name: string, order: number): Category => ({ id, name, order, updatedAt: 0, deviceId: 'd' });
const book = (id: string, title: string): Book => ({
  id, deviceId: 'd', updatedAt: 0, title, author: '', driveFileId: '', fileName: '', sizeBytes: 0, sha256: id, pageCount: 1, outline: [],
  language: 'en', direction: 'ltr', addedAt: 0, status: 'reading', categoryIds: [], tags: [], progressMode: 'last-page', pageMode: 'swipe', lastPageReached: 0,
});

describe('StatsFiltersComponent', () => {
  let fixture: ComponentFixture<StatsFiltersComponent>;
  let el: HTMLElement;
  let categoryEvents: (string | null)[];
  let bookEvents: string[][];

  function render(over: { categories?: Category[]; books?: Book[]; categoryId?: string | null; bookIds?: string[] } = {}): void {
    fixture = TestBed.createComponent(StatsFiltersComponent);
    el = fixture.nativeElement as HTMLElement;
    const ref = fixture.componentRef;
    ref.setInput('categories', over.categories ?? [cat('a', 'Fiqh', 0), cat('b', 'History', 9)]);
    ref.setInput('books', over.books ?? [book('b1', 'Usul al-Fiqh'), book('b2', 'كتاب الصلاة'), book('b3', 'Zad al-Maad')]);
    ref.setInput('categoryId', over.categoryId ?? null);
    ref.setInput('bookIds', over.bookIds ?? []);
    categoryEvents = [];
    bookEvents = [];
    fixture.componentInstance.categoryChange.subscribe((v) => categoryEvents.push(v));
    fixture.componentInstance.bookChange.subscribe((v) => bookEvents.push(v));
    fixture.detectChanges();
  }
  const chip = (text: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('.legend button')).find((b) => b.textContent!.trim() === text)!;
  const bookButton = () => el.querySelector<HTMLButtonElement>('[data-testid="book-picker"]')!;
  const rows = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[data-testid="book-option"]'));
  function search(text: string): void {
    const input = el.querySelector<HTMLInputElement>('[data-testid="book-search"]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.configureTestingModule({}));

  describe('category legend', () => {
    it('shows All books before the category shortcuts', () => {
      render();
      expect(Array.from(el.querySelectorAll('.legend button')).map((b) => b.textContent!.trim())).toEqual(['Fiqh', 'History', 'Uncategorized']);
      expect(bookButton().nextElementSibling?.classList.contains('legend')).toBe(true);
      expect(chip('Fiqh').querySelector<HTMLElement>('.dot')!.style.getPropertyValue('--dot')).toBe('var(--cat-1)');
      expect(chip('History').querySelector<HTMLElement>('.dot')!.style.getPropertyValue('--dot')).toBe('var(--cat-2)');
      expect(chip('Uncategorized').querySelector<HTMLElement>('.dot')!.style.getPropertyValue('--dot')).toBe('var(--accent)');
    });

    it('is hidden when there are no categories', () => {
      render({ categories: [] });
      expect(el.querySelector('.legend')?.hasAttribute('hidden')).toBe(true);
    });

    it('a click filters by that category, and a second click on it clears the filter', () => {
      render();
      chip('Fiqh').click();
      expect(categoryEvents).toEqual(['a']);
      fixture.componentRef.setInput('categoryId', 'a');
      fixture.detectChanges();
      expect(chip('Fiqh').getAttribute('aria-pressed')).toBe('true');
      chip('Fiqh').click();
      expect(categoryEvents).toEqual(['a', null]);
    });

    it('selects Uncategorized', () => {
      render({ categoryId: 'a' });
      chip('Uncategorized').click();
      expect(categoryEvents).toEqual([UNCATEGORIZED]);
    });

    it('shows category names with dir="auto"', () => {
      render();
      expect(chip('Fiqh').querySelector('[dir="auto"]')).not.toBeNull();
    });
  });

  describe('book picker', () => {
    it('keeps All books visible with removable book chips on a separate row', () => {
      render();
      expect(bookButton().textContent).toContain('All books');
      fixture.componentRef.setInput('bookIds', ['b2']);
      fixture.detectChanges();
      expect(bookButton().textContent?.trim()).toBe('All books');
      expect(el.querySelector('.book-row.separate .book-chips [dir="auto"]')).not.toBeNull();
      el.querySelector<HTMLButtonElement>('.book-chips button')!.click();
      expect(bookEvents).toEqual([[]]);
    });

    it('opens the shared searchable book list with category filters', () => {
      render();
      bookButton().click();
      fixture.detectChanges();
      expect(rows().map((r) => r.textContent!.trim())).toEqual(['Usul al-Fiqh', 'Zad al-Maad', 'كتاب الصلاة']);
      expect(rows()[2].querySelector('[dir="auto"]')).not.toBeNull();
    });

    it('filters the list as you type, ignoring case and Arabic diacritics', () => {
      render({ books: [book('b1', 'Usul al-Fiqh'), book('b2', 'كِتَابُ الصَّلَاةِ')] });
      bookButton().click();
      fixture.detectChanges();
      search('USUL');
      expect(rows().map((r) => r.textContent!.trim())).toEqual(['Usul al-Fiqh']);
      search('كتاب الصلاة');
      expect(rows().map((r) => r.textContent!.trim())).toEqual(['كِتَابُ الصَّلَاةِ']);
      search('nothing like this');
      expect(el.textContent).toContain('No books match.');
    });

    it('combines multiple picks and keeps the list open until Done', () => {
      render();
      bookButton().click();
      fixture.detectChanges();
      rows().find((row) => row.textContent!.includes('Zad'))!.click();
      rows().find((row) => row.textContent!.includes('Usul'))!.click();
      expect(bookEvents).toEqual([['b3'], ['b3', 'b1']]);
      expect(bookButton().getAttribute('aria-expanded')).toBe('true');
      el.querySelector<HTMLButtonElement>('.done')!.click();
      fixture.detectChanges();
      expect(bookButton().getAttribute('aria-expanded')).toBe('false');
    });
  });
});
