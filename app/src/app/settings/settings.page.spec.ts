import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { signedInGuard } from '../auth/auth.guard';
import { routes } from '../app.routes';
import { Communication } from '../communication/communication';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { SyncEngine } from '../sync/sync-engine';
import { SettingsPage } from './settings.page';

describe('settings routes', () => {
  it('has lazy Settings and Downloads pages behind the signed-in guard', () => {
    for (const path of ['settings', 'settings/privacy', 'settings/downloads', 'settings/contact']) {
      const route = routes.find((r) => r.path === path)!;
      expect(typeof route.loadComponent).toBe('function');
      expect(route.canActivate).toEqual([signedInGuard]);
    }
  });

  it('keeps the old Profile links working by redirecting', () => {
    expect(routes.find((r) => r.path === 'profile/contact')).toMatchObject({ redirectTo: 'settings/contact' });
    expect(routes.find((r) => r.path === 'profile/downloads')).toMatchObject({ redirectTo: 'settings/downloads', pathMatch: 'full' });
    expect(routes.find((r) => r.path === 'profile/privacy')).toMatchObject({ redirectTo: '/settings?legal=privacy' });
    expect(routes.find((r) => r.path === 'profile/terms')).toMatchObject({ redirectTo: '/settings?legal=terms' });
  });
});

describe('SettingsPage', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<SettingsPage>;

  beforeEach(() => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DB, useValue: db },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: DRIVE_ADAPTER, useValue: { storageQuota: async () => ({ limit: 100, usage: 10 }) } },
        {
          provide: SyncEngine,
          useValue: { status: signal('synced'), lastSyncedAt: signal(null), lastError: signal(null), syncNow: vi.fn(), ngOnDestroy: vi.fn() },
        },
      ],
    });
  });

  afterEach(async () => {
    fixture.destroy();
    TestBed.resetTestingModule();
    await db.delete();
  });

  async function create(): Promise<HTMLElement> {
    await TestBed.inject(AuthApi).signIn();
    fixture = TestBed.createComponent(SettingsPage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('has a Settings heading and a back arrow to Profile', async () => {
    const el = await create();
    expect(el.querySelector('h1')!.textContent).toBe('Settings');
    expect(el.querySelector('[data-testid="settings-back"]')!.getAttribute('href')).toBe('/profile');
  });

  it('groups the section links and searches by what the reader wants to do', async () => {
    const el = await create();
    const links = () => Array.from(el.querySelectorAll('a[data-settings-link]'));
    expect(links().map((link) => link.getAttribute('data-settings-link'))).toEqual([
      'appearance', 'reading', 'review', 'reminders', 'account', 'privacy', 'storage', 'data', 'about',
    ]);
    expect(el.querySelector('[data-section="data"]')).toBeNull();
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'backup';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(links().map((link) => link.getAttribute('data-settings-link'))).toEqual(['data']);
  });
  it('puts Contact us in Help for a connected reader', async () => {
    TestBed.overrideProvider(Communication, { useValue: { contact: signal(true), coupons: signal(false) } });
    const el = await create();
    const contact = el.querySelector('a[data-settings-link="contact"]')!;
    expect(contact.getAttribute('href')).toBe('/settings?section=contact');
    expect(routes.find(r => r.path === 'settings/contact')?.data).toEqual({ section: 'contact' });
    expect(contact.closest('.group')?.querySelector('h2')?.textContent).toBe('Help');
  });
});
