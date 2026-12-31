import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import type { Book, MarginCrop } from '../core/models';
import type { ResolvedCrop } from './margin-crop';
import { CHROME_COPY } from './chrome-copy';
import { COPY } from '../ui/copy';
import type { PositionService } from './position.service';
import { ReaderState } from './reader.state';
import { ReadingSettingsSheetComponent } from './reading-settings.sheet';

const BOOK = { id: 'b1', pageCount: 10, pageMode: 'swipe', progressMode: 'last-page', title: 'T', deviceId: 'd', updatedAt: 1 } as Book;

@Component({
  imports: [ReadingSettingsSheetComponent],
  template: `<iqra-reading-settings-sheet [open]="true" [book]="book()" [state]="state" [autoCrop]="autoCrop()" (closed)="closes = closes + 1" (bookChange)="changed.push($event)" (progressModeChange)="modes.push($event)" (marginCropPreview)="previews.push($event)" />`,
})
class HostComponent {
  book = signal(BOOK);
  autoCrop = signal<ResolvedCrop | null>(null);
  state = new ReaderState(BOOK, { schedule: () => undefined, flush: async () => undefined } as unknown as PositionService);
  closes = 0;
  changed: Book[] = [];
  modes: Book['progressMode'][] = [];
  previews: (MarginCrop | null)[] = [];
}

describe('ReadingSettingsSheetComponent', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
    await db.books.put(BOOK);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => 9000 } },
      ],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    host.state.init({ place: { page: 1, offset: 0 }, zoom: 1, view: 'page', fromOtherDevice: false });
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(async () => {
    await db.delete();
  });

  const radio = (name: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('[role=radio]')).find((b) => b.textContent!.trim() === name)!;
  const openAdvanced = () => {
    const toggle = el.querySelector<HTMLButtonElement>('[data-testid="reading-advanced-toggle"]')!;
    if (toggle.getAttribute('aria-expanded') !== 'true') {
      toggle.click();
      fixture.detectChanges();
    }
  };

  it('uses the reading-settings copy, omits the direction hint, and keeps Advanced settings collapsed by default', () => {
    expect(el.querySelector('h3')!.textContent).toBe(COPY.reader.settings);
    expect(radio(COPY.reader.swipe).getAttribute('aria-checked')).toBe('true');
    expect(radio(COPY.reader.paper).getAttribute('aria-checked')).toBe('true');
    expect(el.textContent).not.toContain('Auto follows the language of the book');
    expect(el.querySelector('[data-testid="reading-advanced-toggle"]')?.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('[data-testid="reading-advanced-body"]')).toBeNull();
  });

  it('leaves view and zoom controls to the reader toolbar', () => {
    expect(el.querySelector('#rs-view')).toBeNull();
    expect(el.querySelector('#rs-zoom')).toBeNull();
  });

  it('Turn pages by writes Book.pageMode and reports the saved book', async () => {
    radio(COPY.reader.scroll).click();
    await vi.waitFor(async () => expect((await db.books.get('b1'))!.pageMode).toBe('scroll'));
    expect(host.changed[0].pageMode).toBe('scroll');
  });

  it('persistently opts a PDF into realistic page turning without adding a new page mode', async () => {
    host.state.setView('reflow');
    radio('Realistic turn').click();
    await vi.waitFor(async () => expect(await db.books.get('b1')).toMatchObject({ pageMode: 'swipe', pageCurl: true }));
    expect(host.state.view()).toBe('page');
  });

  it('Page direction starts on Auto inside Advanced settings and a choice is saved on the book', async () => {
    openAdvanced();
    expect(radio(CHROME_COPY.dirAuto).getAttribute('aria-checked')).toBe('true');
    radio(CHROME_COPY.dirRtl).click();
    await vi.waitFor(async () => expect((await db.books.get('b1'))!.textDirection).toBe('rtl'));
    expect(host.changed.at(-1)!.textDirection).toBe('rtl');
    expect(host.changed.at(-1)!.pageMode).toBe('swipe');
  });

  it('Page direction stays visible inside Advanced settings and is disabled when pages scroll', async () => {
    openAdvanced();
    expect(el.querySelector('#rs-dir')!.textContent).toBe('Page direction');
    const scrolling = TestBed.createComponent(HostComponent);
    scrolling.componentInstance.book.set({ ...BOOK, pageMode: 'scroll' });
    scrolling.detectChanges();
    const root = scrolling.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-testid="reading-advanced-toggle"]')!.click();
    scrolling.detectChanges();
    expect(root.querySelector('#rs-dir')?.textContent).toBe('Page direction');
    expect(root.querySelector('.direction')?.classList.contains('dimmed')).toBe(true);
    expect(root.querySelectorAll('.direction button:disabled')).toHaveLength(3);
    expect(el.querySelectorAll('.direction button:disabled')).toHaveLength(0);
  });

  it('orders Advanced settings as one-tap paragraph select, page direction, and margin crop', () => {
    openAdvanced();
    const body = el.querySelector('[data-testid="reading-advanced-body"]')!;
    const labels = Array.from(body.querySelectorAll<HTMLElement>('section.group')).map((section) =>
      section.querySelector('h4, .toggle-label')?.textContent?.trim(),
    );
    expect(labels).toEqual(['One-tap paragraph select', 'Page direction', 'Margin crop']);
  });

  it('Progress mode is a primary per-book choice outside Advanced settings', () => {
    expect(el.querySelector('[data-testid="reading-advanced-body"]')).toBeNull();
    expect(el.textContent).toContain(COPY.details.progressMode);
    expect(radio(COPY.details.lastPage).getAttribute('aria-checked')).toBe('true');
    expect(radio(COPY.details.marked).getAttribute('aria-checked')).toBe('false');
    radio(COPY.details.lastPage).click();
    expect(host.modes).toEqual([]);
    radio(COPY.details.marked).click();
    expect(host.modes).toEqual(['marked']);
  });

  it('Page color writes the reader theme setting', async () => {
    radio(COPY.reader.night).click();
    await vi.waitFor(async () => expect((await db.settings.get('settings'))!.readerTheme).toBe('night'));
    fixture.detectChanges();
    expect(radio(COPY.reader.night).getAttribute('aria-checked')).toBe('true');
  });

  it('One-tap paragraph select switch persists settings.oneTapParagraphSelect', async () => {
    openAdvanced();
    const toggle = el.querySelector<HTMLInputElement>('input[type="checkbox"][role="switch"]')!;
    expect(toggle.checked).toBe(false);
    toggle.click();
    await vi.waitFor(async () => expect((await db.settings.get('settings'))?.oneTapParagraphSelect).toBe(true));
    fixture.detectChanges();
    expect(toggle.checked).toBe(true);
  });

  it('Margin crop defaults to Off, saves Auto, pre-seeds Manual from autoCrop, supports odd/even preview and Reset', async () => {
    openAdvanced();
    const modeBtn = (label: string) =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('[data-testid="margin-crop-mode"] [role="radio"]'))
        .find((b) => b.textContent!.trim() === label)!;

    expect(modeBtn('Off').getAttribute('aria-checked')).toBe('true');

    modeBtn('Auto').click();
    await vi.waitFor(async () => expect((await db.books.get('b1'))?.marginCrop).toEqual({ mode: 'auto' }));
    host.book.set((await db.books.get('b1'))!);
    fixture.detectChanges();
    expect(modeBtn('Auto').getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[data-testid="margin-crop-status"]')).not.toBeNull();

    // Switching to Manual with autoCrop pre-seeds odd/even margins.
    const detected = {
      odd: { top: 0.1, right: 0.05, bottom: 0.1, left: 0.15 },
      even: { top: 0.1, right: 0.15, bottom: 0.1, left: 0.05 },
    };
    host.autoCrop.set(detected);
    fixture.detectChanges();
    modeBtn('Manual').click();
    await vi.waitFor(async () => expect((await db.books.get('b1'))?.marginCrop?.mode).toBe('manual'));
    host.book.set((await db.books.get('b1'))!);
    fixture.detectChanges();
    expect(host.book().marginCrop).toMatchObject({ mode: 'manual', oddEven: true, all: detected.odd, even: detected.even });

    const leftSlider = el.querySelector<HTMLInputElement>('[data-testid="margin-crop-left"]')!;
    expect(leftSlider.value).toBe('15');
    leftSlider.value = '20';
    leftSlider.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.previews.at(-1)).toMatchObject({ mode: 'manual', all: { left: 0.2 } });

    leftSlider.dispatchEvent(new Event('change'));
    await vi.waitFor(async () => expect((await db.books.get('b1'))?.marginCrop?.all?.left).toBe(0.2));
    host.book.set((await db.books.get('b1'))!);
    fixture.detectChanges();

    el.querySelector<HTMLButtonElement>('[data-testid="margin-crop-reset"]')!.click();
    await vi.waitFor(async () => expect((await db.books.get('b1'))?.marginCrop?.all).toEqual({ top: 0, right: 0, bottom: 0, left: 0 }));
  });

});
