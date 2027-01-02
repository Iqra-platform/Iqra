import { signal } from '@angular/core';
import { SheetStack } from './ui/sheet-stack.service';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { CLOCK } from './core/clock';
import { DB, IqraDb } from './core/db';
import { newId } from './core/ids';
import { routes } from './app.routes';
import { AuthApi } from './auth/auth.service';
import { FakeAuthService } from './auth/fake-auth.service';
import { SettingsService } from './core/settings.service';
import { ViewportLayout } from './core/viewport-layout';
import { DRIVE_ADAPTER } from './sync/drive-adapter';
import { FakeDrive } from './sync/fake-drive';

const NOW = 100_000;

function signedInAuth(): FakeAuthService {
  const auth = new FakeAuthService();
  void auth.signIn();
  return auth;
}

describe('App shell', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<App>;
  let router: Router;
  let el: HTMLElement;

  async function go(url: string) {
    await router.navigateByUrl(url);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => NOW } },
        { provide: AuthApi, useFactory: signedInAuth },
        { provide: DRIVE_ADAPTER, useFactory: () => new FakeDrive() },
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('starts on the Library, the first tab', async () => {
    await go('/');
    expect(router.url).toBe('/library');
    await go('/no-such-page');
    expect(router.url).toBe('/library');
  });

  it('shows Library, Notes, Review, Community and Profile tabs with icons on the library route', async () => {
    await go('/library');
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('nav.tabbar a.tab'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Library', 'Notes', 'Review', 'Community', 'Profile']);
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual(['/library', '/notes', '/review', '/community', '/profile']);
    expect(tabs.every((t) => t.querySelector('svg'))).toBe(true);
  });

  it('switches route when a tab is pressed', async () => {
    await go('/library');
    el.querySelectorAll<HTMLElement>('nav.tabbar a.tab')[3].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/community');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('iqra-community-page h1')?.textContent).toBe('Community');
    });
  });

  it('the Review tab opens /review and shows how many items are due as a badge', async () => {
    const due = { id: 'r1', text: 'a', translation: 'b', kind: 'word', sourceLang: 'en', bookId: 'x', page: 1, context: '', createdAt: 1, updatedAt: 1, deviceId: 'd', srs: { due: 1, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0 } };
    await db.review.bulkPut([due as never, { ...due, id: 'r2', srs: { ...due.srs, due: NOW + 5 * 86_400_000 } } as never]);
    await go('/library');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="due-badge"]')?.textContent?.trim()).toBe('1');
    });
    const tab = el.querySelectorAll<HTMLElement>('nav.tabbar a.tab')[2];
    expect(tab.textContent).toContain('Review');
    expect(el.querySelector('[data-testid="due-badge"]')?.getAttribute('aria-label')).toBe('1 due today');
    tab.click();
    await fixture.whenStable();
    expect(router.url).toBe('/review');
  });

  it('hides and restores the Review due badge based on showReviewDueBadge', async () => {
    const due = { id: 'r1', text: 'a', translation: 'b', kind: 'word', sourceLang: 'en', bookId: 'x', page: 1, context: '', createdAt: 1, updatedAt: 1, deviceId: 'd', srs: { due: 1, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0 } };
    await db.review.put(due as never);
    await go('/library');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="due-badge"]')?.textContent?.trim()).toBe('1');
    });

    const settings = TestBed.inject(SettingsService);
    await settings.update({ showReviewDueBadge: false });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="due-badge"]')).toBeNull();
    });

    await settings.update({ showReviewDueBadge: true });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="due-badge"]')?.textContent?.trim()).toBe('1');
    });
  });

  it('closes the top sheet on Android Back before navigating', async () => {
    await go('/library');
    await go('/profile');
    const goBack = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    const close = vi.fn();
    const remove = TestBed.inject(SheetStack).add(close);
    const back = new Event('iqra-back', { cancelable: true });
    window.dispatchEvent(back);
    expect(close).toHaveBeenCalledOnce();
    expect(back.defaultPrevented).toBe(true);
    expect(goBack).not.toHaveBeenCalled();
    remove();
  });

  it('handles Android Back by going to the previous in-app route', async () => {
    await go('/library');
    await go('/profile');
    const goBack = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    const back = new Event('iqra-back', { cancelable: true });
    window.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(goBack).toHaveBeenCalledOnce();
  });

  it('redirects /stats to /profile/stats, where Android Back with no history goes up to Profile', async () => {
    await go('/stats');
    expect(router.url).toBe('/profile/stats');
    const back = new Event('iqra-back', { cancelable: true });
    window.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(router.url).toBe('/profile');
  });

  it('keeps the Profile tab lit on Settings and its pages', async () => {
    await go('/settings/downloads');
    const tabs = Array.from(el.querySelectorAll<HTMLElement>('nav.tabbar a.tab'));
    expect(tabs.map((t) => t.classList.contains('within'))).toEqual([false, false, false, false, true]);
    await go('/library');
    expect(el.querySelector('nav.tabbar a.tab.within')).toBeNull();
  });

  it('hides the tab bar on /read/abc', async () => {
    await go('/read/abc');
    expect(el.querySelector('nav.tabbar')).toBeNull();
  });

  it('hides the tab bar on /welcome when signed out', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: DB, useValue: db },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: DRIVE_ADAPTER, useFactory: () => new FakeDrive() },
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    await go('/welcome');
    expect(router.url).toBe('/welcome');
    expect(el.querySelector('nav.tabbar')).toBeNull();
  });

  it('wide web floating sidebar keeps nav to 6 links and toggles Today’s quote with persistence', async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => NOW } },
        { provide: AuthApi, useFactory: signedInAuth },
        { provide: DRIVE_ADAPTER, useFactory: () => new FakeDrive() },
        { provide: ViewportLayout, useValue: { wideWeb: signal(true).asReadonly() } },
      ],
    });
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    await go('/library');

    expect(el.querySelectorAll('nav.tabbar a.tab')).toHaveLength(6);
    expect(el.querySelector('.desktop-header iqra-sync-status')).toBeNull();
    expect(el.querySelector('[data-testid="sidebar-quote"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="sidebar-quote-show"]')).toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('iqra-library-top iqra-sync-status')).not.toBeNull();
    });

    el.querySelector<HTMLButtonElement>('[data-testid="sidebar-quote-hide"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="sidebar-quote"]')).toBeNull();
    expect(el.querySelector('[data-testid="sidebar-quote-show"]')).not.toBeNull();
    expect(localStorage.getItem('iqra.device.hideSidebarQuote')).toBe('true');

    el.querySelector<HTMLButtonElement>('[data-testid="sidebar-quote-show"]')!.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="sidebar-quote"]')).not.toBeNull();
    expect(localStorage.getItem('iqra.device.hideSidebarQuote')).toBe('false');
    localStorage.clear();
  });
});
