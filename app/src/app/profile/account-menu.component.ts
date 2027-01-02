import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthApi } from '../auth/auth.service';
import { isGuestMode } from '../auth/guest-mode';
import { languagePreference, saveLanguage, translate, type LanguagePreference } from '../core/app-language';
import { PAGE_RELOAD } from '../core/chunk-reload';
import { SettingsService } from '../core/settings.service';
import {
  LANGUAGES,
  PALETTES,
  THEMES,
  effectivePalette,
  effectiveThemeMode,
  palettePatch,
  themePatch,
  type PaletteChoice,
  type ThemeChoice,
} from '../settings/appearance-options';
import { COPY } from '../ui/copy';
import { IconComponent } from '../ui/icon.component';
import type { IconName } from '../ui/icons';

interface MenuItem {
  id: string;
  label: string;
  icon: IconName;
  /** Where the item goes. Sign out opens the confirmation in Settings, so the account rules stay in one place. */
  path: string;
  query?: Record<string, string>;
}

export const ACCOUNT_MENU_COPY = {
  open: translate('Account menu', 'قائمة الحساب'),
  profile: COPY.nav.profile,
  stats: translate('Reading stats', 'إحصاءات القراءة'),
  badges: translate('Badges', 'الأوسمة'),
  settings: COPY.nav.settings,
  theme: translate('Theme', 'المظهر'),
  language: translate('Language', 'اللغة'),
  back: translate('Back to account menu', 'العودة إلى قائمة الحساب'),
  signOut: translate('Sign out', 'تسجيل الخروج'),
  signIn: translate('Sign in with Google', 'تسجيل الدخول بحساب Google'),
  guest: translate('Local reader', 'قارئ محلي'),
} as const;

/**
 * Account destinations and quick appearance controls for the wide web header.
 */
@Component({
  selector: 'iqra-account-menu',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="trigger" data-testid="account-menu" aria-haspopup="menu"
      [class.current]="inAccount()" [attr.aria-expanded]="open()" [attr.aria-label]="c.open + ': ' + name()"
      (click)="toggle()" (keydown)="onTriggerKey($event)">
      @if (picture(); as src) {
        <img class="avatar" [src]="src" referrerpolicy="no-referrer" width="32" height="32" alt="" />
      } @else {
        <span class="avatar initial" aria-hidden="true">{{ initial() }}</span>
      }
      <span class="name" dir="auto">{{ firstName() }}</span>
      <svg class="caret" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    @if (open()) {
      <div class="menu" role="menu" [attr.aria-label]="choice() === 'theme' ? c.theme : choice() === 'language' ? c.language : c.open"
        data-testid="account-menu-list" (keydown)="onMenuKey($event)">
      @if (choice(); as section) {
        <button type="button" role="menuitem" class="item" tabindex="-1" (click)="returnToMain()">
          <f-icon name="back" [size]="18" /><span>{{ c.back }}</span>
        </button>
        <hr role="separator" />
        @if (section === 'theme') {
          @for (option of palettes; track option.value) {
            <button type="button" role="menuitemradio" class="item" tabindex="-1" [attr.aria-checked]="palette() === option.value"
              (click)="setPalette(option.value)">
              <span>{{ option.label }}</span>
              @if (palette() === option.value) { <f-icon name="check" [size]="18" /> }
            </button>
          }
          <hr role="separator" />
          @for (option of themes; track option.value) {
            <button type="button" role="menuitemradio" class="item" tabindex="-1" [attr.aria-checked]="theme() === option.value"
              (click)="setTheme(option.value)">
              <span>{{ option.label }}</span>
              @if (theme() === option.value) { <f-icon name="check" [size]="18" /> }
            </button>
          }
        } @else {
          @for (option of languages; track option.value) {
            <button type="button" role="menuitemradio" class="item" tabindex="-1" [attr.aria-checked]="language() === option.value"
              (click)="setLanguage(option.value)">
              <span dir="auto">{{ option.label }}</span>
              @if (language() === option.value) { <f-icon name="check" [size]="18" /> }
            </button>
          }
        }
      } @else {
        @for (item of items; track item.id) {
          <button type="button" role="menuitem" class="item" tabindex="-1"
            [attr.data-testid]="'account-' + item.id" (click)="go(item)">
            <f-icon [name]="item.icon" [size]="18" />
            <span>{{ item.label }}</span>
          </button>
        }
        <hr role="separator" />
        <button type="button" role="menuitem" class="item" tabindex="-1" data-testid="account-theme" (click)="openChoice('theme')">
          <f-icon name="gear" [size]="18" /><span>{{ c.theme }}</span>
          <span class="selected-value">{{ themeName() }}</span>
        </button>
        <button type="button" role="menuitem" class="item" tabindex="-1" data-testid="account-language" (click)="openChoice('language')">
          <f-icon name="globe" [size]="18" /><span>{{ c.language }}</span>
          <span class="selected-value" dir="auto">{{ languageName() }}</span>
        </button>
        <hr role="separator" />
        @if (localGuest()) {
          <button type="button" role="menuitem" class="item" tabindex="-1" data-testid="account-sign-in" (click)="go(signIn)">
            <f-icon name="user" [size]="18" /><span>{{ c.signIn }}</span>
          </button>
        } @else {
          <button type="button" role="menuitem" class="item danger" tabindex="-1" data-testid="account-sign-out" (click)="go(signOut)">
            <f-icon name="signOut" [size]="18" /><span>{{ c.signOut }}</span>
          </button>
        }
      }
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: block; }
    .trigger { display: flex; align-items: center; gap: 8px; min-height: 38px; padding-block: 3px; padding-inline: 4px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 600 13.5px var(--ui); cursor: pointer; box-shadow: var(--shadow-sm); transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out); }
    .trigger:hover, .trigger[aria-expanded='true'] { background: var(--surface-2); border-color: var(--line-strong); }
    .trigger.current { border-color: var(--accent); }
    .trigger:focus-visible, .item:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .avatar { flex: none; width: 28px; height: 28px; border-radius: 50%; object-fit: cover; }
    .initial { display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); font-size: 12.5px; font-weight: 700; }
    .name { max-width: 16ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .caret { flex: none; color: var(--muted); }
    .menu { position: absolute; z-index: 30; top: calc(100% + 6px); inset-inline-end: 0; width: 264px; padding: 6px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow); }
    hr { margin: 4px 0; border: 0; border-top: 1px solid var(--line); }
    .item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 38px; padding: 0 10px; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); font: 500 14px var(--ui); text-align: start; cursor: pointer; }
    .item:hover, .item:focus { background: var(--surface-2); outline: none; }
    .item f-icon { color: var(--muted); }
    .item[role='menuitemradio'] { justify-content: space-between; }
    .selected-value { margin-inline-start: auto; color: var(--muted); font-size: 12px; }
    .item.danger, .item.danger f-icon { color: var(--danger); }
  `,
})
export class AccountMenuComponent {
  protected readonly c = ACCOUNT_MENU_COPY;
  private readonly auth = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly settings = inject(SettingsService);
  private readonly reload = inject(PAGE_RELOAD);

  protected readonly open = signal(false);
  protected readonly choice = signal<'theme' | 'language' | null>(null);
  protected readonly palettes = PALETTES;
  protected readonly themes = THEMES;
  protected readonly languages = LANGUAGES;
  protected readonly palette = computed(() => effectivePalette(this.settings.settings().appPalette));
  protected readonly theme = computed(() => effectiveThemeMode(this.settings.settings().appTheme));
  protected readonly language = signal(languagePreference());
  protected readonly themeName = computed(() => {
    const p = this.palettes.find(option => option.value === this.palette())?.label;
    const m = this.themes.find(option => option.value === this.theme())?.label;
    return p && m ? `${p} · ${m}` : m ?? p;
  });
  protected readonly languageName = computed(() => this.languages.find(option => option.value === this.language())?.label);
  protected readonly localGuest = computed(() => this.auth.state() === 'signed-out' && isGuestMode());
  protected readonly signOut: MenuItem = { id: 'sign-out', label: this.c.signOut, icon: 'signOut', path: '/settings', query: { section: 'account', signout: '1' } };
  protected readonly signIn: MenuItem = { id: 'sign-in', label: this.c.signIn, icon: 'user', path: '/welcome' };
  protected readonly items: readonly MenuItem[] = [
    { id: 'profile', label: this.c.profile, icon: 'user', path: '/profile' },
    { id: 'stats', label: this.c.stats, icon: 'stats', path: '/profile/stats' },
    { id: 'badges', label: this.c.badges, icon: 'checkCircle', path: '/profile/badges' },
  ];

  protected readonly name = computed(() => this.localGuest() ? this.c.guest : (this.auth.profile()?.name || COPY.nav.profile));
  protected readonly firstName = computed(() => this.name().trim().split(/\s+/)[0]);
  protected readonly picture = computed(() => this.auth.profile()?.picture ?? null);
  protected readonly initial = computed(() => this.name().trim().charAt(0).toUpperCase() || '?');

  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  /** The avatar marks profile destinations and settings accessible through its menu. */
  protected readonly inAccount = computed(() => /^\/(?:profile(?:\/badges)?|settings\/privacy)(?:[/?#]|$)/.test(this.url()));

  protected toggle(): void {
    if (this.open()) this.close(false);
    else this.show(0);
  }

  protected onTriggerKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.show(e.key === 'ArrowDown' ? 0 : 'last');
    }
  }

  protected onMenuKey(e: KeyboardEvent): void {
    const items = this.menuItems();
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (at + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (at - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else if (e.key === 'Tab') this.close(false);
    if (next >= 0) {
      e.preventDefault();
      items[next]?.focus();
    }
  }

  protected go(item: MenuItem): void {
    this.close(false);
    void this.router.navigate([item.path], item.query ? { queryParams: item.query } : {});
  }

  protected openChoice(section: 'theme' | 'language'): void {
    this.choice.set(section);
    this.focusMenu(() => this.menuItems().find(item => item.getAttribute('aria-checked') === 'true') ?? this.menuItems()[0]);
  }

  protected returnToMain(): void {
    const previous = this.choice();
    this.choice.set(null);
    this.focusMenu(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="account-${previous}"]`));
  }

  protected setPalette(value: PaletteChoice): void {
    void this.settings.update(palettePatch(value));
    this.returnToMain();
  }

  protected setTheme(value: ThemeChoice): void {
    void this.settings.update(themePatch(value));
    this.returnToMain();
  }

  protected setLanguage(value: LanguagePreference): void {
    const changed = saveLanguage(value);
    this.language.set(languagePreference());
    if (changed) this.reload();
    else this.returnToMain();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.choice()) this.returnToMain();
    else if (this.open()) this.close(true);
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onOutside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close(false);
  }

  private show(focusIndex: 0 | 'last'): void {
    this.open.set(true);
    this.focusMenu(() => focusIndex === 'last' ? this.menuItems().at(-1) : this.menuItems()[0]);
  }

  private focusMenu(target: () => HTMLElement | undefined | null): void {
    queueMicrotask(() => setTimeout(() => target()?.focus()));
  }

  private close(refocus: boolean): void {
    this.open.set(false);
    this.choice.set(null);
    if (refocus) this.host.nativeElement.querySelector<HTMLElement>('.trigger')?.focus();
  }

  private menuItems(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[role=menuitem], [role=menuitemradio]'));
  }
}
