import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { SyncEngine } from '../sync/sync-engine';
import { AccountMenuComponent } from './account-menu.component';

describe('AccountMenuComponent', () => {
  let el: HTMLElement;
  let router: Router;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: SyncEngine, useValue: { status: signal('synced') } },
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AccountMenuComponent);
    fixture.autoDetectChanges();
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => TestBed.resetTestingModule());

  const trigger = () => el.querySelector<HTMLButtonElement>('[data-testid="account-menu"]')!;
  const items = () => Array.from(el.querySelectorAll<HTMLElement>('[role=menuitem]'));

  it('opens a menu with the account places and the sync state', async () => {
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(6));
    expect(items().map((i) => i.textContent?.trim())).toEqual(['Profile', 'Reading stats', 'Badges', 'Settings', 'Privacy', 'Sign out']);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.who-sync')?.textContent).toContain('Synced');
  });

  it('goes to the chosen place and closes', async () => {
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(6));
    items()[1].click();
    expect(router.navigate).toHaveBeenCalledWith(['/profile/stats'], {});
    await vi.waitFor(() => expect(items().length).toBe(0));
  });

  it('sends Sign out to the confirmation in Settings', async () => {
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(6));
    items()[5].click();
    expect(router.navigate).toHaveBeenCalledWith(['/settings'], { queryParams: { section: 'account', signout: '1' } });
  });

  it('moves focus with the arrow keys and closes on Escape, back on the avatar', async () => {
    trigger().click();
    await vi.waitFor(() => expect(document.activeElement).toBe(items()[0]));
    items()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(items()[5]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.waitFor(() => expect(items().length).toBe(0));
    expect(document.activeElement).toBe(trigger());
  });
});
