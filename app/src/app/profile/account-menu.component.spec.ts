import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi, type AuthState } from '../auth/auth.service';
import { enterGuestMode, exitGuestMode } from '../auth/guest-mode';
import { FakeAuthService } from '../auth/fake-auth.service';
import { SettingsService } from '../core/settings.service';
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

  afterEach(() => {
    exitGuestMode();
    TestBed.resetTestingModule();
  });

  const trigger = () => el.querySelector<HTMLButtonElement>('[data-testid="account-menu"]')!;
  const items = () => Array.from(el.querySelectorAll<HTMLElement>('[role=menuitem]'));

  it('opens a menu with the account places (without redundant Settings)', async () => {
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    trigger().click();
    await vi.waitFor(() => expect(items().length).toBe(6));
    expect(items().map((i) => i.getAttribute('data-testid'))).toEqual([
      'account-profile', 'account-stats', 'account-badges', 'account-theme', 'account-language', 'account-sign-out',
    ]);
    expect(el.querySelector('[data-testid="account-settings"]')).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.who')).toBeNull();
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

  it('shows Sign in with Google instead of Sign out when in local Guest Mode', async () => {
    TestBed.resetTestingModule();
    enterGuestMode();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthApi, useValue: { state: signal<AuthState>('signed-out'), profile: signal(null) } },
        { provide: SettingsService, useValue: { settings, update: updateTheme } },
      ],
    });
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AccountMenuComponent);
    fixture.autoDetectChanges();
    el = fixture.nativeElement;
    await fixture.whenStable();

    trigger().click();
    await vi.waitFor(() => expect(el.querySelector('[data-testid="account-sign-in"]')).not.toBeNull());
    expect(el.querySelector('[data-testid="account-sign-out"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="account-sign-in"]')!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/welcome'], {});
  });

  it('changes palette and appearance mode from the checked choices and returns focus to its row', async () => {
    trigger().click();
    const theme = () => el.querySelector<HTMLButtonElement>('[data-testid="account-theme"]')!;
    await vi.waitFor(() => expect(theme()).not.toBeNull());
    theme().click();
    const radios = () => Array.from(el.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]'));
    await vi.waitFor(() => expect(radios().find(item => item.textContent?.trim() === 'Warm Linen')?.getAttribute('aria-checked')).toBe('true'));
    expect(radios().find(item => item.textContent?.trim() === 'Light')?.getAttribute('aria-checked')).toBe('true');
    radios().find(item => item.textContent?.trim() === 'Reading Lamp')?.click();
    expect(updateTheme).toHaveBeenCalledWith({ appPalette: 'modern' });
    await vi.waitFor(() => expect(document.activeElement).toBe(theme()));
    theme().click();
    await vi.waitFor(() => expect(radios().find(item => item.textContent?.trim() === 'Dark')).toBeTruthy());
    radios().find(item => item.textContent?.trim() === 'Dark')?.click();
    expect(updateTheme).toHaveBeenCalledWith({ appTheme: 'dark' });
    await vi.waitFor(() => expect(document.activeElement).toBe(theme()));
  });
});
