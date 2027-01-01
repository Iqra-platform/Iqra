import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { appLanguage, translate as t } from '../core/app-language';
import { IconComponent } from '../ui/icon.component';
import { Communication, type Notice } from './communication';

@Component({
  selector: 'iqra-notifications-page',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './communication.css',
  styles: `
    .item { display: flex; gap: 12px; align-items: flex-start; }
    .item f-icon { background: var(--accent-soft); color: var(--accent); padding: 8px; border-radius: 50%; flex: none; }
    .content { flex: 1; min-inline-size: 0; }
    .meta { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-block: 4px; }
    .meta time { white-space: nowrap; }
    .sr-only { position: absolute; inline-size: 1px; block-size: 1px; clip-path: inset(50%); overflow: hidden; white-space: nowrap; }
    .item.unread { background: var(--surface-2); }
    .content p { color: var(--muted); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
    .embedded { padding: 14px 16px 16px; }
    .embedded .heading { padding-bottom: 10px; border-bottom: 1px solid var(--line); }
    .embedded h2 { margin: 0; font-size: 16px; font-weight: 700; }
    .embedded .tabs { margin-block: 12px; }
    .close { display: grid; place-items: center; inline-size: 32px; block-size: 32px; min-height: 32px; padding: 0; border-radius: 8px; color: var(--muted); }
    .close:hover { background: var(--surface-2); color: var(--fg); }
    .heading-actions { display: flex; align-items: center; gap: 4px; }
    .row[aria-expanded='true'] { background: var(--surface-2); }
    .detail { margin: 0; padding: 8px 16px 12px; background: var(--surface-2); overflow-wrap: anywhere; white-space: pre-wrap; }
    .notice-state {
      display: grid;
      justify-items: start;
      gap: 10px;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--surface-2);
    }
    .notice-state p { margin: 0; font-size: 13.5px; line-height: 1.5; color: var(--muted); }
    .notice-state .error { color: var(--danger); }
    .retry-pill {
      display: inline-flex;
      align-items: center;
      min-height: 34px;
      padding: 0 14px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg);
      font-size: 13px;
      font-weight: 600;
      box-shadow: var(--shadow-sm);
      cursor: pointer;
    }
    .retry-pill:hover { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  `,
  template: `
    <section class="page" [class.embedded]="embedded()" [attr.aria-label]="t('Notifications', 'الإشعارات')">
      @if (!embedded()) { <a class="back" routerLink="/library">{{ t('Back to library', 'الرجوع للمكتبة') }}</a> }
      <div class="heading">
        @if (embedded()) { <h2>{{ t('Notifications', 'الإشعارات') }}</h2> }
        @else { <h1>{{ t('Notifications', 'الإشعارات') }}</h1> }
        <div class="heading-actions">
        @if (api.notificationPreferences()) {
          <button type="button" class="plain" (click)="showPreferences()" [attr.aria-expanded]="!!prefs()">
            {{ t('Preferences', 'التفضيلات') }}
          </button>
        }
        @if (embedded()) {
          <button type="button" class="plain close" [attr.aria-label]="t('Close notifications', 'إغلاق الإشعارات')" (click)="dismissed.emit()">
            <f-icon name="x" [size]="18" />
          </button>
        }
        </div>
      </div>
      @if (api.notificationPreferences() ? prefs() : null; as current) {
        <section class="card padded stack">
          <label><input type="checkbox" [checked]="current.newsEnabled" [disabled]="writing()" (change)="toggleNews($event)" />
            {{ t('Iqra product news', 'أخبار وميزات اقرأ') }}
          </label>
          <small>{{ t('Support replies remain in My requests.', 'ردود الدعم موجودة في طلباتي.') }}</small>
        </section>
      }
      <div class="tabs" role="group" [attr.aria-label]="t('Filter notifications', 'تصفية الإشعارات')">
        <button type="button" [attr.aria-pressed]="!unread()" (click)="load(false)">{{ t('All', 'الكل') }}</button>
        <button type="button" [attr.aria-pressed]="unread()" (click)="load(true)">{{ t('Unread', 'غير مقروءة') }}</button>
      </div>
      @if (api.connectionRequired()) {
        <div class="notice-state" role="status">
          <p>{{ connectionMessage() }}</p>
          @if (!api.connecting()) {
            <button type="button" class="retry-pill" (click)="api.connect()">{{ t('Retry', 'حاول مجددًا') }}</button>
          }
        </div>
      }
      @if (loading()) { <p class="muted" role="status">{{ t('Loading notifications…', 'جاري تحميل الإشعارات…') }}</p> }
      @if (error()) {
        <div class="notice-state" role="alert">
          <p class="error">{{ errorMessage() }}</p>
          <button type="button" class="retry-pill" (click)="load(unread())">{{ t('Retry', 'حاول مجددًا') }}</button>
        </div>
      }
      @if (!loading() && !error() && !api.connectionRequired() && !items().length) {
        <div class="notice-state">
          <p>{{ unread() ? t('No unread notifications.', 'لا توجد إشعارات غير مقروءة.') : t('No notifications yet.', 'لا توجد إشعارات بعد.') }}</p>
        </div>
      }
      @if (items().length) {
        <div class="card">
          @for (item of items(); track item.id) {
            <button type="button" class="row item" [class.unread]="!item.readAt" [attr.aria-expanded]="expanded() === item.id" (click)="open(item)">
              <f-icon [name]="item.source === 'badge' ? 'checkCircle' : item.source === 'support' ? 'help' : 'bell'" [size]="18" />
              <div class="content">
                <strong dir="auto">{{ item.title }}</strong>
                <small class="meta">
                  <span>{{ source(item.source) }} @if (!item.readAt) { <span class="sr-only">{{ t('Unread', 'غير مقروءة') }}</span> }</span>
                  <time [attr.datetime]="item.createdAt">{{ date(item.createdAt) }}</time>
                </small>
                @if (expanded() !== item.id) { <p dir="auto">{{ item.body }}</p> }
              </div>
            </button>
            @if (expanded() === item.id) { <p class="detail" dir="auto">{{ item.body }}</p> }
          }
        </div>
        @if (cursor()) { <button type="button" class="plain" [disabled]="loading()" (click)="load(unread(), true)">{{ t('More notifications', 'إشعارات أقدم') }}</button> }
        <button type="button" class="plain" [disabled]="!canMarkAll() || writing()" (click)="markAll()">
          {{ t('Mark all as read', 'تحديد الكل كمقروء') }}
        </button>
      }
    </section>
  `,
})
export class NotificationsPage {
  readonly embedded = input(false);
  readonly dismissed = output<void>();
  protected readonly api = inject(Communication);
  private readonly router = inject(Router);
  protected readonly t = t;
  protected readonly unread = signal(true);
  protected readonly loading = signal(false);
  protected readonly writing = signal(false);
  protected readonly error = signal(false);
  private readonly remoteItems = signal<Notice[]>([]);
  private readonly reviewedBadges = signal<string[]>([]);
  protected readonly canMarkAll = computed(() =>
    (!!this.cutoff() && this.api.unreadCount() > this.api.badges.unread()) ||
    this.api.badges.items().some(item => item.readAt === null && this.reviewedBadges().includes(item.id)));
  protected readonly items = computed(() => {
    const remote = this.remoteItems();
    const lower = this.cursor() && remote.at(-1)?.createdAt;
    const local = this.api.badges.items().filter(item => (!this.unread() || !item.readAt) &&
      (!lower || Date.parse(item.createdAt) >= Date.parse(lower)));
    return [...remote, ...local].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
  protected readonly cutoff = signal<string | null>(null);
  protected readonly cursor = signal<string | null>(null);
  protected readonly expanded = signal<string | null>(null);
  protected readonly prefs = signal<{ newsEnabled: boolean; revision: number } | null>(null);
  private account: string | null = null;
  private badgeScope: string | null = null;
  private sequence = 0;
  private readonly time = new Intl.RelativeTimeFormat(appLanguage, { numeric: 'always' });

  constructor() {
    effect(() => {
      const account = this.api.account();
      const scope = this.api.badges.scope();
      if (this.account === account && this.badgeScope === scope) return;
      this.account = account;
      this.badgeScope = scope;
      this.reviewedBadges.set([]);
      this.sequence++;
      this.remoteItems.set([]);
      this.expanded.set(null);
      this.cutoff.set(null);
      this.cursor.set(null);
      this.prefs.set(null);
      this.writing.set(false);
      this.loading.set(false);
      if (account || scope) void this.load(this.unread());
    });
  }

  protected isOnline(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine;
  }

  protected connectionMessage(): string {
    if (this.api.connecting()) return t('Connecting…', 'جاري الاتصال…');
    if (!this.isOnline()) return t('You’re offline. New notifications will appear when you’re back online.', 'أنت غير متصل بالإنترنت. ستظهر الإشعارات الجديدة عند عودة الاتصال.');
    return t('Reconnect your account to load new notifications.', 'أعد الاتصال بحسابك لعرض الإشعارات الجديدة.');
  }

  protected errorMessage(): string {
    if (!this.isOnline()) return t('You’re offline. Try again when you’re back online.', 'أنت غير متصل بالإنترنت. حاول مجددًا عند عودة الاتصال.');
    return t('Could not update notifications. Try again.', 'تعذّر تحديث الإشعارات. حاول مرة أخرى.');
  }

  protected source(value: Notice['source']): string {
    const labels = { badge: t('Achievement', 'إنجاز'), campaign: t('Iqra team', 'فريق اقرأ'), support: t('Support', 'الدعم') };
    return labels[value];
  }

  protected date(value: string): string {
    const age = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 1000));
    if (!Number.isFinite(age)) return '';
    if (age < 60) return t('Just now', 'الآن');
    if (age < 3600) return this.time.format(-Math.floor(age / 60), 'minute');
    if (age < 86400) return this.time.format(-Math.floor(age / 3600), 'hour');
    if (age < 30 * 86400) return this.time.format(-Math.floor(age / 86400), 'day');
    if (age < 365 * 86400) return this.time.format(-Math.floor(age / (30 * 86400)), 'month');
    return this.time.format(-Math.floor(age / (365 * 86400)), 'year');
  }

  protected async load(unread: boolean, more = false): Promise<void> {
    const request = ++this.sequence;
    const cursor = more ? this.cursor() : null;
    if (this.unread() !== unread) this.remoteItems.set([]);
    if (!more) this.reviewedBadges.set(this.api.badges.items().filter(item => !item.readAt).map(item => item.id));
    this.unread.set(unread);
    this.error.set(false);
    if (!this.api.account()) {
      this.remoteItems.set([]);
      this.cursor.set(null);
      this.cutoff.set(null);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    try {
      const result = await this.api.inbox(unread, cursor ?? undefined);
      if (request !== this.sequence) return;
      const items = more ? [...this.remoteItems(), ...result.items] : result.items;
      this.remoteItems.set([...new Map(items.map(item => [item.id, item])).values()]);
      this.cursor.set(result.nextCursor);
      if (!more) this.cutoff.set(result.cutoff);
    } catch {
      if (request === this.sequence) this.error.set(true);
    } finally {
      if (request === this.sequence) this.loading.set(false);
    }
  }

  protected async open(item: Notice): Promise<void> {
    const account = this.api.account();
    const scope = this.api.badges.scope();
    if (!account && !scope) return;
    this.expanded.update(value => value === item.id ? null : item.id);
    if (!item.readAt) {
      if (item.id.startsWith('local-badge:') && scope) this.api.badges.mark(scope, [item.id]);
      else if (account) await this.mark({ ids: [item.id] });
    }
    if (this.api.account() !== account || this.api.badges.scope() !== scope) return;
    if (item.target?.kind === 'badge' || item.target?.kind === 'badges') void this.navigate(['/profile/badges']);
    if (item.target?.kind === 'contact' && this.api.contact()) void this.navigate(['/settings/contact']);
    if (item.target?.kind === 'library') void this.navigate(['/library']);
    if (item.target?.kind === 'support' && item.target.ticketId && this.api.contact()) {
      void this.navigate(['/settings/contact'], { queryParams: { ticket: item.target.ticketId } });
    }
  }

  private async navigate(path: string[], extras?: Parameters<Router['navigate']>[1]): Promise<void> {
    if (await this.router.navigate(path, extras)) this.dismissed.emit();
  }

  protected async markAll(): Promise<void> {
    const through = this.cutoff();
    const scope = this.api.badges.scope();
    const markRemote = this.api.unreadCount() > this.api.badges.unread();
    if (scope) this.api.badges.mark(scope, this.reviewedBadges());
    if (markRemote && through) await this.mark({ through });
  }

  private async mark(input: { ids: string[] } | { through: string }): Promise<void> {
    if (this.writing()) return;
    const account = this.api.account();
    this.writing.set(true);
    try {
      await this.api.markRead(input);
      if (this.api.account() === account) await this.load(this.unread());
    } catch {
      if (this.api.account() === account) this.error.set(true);
    } finally {
      if (this.api.account() === account) this.writing.set(false);
    }
  }

  protected async showPreferences(): Promise<void> {
    if (!this.api.notificationPreferences()) return;
    if (this.prefs()) {
      this.prefs.set(null);
      return;
    }
    const account = this.api.account();
    try {
      const prefs = await this.api.preferences();
      if (this.api.account() === account) this.prefs.set(prefs);
    } catch {
      if (this.api.account() === account) this.error.set(true);
    }
  }

  protected async toggleNews(event: Event): Promise<void> {
    const prefs = this.prefs();
    if (!prefs || this.writing()) return;
    const account = this.api.account();
    const checkbox = event.target as HTMLInputElement;
    this.writing.set(true);
    try {
      await this.api.savePreferences({ revision: prefs.revision, newsEnabled: checkbox.checked, locale: appLanguage });
      const fresh = await this.api.preferences();
      if (this.api.account() === account) this.prefs.set(fresh);
    } catch {
      checkbox.checked = prefs.newsEnabled;
      if (this.api.account() === account) this.error.set(true);
    } finally {
      if (this.api.account() === account) this.writing.set(false);
    }
  }
}
