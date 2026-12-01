import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { signedInGuard } from '../auth/auth.guard';
import { routes } from '../app.routes';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { SyncEngine } from '../sync/sync-engine';
import { SettingsPage } from './settings.page';

describe('settings routes', () => {
  it('has lazy Settings and Downloads pages behind the signed-in guard', () => {
    for (const path of ['settings', 'settings/downloads']) {
      const route = routes.find((r) => r.path === path)!;
      expect(typeof route.loadComponent).toBe('function');
      expect(route.canActivate).toEqual([signedInGuard]);
    }
  });

  it('keeps the old Profile links working by redirecting', () => {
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

  it('shows every settings section in order, with sign out and the intro', async () => {
    const el = await create();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-section="account"] iqra-account-section')).not.toBeNull();
      expect(el.querySelector('[data-section="storage"] iqra-storage-section')).not.toBeNull();
      expect(el.querySelector('[data-section="reminders"] iqra-reminders-section')).not.toBeNull();
      expect(el.querySelector('[data-section="data"] iqra-data-section')).not.toBeNull();
      expect(el.querySelector('[data-testid="sign-out"]')).not.toBeNull();
    });
    expect(Array.from(el.querySelectorAll('[data-section] > h2')).map((h) => h.textContent)).toEqual(['Sync and account', 'Appearance', 'Storage', 'Reminders', 'Your data', 'About Iqra']);
    expect(el.querySelector('[data-testid="show-intro"]')).not.toBeNull();
  });
});
