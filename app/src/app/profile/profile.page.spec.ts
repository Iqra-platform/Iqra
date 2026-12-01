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
import { COPY } from '../ui/copy';
import { ProfilePage } from './profile.page';

describe('profile routes', () => {
  it('has lazy Profile and Stats pages behind the signed-in guard', () => {
    for (const path of ['profile', 'profile/stats']) {
      const route = routes.find((r) => r.path === path)!;
      expect(route.component).toBeUndefined();
      expect(typeof route.loadComponent).toBe('function');
      expect(route.canActivate).toEqual([signedInGuard]);
    }
  });

  it('keeps /stats working by redirecting to /profile/stats', () => {
    expect(routes.find((r) => r.path === 'stats')).toMatchObject({ redirectTo: 'profile/stats', pathMatch: 'full' });
  });
});

describe('ProfilePage', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<ProfilePage>;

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
    fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the name, email and an initial when there is no photo', async () => {
    const el = await create();
    expect(el.querySelector('[data-testid="profile-name"]')!.textContent).toBe('Test User');
    expect(el.querySelector('[data-testid="profile-email"]')!.textContent).toBe('reader@example.test');
    expect(el.querySelector('[data-testid="avatar"]')!.textContent).toContain('T');
  });

  it('shows the sync status under the email', async () => {
    const el = await create();
    expect(el.querySelector('[data-testid="profile-sync"]')!.textContent).toBe(COPY.sync.synced);
  });

  it('has a gear to Settings, the reading summary and a Badges card marked Coming soon', async () => {
    const el = await create();
    const gear = el.querySelector('[data-testid="open-settings"]')!;
    expect(gear.getAttribute('href')).toBe('/settings');
    expect(gear.getAttribute('aria-label')).toBe('Settings');
    expect(el.querySelector('iqra-profile-summary')).not.toBeNull();
    const badges = el.querySelector('[data-testid="badges-soon"]')!;
    expect(badges.textContent).toContain('Badges');
    expect(badges.textContent).toContain('Coming soon');
    expect(badges.querySelector('a, button')).toBeNull();
  });

  it('has no settings sections and no Downloads link', async () => {
    const el = await create();
    fixture.detectChanges();
    expect(el.querySelector('[data-section]')).toBeNull();
    expect(el.querySelector('a[href*="downloads"]')).toBeNull();
  });

  it('shows the Google photo when the profile has one', async () => {
    const auth = TestBed.inject(AuthApi) as FakeAuthService;
    await auth.signIn();
    vi.spyOn(auth, 'profile').mockReturnValue({ name: 'Ada', email: 'a@b.c', picture: 'https://example.test/a.png' });
    fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
    const img = (fixture.nativeElement as HTMLElement).querySelector<HTMLImageElement>('img.avatar')!;
    expect(img.getAttribute('src')).toBe('https://example.test/a.png');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });
});
