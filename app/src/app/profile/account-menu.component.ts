import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthApi } from '../auth/auth.service';
import { translate } from '../core/app-language';
import { Communication } from '../communication/communication';
import { SyncEngine } from '../sync/sync-engine';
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
  /** Starts a new group, drawn with a divider above it. */
  divider?: boolean;
  danger?: boolean;
}

export const ACCOUNT_MENU_COPY = {
  open: translate('Account menu', 'قائمة الحساب'),
  profile: COPY.nav.profile,
  stats: translate('Reading stats', 'إحصاءات القراءة'),
  badges: translate('Badges', 'الأوسمة'),
  privacy: COPY.welcome.privacy,
  signOut: translate('Sign out', 'تسجيل الخروج'),
} as const;

/**
 * The wide web header's avatar and its menu: the only way to Profile on wide screens, with the account places
 * (Reading stats, Badges, Privacy and Sign out; Settings is in the sidebar). Keyboard: arrows move, Escape closes and returns focus.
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
      <span class="caret" aria-hidden="true"></span>
    </button>
    @if (open()) {
      <div class="menu" role="menu" [attr.aria-label]="c.open" data-testid="account-menu-list" (keydown)="onMenuKey($event)">
        <div class="who" role="presentation">
          <span class="who-name" dir="auto">{{ name() }}</span>
          <span class="who-sync" dir="auto">{{ syncText() }}</span>
        </div>
        @for (item of items(); track item.id) {
          @if (item.divider) { <hr role="separator" /> }
          <button type="button" role="menuitem" class="item" tabindex="-1" [class.danger]="item.danger"
            [attr.data-testid]="'account-' + item.id" (click)="go(item)">
            <f-icon [name]="item.icon" [size]="18" />
            <span>{{ item.label }}</span>
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: block; }
    .trigger { display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 4px 10px 4px 5px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--fg); font: 600 14px var(--ui); cursor: pointer; }
    .trigger:hover, .trigger[aria-expanded='true'] { background: var(--surface-2); }
    .trigger.current { border-color: var(--line); }
    .trigger:focus-visible, .item:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .avatar { flex: none; width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
    .initial { display: grid; place-items: center; background: var(--accent); color: var(--accent-fg); font-size: 14px; }
    .name { max-width: 16ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .caret { width: 0; height: 0; border-inline: 4.5px solid transparent; border-top: 5px solid currentColor; opacity: .7; }
    .menu { position: absolute; z-index: 30; top: calc(100% + 6px); inset-inline-end: 0; width: 264px; padding: 6px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow); }
    .who { display: grid; gap: 2px; padding: 8px 10px 10px; border-bottom: 1px solid var(--line); margin-bottom: 4px; }
    .who-name { font-weight: 600; overflow-wrap: anywhere; }
    .who-sync { color: var(--muted); font-size: 12.5px; }
    hr { margin: 4px 0; border: 0; border-top: 1px solid var(--line); }
    .item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 38px; padding: 0 10px; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); font: 500 14px var(--ui); text-align: start; cursor: pointer; }
    .item:hover, .item:focus { background: var(--surface-2); outline: none; }
    .item f-icon { color: var(--muted); }
    .item.danger, .item.danger f-icon { color: var(--danger); }
  `,
})
export class AccountMenuComponent {
  protected readonly c = ACCOUNT_MENU_COPY;
  private readonly auth = inject(AuthApi);
  private readonly sync = inject(SyncEngine);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly open = signal(false);
  private readonly communication = inject(Communication);
  protected readonly items = computed<readonly MenuItem[]>(() => [
    { id: 'profile', label: this.c.profile, icon: 'user', path: '/profile' },
    { id: 'stats', label: this.c.stats, icon: 'stats', path: '/profile/stats' },
    { id: 'badges', label: this.c.badges, icon: 'checkCircle', path: '/profile/badges' },
    ...(this.communication.contact() ? [{ id: 'contact', label: translate('Contact us', 'تواصل معنا'), icon: 'help' as const, path: '/profile/contact' }] : []),
    { id: 'privacy', label: this.c.privacy, icon: 'lock', path: '/settings/privacy', divider: true },
    { id: 'sign-out', label: this.c.signOut, icon: 'signOut', path: '/settings', query: { section: 'account', signout: '1' }, divider: true, danger: true },
  ]);

  protected readonly name = computed(() => this.auth.profile()?.name || COPY.nav.profile);
  protected readonly firstName = computed(() => this.name().trim().split(/\s+/)[0]);
  protected readonly picture = computed(() => this.auth.profile()?.picture ?? null);
  protected readonly initial = computed(() => this.name().trim().charAt(0).toUpperCase() || '?');
  protected readonly syncText = computed(() => COPY.sync[this.sync.status()]);

  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  /** Profile, Badges and Settings have no sidebar entry, so the avatar marks them instead. */
  protected readonly inAccount = computed(() => /^\/(?:profile(?:\/(?:badges|contact))?|settings\/privacy)(?:[/?#]|$)/.test(this.url()));

  protected toggle(): void {
    if (this.open()) this.close(false);
    else this.show(0);
  }

  protected onTriggerKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.show(e.key === 'ArrowDown' ? 0 : this.items().length - 1);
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

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.close(true);
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onOutside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close(false);
  }

  private show(focusIndex: number): void {
    this.open.set(true);
    queueMicrotask(() => setTimeout(() => this.menuItems()[focusIndex]?.focus()));
  }

  private close(refocus: boolean): void {
    this.open.set(false);
    if (refocus) this.host.nativeElement.querySelector<HTMLElement>('.trigger')?.focus();
  }

  private menuItems(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[role=menuitem]'));
  }
}
