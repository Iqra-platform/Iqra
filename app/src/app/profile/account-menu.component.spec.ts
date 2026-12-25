import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { SettingsService } from '../core/settings.service';
import { SyncEngine } from '../sync/sync-engine';
import { AccountMenuComponent } from './account-menu.component';

describe('AccountMenuComponent', () => {
  let el: HTMLElement;
  let router: Router;
  const settings = signal<{ appTheme?: string; appPalette?: string }>({ appTheme: 'calm', appPalette: 'linen' });
  const updateTheme = vi.fn(async (patch: { appTheme?: string; appPalette?: string }) => settings.update((s) => ({ ...s, ...patch })));

  beforeEach(async () => {
    settings.set({ appTheme: 'calm', appPalette: 'linen' });
    updateTheme.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: SyncEngine, useValue: { status: signal('synced') } },
        { provide: SettingsService, useValue: { settings, update: updateTheme } },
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
    await vi.waitFor(() => expect(items().length).toBe(7));
    expect(items().map((i) => i.getAttribute('data-testid'))).toEqual([
      'account-settings', 'account-profile', 'account-stats', 'account-badges', 'account-theme', 'account-language', 'account-sign-out',
    ]);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.who-sync')?.textContent).toContain('Synced');
  });

  it('goes to the chosen place and closes', async () => {
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(7));
    items()[2].click();
    expect(router.navigate).toHaveBeenCalledWith(['/profile/stats'], {});
    await vi.waitFor(() => expect(items().length).toBe(0));
  });

  it('sends Sign out to the confirmation in Settings', async () => {
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(7));
    items()[6].click();
    expect(router.navigate).toHaveBeenCalledWith(['/settings'], { queryParams: { section: 'account', signout: '1' } });
  });

  it('moves focus with the arrow keys and closes on Escape, back on the avatar', async () => {
    trigger().click();
    await vi.waitFor(() => expect(document.activeElement).toBe(items()[0]));
    items()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(items()[6]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.waitFor(() => expect(items().length).toBe(0));
    expect(document.activeElement).toBe(trigger());
  });

  it('changes palette and appearance mode from the checked choices and returns focus to its row', async () => {
    trigger().click();
    const theme = () => el.querySelector<HTMLButtonElement>('[data-testid="account-theme"]')!;
    await vi.waitFor(() => expect(theme()).not.toBeNull());
    theme().click();
    const radios = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]'));
    await vi.waitFor(() => expect(radios().find(item => item.textContent?.trim() === 'Warm Linen')?.getAttribute('aria-checked')).toBe('true'));
    expect(radios().find(item => item.textContent?.trim() === 'Light')?.getAttribute('aria-checked')).toBe('true');
    radios().find(item => item.textContent?.trim() === 'Andalusian Emerald')?.click();
    expect(updateTheme).toHaveBeenCalledWith({ appPalette: 'emerald' });
    await vi.waitFor(() => expect(document.activeElement).toBe(theme()));
    theme().click();
    await vi.waitFor(() => expect(radios().find(item => item.textContent?.trim() === 'Dark')).toBeTruthy());
    radios().find(item => item.textContent?.trim() === 'Dark')?.click();
    expect(updateTheme).toHaveBeenCalledWith({ appTheme: 'dark' });
    await vi.waitFor(() => expect(document.activeElement).toBe(theme()));
  });
});
