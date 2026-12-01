import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import type { Book, Goal, ReadingSession } from '../core/models';
import { ProfileSummaryComponent } from './profile-summary.component';

// Thursday 2026-11-19, 12:00 local.
const NOW = new Date(2026, 10, 19, 12).getTime();
const at = (d: number, h = 10) => new Date(2026, 10, d, h).getTime();

const book: Book = {
  id: 'b1', deviceId: 'dev', updatedAt: 1, title: 'Book', author: 'A', driveFileId: 'd', fileName: 'b1.pdf', sizeBytes: 1,
  sha256: 'b1', pageCount: 200, outline: [], language: 'en', direction: 'ltr', addedAt: 1, status: 'reading',
  categoryIds: [], tags: [], progressMode: 'last-page', pageMode: 'swipe', lastPageReached: 0,
} as Book;
const session = (id: string, startedAt: number, pages: number[], activeMs = 600_000): ReadingSession =>
  ({ id, deviceId: 'dev', updatedAt: 1, bookId: 'b1', startedAt, endedAt: startedAt + activeMs, activeMs, pagesRead: pages });
const goal = (id: string, over: Partial<Goal>): Goal => ({ id, deviceId: 'dev', updatedAt: 1, categoryId: null, measure: 'pages', target: 20, ...over });

describe('ProfileSummaryComponent', () => {
  let clockNow = NOW;
  let db: IqraDb;
  let fixture: ComponentFixture<ProfileSummaryComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    clockNow = NOW;
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DB, useValue: db }, { provide: CLOCK, useValue: { now: () => clockNow } }],
    });
    await db.books.put(book);
  });

  afterEach(async () => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    await db.delete();
  });

  async function create(until: string): Promise<void> {
    fixture = TestBed.createComponent(ProfileSummaryComponent);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector(until)).not.toBeNull();
    });
  }
  const text = (sel: string) => el.querySelector(sel)!.textContent!.replace(/\s+/g, ' ').trim();

  it('shows 0 values and Set a goal for a new reader', async () => {
    await create('[data-testid="set-goal"]');
    expect(text('[data-today="pages"]')).toContain('0');
    expect(text('[data-streak="current"]')).toContain('0');
    expect(text('[data-streak="longest"]')).toContain('0');
    expect(el.querySelector('[data-testid="set-goal"]')!.getAttribute('href')).toBe('/profile/stats');
    expect(el.querySelector('[data-testid="next-goal"]')).toBeNull();
  });

  it('shows the daily goal as next goal before a weekly one', async () => {
    await db.sessions.bulkPut([session('s1', at(19), [1, 2, 3, 4, 5]), session('s2', at(18), [6, 7])]);
    await db.goals.bulkPut([goal('w', { period: 'week', target: 100 }), goal('d', { period: 'day', target: 10 })]);
    await create('[data-testid="next-goal"]');
    expect(text('[data-testid="next-goal"]')).toContain('Pages · 5 of 10');
    expect(text('[data-testid="next-goal"]')).toContain('Daily');
    expect(text('[data-testid="next-goal"]')).toContain('Next goal');
    expect(el.querySelector('[data-testid="next-goal"] [role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('50');
    expect(text('[data-streak="current"]')).toContain('2');
  });

  it('rolls today over when the app comes back after midnight', async () => {
    await db.sessions.put(session('s1', at(19), [1, 2, 3]));
    await create('[data-testid="set-goal"]');
    expect(text('[data-today="pages"]')).toContain('3');
    clockNow = new Date(2026, 10, 20, 8).getTime();
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(text('[data-today="pages"]')).not.toContain('3');
    expect(text('[data-streak="current"]')).toContain('1');
  });

  it('All stats links to /profile/stats', async () => {
    await create('[data-testid="all-stats"]');
    expect(el.querySelector('[data-testid="all-stats"]')!.getAttribute('href')).toBe('/profile/stats');
  });
});
