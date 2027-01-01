import { ChangeDetectionStrategy, Component, computed, effect, HostListener, inject, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { IconComponent } from '../ui/icon.component';
import { Communication } from './communication';
import { NotificationsPage } from './notifications.page';

let nextInboxId = 0;

@Component({
  selector: 'iqra-notification-bell',
  imports: [IconComponent, NotificationsPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (api.notifications()) {
      <button #trigger type="button" class="bell" [attr.popovertarget]="panelId"
        [attr.aria-expanded]="isOpen()" [attr.aria-controls]="panelId" [attr.aria-label]="label()"
        (click)="position(trigger, panel); api.connect()" data-testid="notification-bell">
        <f-icon name="bell" [size]="21" />
        @if (api.unreadCount() > 0) { <span class="dot" aria-hidden="true"></span> }
      </button>
      <div #panel popover="auto" [id]="panelId" class="popover" role="dialog"
        [attr.aria-label]="title" (toggle)="isOpen.set(panel.matches(':popover-open'))">
        @if (isOpen()) { <iqra-notifications-page [embedded]="true" (dismissed)="panel.hidePopover()" /> }
      </div>
    }
  `,
  styles: `
    :host { display: contents; }
    .bell { border: 1px solid var(--line); background: var(--surface); cursor: pointer; padding: 0; inline-size: 38px; block-size: 38px; display: inline-grid; place-items: center; position: relative;
      color: var(--muted); border-radius: var(--radius-control); margin-inline-start: auto; box-shadow: var(--shadow-sm);
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out); }
    :host-context(.header-actions) .bell { margin-inline-start: 0; }
    .bell:hover { background: var(--surface-2); border-color: var(--line-strong); color: var(--fg); }
    .bell:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .dot { position: absolute; inset-block-start: 7px; inset-inline-end: 7px; inline-size: 7px; block-size: 7px;
      border: 1.5px solid var(--surface); border-radius: 50%; background: var(--accent-2, var(--danger)); }
    .popover { position: fixed; inset: auto; margin: 0; padding: 0; inline-size: min(25rem, calc(100vw - 24px));
      color: var(--fg); background: var(--surface); border: 1px solid var(--line);
      border-radius: var(--radius-card); overflow: auto; overscroll-behavior: contain;
      box-shadow: 0 12px 34px rgb(0 0 0 / 22%); box-sizing: border-box; }

  `,
})
export class NotificationBellComponent {
  protected readonly api = inject(Communication);
  protected readonly title = translate('Notifications', 'الإشعارات');
  protected readonly panelId = 'reader-notification-inbox-' + ++nextInboxId;
  protected readonly isOpen = signal(false);
  protected readonly label = computed(() => {
    const count = this.api.unreadCount();
    return count ? translate('Notifications, unread: ' + count, 'الإشعارات، غير المقروءة: ' + count) :
      translate('Notifications', 'الإشعارات');
  });

  constructor() {
    effect(() => {
      if (this.api.notifications()) void this.api.refreshUnread();
    });
  }

  protected position(trigger: HTMLElement, panel: HTMLElement): void {
    const anchor = trigger.getBoundingClientRect();
    const width = Math.min(400, window.innerWidth - 24);
    const align = getComputedStyle(trigger).direction === 'rtl' ? anchor.left : anchor.right - width;
    panel.style.left = Math.max(12, Math.min(align, window.innerWidth - width - 12)) + 'px';
    const top = anchor.bottom + 8;
    panel.style.top = top + 'px';
    panel.style.maxHeight = Math.max(80, window.innerHeight - top - 12) + 'px';
  }

  @HostListener('document:visibilitychange')
  protected visible(): void {
    if (document.visibilityState === 'visible') void this.api.refreshUnread();
  }
}
