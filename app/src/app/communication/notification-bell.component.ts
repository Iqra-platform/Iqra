import { ChangeDetectionStrategy, Component, computed, effect, HostListener, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { translate } from '../core/app-language';
import { IconComponent } from '../ui/icon.component';
import { Communication } from './communication';

@Component({
  selector: 'iqra-notification-bell',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (api.notifications()) {
      <a routerLink="/notifications" [attr.aria-label]="label()" data-testid="notification-bell">
        <f-icon name="bell" [size]="21" />
        @if (api.unreadCount() > 0) { <span aria-hidden="true"></span> }
      </a>
    }
  `,
  styles: `
    :host { display: contents; }
    a { inline-size: 44px; block-size: 44px; display: inline-grid; place-items: center; position: relative;
      color: var(--accent); border-radius: var(--radius-control); margin-inline-start: auto; }
    a:hover { background: var(--surface-2); }
    a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    span { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; inline-size: 9px; block-size: 9px;
      border: 1px solid var(--surface); border-radius: 50%; background: var(--danger); }
  `,
})
export class NotificationBellComponent {
  protected readonly api = inject(Communication);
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

  @HostListener('document:visibilitychange')
  protected visible(): void {
    if (document.visibilityState === 'visible') void this.api.refreshUnread();
  }
}
