import { Component, Injector, computed, inject, signal } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { exitGuestMode, isGuestMode } from '../auth/guest-mode';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { translate } from '../core/app-language';
import { DevGatewayAccessError, DevGatewayConsentError } from '../debug/dev-gateway-session';
import { DRIVE_ADAPTER } from './drive-adapter';
import { SyncScheduler } from './sync-scheduler';
import { COPY } from '../ui/copy';
import { ToastService } from '../ui/toast.service';
import { SyncEngine } from './sync-engine';

/** The sync status line. Paused and error states are buttons: reconnect, or retry. */
@Component({
  selector: 'iqra-sync-status',
  template: `
    @if (localGuest()) {
      <button type="button" class="status" data-status="local" data-testid="guest-sign-in" [disabled]="busy()" (click)="signInGuest()">
        <span class="dot" aria-hidden="true"></span>
        <span>{{ guestText }}</span>
      </button>
    } @else if (actionable()) {
      <button type="button" class="status" [attr.data-status]="sync.status()" [disabled]="busy()" (click)="act()">
        <span class="dot" aria-hidden="true"></span>
        <span>{{ text() }}</span>
      </button>
    } @else {
      <p class="status" role="status" [attr.data-status]="displayStatus()">
        <span class="dot" aria-hidden="true"></span>
        <span>{{ text() }}</span>
      </p>
    }
  `,
  styles: `
    :host { display: block; }
    .status {
      display: flex;
      align-items: center;
      gap: var(--sync-gap, 8px);
      margin: 0;
      padding: var(--sync-padding, 8px 0);
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: var(--sync-font-size, 13px);
      text-align: start;
    }
    button.status { cursor: pointer; }
    button.status:disabled { cursor: default; opacity: 0.6; }
    .dot { width: var(--sync-dot, 8px); height: var(--sync-dot, 8px); border-radius: 50%; flex: none; background: var(--muted); }
    [data-status='saving'] .dot, [data-status='pending'] .dot, [data-status='connecting'] .dot { background: var(--accent); }
    [data-status='held'] .dot { background: var(--warn); }
    [data-status='synced'] .dot { background: var(--ok); }
    [data-status='paused'] .dot { background: var(--warn); }
    [data-status='local'] .dot { background: var(--accent-2, var(--accent)); }
    [data-status='error'] .dot { background: var(--danger); }
    [data-status='paused'], [data-status='local'], [data-status='error'] { color: var(--fg); }
  `,
})
export class SyncStatusComponent {
  protected readonly sync = inject(SyncEngine);
  private readonly auth = inject(AuthApi);
  private readonly gatewaySession = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  protected readonly guestText = translate('Local only · Sign in to sync', 'حفظ محلي فقط · سجّل الدخول للمزامنة');
  protected readonly localGuest = computed(() => this.auth.state() === 'signed-out' && isGuestMode());
  protected readonly busy = signal(false);
  protected readonly connecting = computed(() =>
    this.sync.status() === 'paused' && !!this.gatewaySession?.connecting?.() && !this.gatewaySession.accountId(),
  );
  protected readonly displayStatus = computed(() => this.connecting() ? 'connecting' : this.sync.status());
  protected readonly text = computed(() => this.connecting() ? COPY.sync.connecting : COPY.sync[this.sync.status()]);
  protected readonly actionable = computed(() => {
    if (this.connecting()) return false;
    const status = this.sync.status();
    return status === 'paused' || status === 'error';
  });

  protected async signInGuest(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.signIn();
      if (this.auth.state() !== 'signed-out') {
        exitGuestMode();
        this.injector.get(SyncScheduler, null)?.start();
        void this.injector.get(DRIVE_ADAPTER, null)?.ensureBooksFolder().catch(() => undefined);
        await this.sync.syncNow();
      }
    } catch {
      // Popup closed or failed: stay in local guest mode.
    } finally {
      this.busy.set(false);
    }
  }

  /** Paused: reconnect, then sync. Error: sync again. */
  protected async act(): Promise<void> {
    this.busy.set(true);
    try {
      if (this.sync.status() === 'paused') {
        if (this.gatewaySession) {
          if (this.auth.state() === 'signed-out') await this.auth.reconnect();
          if (!this.gatewaySession.accountId()) await this.gatewaySession.connect?.();
        } else if (this.auth.state() !== 'signed-in') {
          await this.auth.reconnect();
        }
      }
      await this.sync.syncNow();
    } catch (error) {
      if (error instanceof DevGatewayAccessError) {
        this.toast.show(translate(
          'Sign in to Cloudflare Access on the Dev Gateway first, then retry.',
          'سجّل الدخول إلى Cloudflare Access على خادم التطوير أولًا ثم أعد المحاولة.',
        ));
      } else if (error instanceof DevGatewayConsentError) {
        this.toast.show(translate(
          'Google did not grant Drive sync access. Try again and approve all permissions.',
          'لم يمنح Google صلاحية مزامنة Drive. حاول مرة أخرى ووافق على جميع الصلاحيات.',
        ));
      }
      // The reconnect popup was closed or failed: stay paused.
    } finally {
      this.busy.set(false);
    }
  }
}
