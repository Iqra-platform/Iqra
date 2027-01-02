import { appLanguage, translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthApi } from '../auth/auth.service';
import { exitGuestMode, isGuestMode } from '../auth/guest-mode';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { DB } from '../core/db';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { ManualSync } from '../sync/manual-sync';
import { SyncEngine } from '../sync/sync-engine';
import { COPY } from '../ui/copy';
import { IconComponent } from '../ui/icon.component';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';
import { CLEAR_DEVICE, FULL_RELOAD } from './clear-device';
import { SETTINGS_COPY } from './settings-copy';

/** Who is signed in, sync controls and sign-out. */
@Component({
  selector: 'iqra-account-section',
  imports: [SheetComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (localGuest()) {
      <h3 class="set-group">{{ guestCopy.group }}</h3>
      <div class="set-list" data-testid="guest-account-card">
        <div class="set-row">
          <span class="set-icon"><f-icon name="device" /></span>
          <span class="set-text">
            <span class="set-title">{{ guestCopy.title }}</span>
            <span class="set-desc">{{ guestCopy.body }}</span>
          </span>
          <button type="button" class="set-btn" data-testid="guest-connect-google" (click)="openSignIn()">{{ guestCopy.signIn }}</button>
        </div>
      </div>
    } @else {
    <h3 class="set-group">{{ c.syncGroup }}</h3>
    <div class="set-list">
      <div class="set-row">
        <span class="set-icon"><f-icon name="cloud" /></span>
        <span class="set-text">
          <span class="set-title" role="status" data-testid="sync-status">{{ statusText() }}</span>
          <span class="set-desc" data-testid="last-synced">{{ lastSyncedText() }}</span>
          @if (sync.lastError(); as err) {
            <span class="set-desc err" dir="auto">{{ err }}</span>
          }
        </span>
        <button type="button" class="set-btn" data-testid="sync-now" [disabled]="syncing()" (click)="syncNow()">
          {{ syncing() ? c.syncing : c.syncNow }}
        </button>
      </div>
      <label class="set-row">
        <span class="set-icon"><f-icon name="device" /></span>
        <span class="set-text">
          <span class="set-title">{{ c.syncMobile }}</span>
          <span class="set-desc">{{ c.syncMobileHint }}</span>
        </span>
        <input type="checkbox" role="switch" [checked]="mobile()" (change)="setMobile($event)" />
      </label>
    </div>

    @if (revokedSession(); as revoked) {
      <div class="set-list leave" role="status">
        <div class="set-row">
          <span class="set-text">
            <span class="set-title">{{ c.sessionEnded }}</span>
            <span class="set-desc">{{ c.sessionEndedHint(revoked.maxDevices) }}</span>
          </span>
          <button type="button" class="set-btn" [disabled]="reconnecting()" (click)="reconnect()">{{ c.reconnect }}</button>
        </div>
      </div>
    }
    @if (capabilities(); as account) {
      @if (account.devices.length) {
        <h3 class="set-group leave">{{ c.signedInDevices(account.devices.length, account.maxDevices) }}</h3>
        <div class="set-list">
          @for (device of account.devices; track device.sid) {
            <div class="set-row">
              <span class="set-icon"><f-icon name="device" /></span>
              <span class="set-text">
                <span class="set-title">{{ c.devicePlatform(device.platform) }}{{ device.current ? ' · ' + c.thisDevice : '' }}</span>
                <span class="set-desc">{{ deviceLastUsed(device.lastUsedAt) }}</span>
              </span>
            </div>
          }
        </div>
      }
    }
    <div class="set-list leave">
      <button type="button" class="set-row danger" data-testid="sign-out" (click)="confirming.set(true)">
        <span class="set-icon"><f-icon name="signOut" /></span>
        <span class="set-text set-title">{{ c.signOut }}</span>
      </button>
    </div>

    <f-sheet [open]="confirming()" [title]="c.confirmTitle" (closed)="cancel()">
      <p class="body">{{ c.confirmBody }}</p>
      <label class="check">
        <input type="checkbox" data-testid="clear-device" [checked]="clear()" (change)="clear.set($any($event.target).checked)" />
        <span class="grow">
          <span class="lbl">{{ c.clearLabel }}</span>
          <span class="sub">{{ c.clearHint }}</span>
        </span>
      </label>
      <div sheet-foot class="foot-row">
        <button type="button" class="btn" data-testid="cancel-sign-out" (click)="cancel()">{{ c.cancel }}</button>
        <span class="spacer"></span>
        <button type="button" class="btn danger solid" data-testid="confirm-sign-out" [disabled]="working()" (click)="confirm()">{{ c.confirm }}</button>
      </div>
    </f-sheet>
    }
  `,
  styles: `
    :host { display: block; }
    .leave { margin-top: 22px; }
    .err { color: var(--danger); }
    .grow { flex: 1; min-width: 0; }
    .lbl { display: block; font-size: 15px; }
    .sub { display: block; font-size: 13px; color: var(--muted); margin: 0; }
    .btn { min-height: 40px; padding: 0 14px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 600 14px var(--ui); cursor: pointer; }
    .btn:disabled { opacity: .55; cursor: default; }
    .btn.danger { color: var(--danger); }
    .btn.solid { background: var(--danger); border-color: var(--danger); color: var(--accent-fg); }
    .body { margin: 0 0 14px; font-size: 15px; }
    .check { display: flex; gap: 12px; align-items: flex-start; min-height: 40px; cursor: pointer; }
    .check input { width: 22px; height: 22px; margin-top: 2px; flex: none; accent-color: var(--accent); }
    .foot-row { display: flex; align-items: center; gap: 8px; width: 100%; }
    .spacer { flex: 1; }
  `,
})
export class AccountSection {
  protected readonly auth = inject(AuthApi);
  protected readonly sync = inject(SyncEngine);
  private readonly manual = inject(ManualSync);
  private readonly gateway = inject(COMMUNICATION_SESSION, { optional: true });
  protected readonly capabilities = computed(() => this.gateway?.capabilities?.() ?? null);
  protected readonly revokedSession = computed(() => this.gateway?.revokedSession?.() ?? null);
  protected readonly reconnecting = signal(false);
  private readonly db = inject(DB);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly clearDevice = inject(CLEAR_DEVICE);
  private readonly fullReload = inject(FULL_RELOAD);

  protected readonly c = SETTINGS_COPY.account;
  protected readonly localGuest = computed(() => this.auth.state() === 'signed-out' && isGuestMode());
  protected readonly guestCopy = {
    group: translate('Local mode', 'الوضع المحلي'),
    title: translate('Reading without an account', 'القراءة بدون حساب'),
    body: translate('Your books and notes are stored privately on this device. Connect Google Drive anytime to sync across devices.', 'كتبك وملاحظاتك محفوظة محليًا على هذا الجهاز. اربط Google Drive في أي وقت للمزامنة بين أجهزتك.'),
    signIn: translate('Sign in', 'تسجيل الدخول'),
  };
  protected readonly mobile = signal(getDevicePref('syncOnMobile', true));
  protected readonly syncing = signal(false);
  protected readonly confirming = signal(false);
  protected readonly clear = signal(false);
  protected readonly working = signal(false);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    // The wide header's account menu opens Sign out here, so its confirmation and device choice stay in one place.
    if (this.route.snapshot.queryParamMap.get('signout') === '1') this.confirming.set(true);
  }

  protected readonly statusText = computed(() => COPY.sync[this.sync.status()]);

  protected openSignIn(): void {
    exitGuestMode();
    void this.router.navigate(['/welcome']);
  }
  protected readonly lastSyncedText = computed(() => {
    const at = this.sync.lastSyncedAt();
    if (at === null) return this.c.neverSynced;
    return this.c.lastSynced(new Intl.DateTimeFormat(appLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(at));
  });

  protected deviceLastUsed(at: number): string {
    return this.c.lastActive(new Intl.DateTimeFormat(appLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(at));
  }

  protected async reconnect(): Promise<void> {
    this.reconnecting.set(true);
    try {
      await this.gateway?.connect?.();
      if (this.gateway?.accountId()) await this.sync.syncNow();
    } catch {
      // The account stays paused and the reader can retry.
    } finally {
      this.reconnecting.set(false);
    }
  }

  protected async syncNow(): Promise<void> {
    const allowance = this.manual.allowance();
    if (!allowance.allowed) {
      const time = new Intl.DateTimeFormat(appLanguage, { timeStyle: 'short' }).format(allowance.at);
      this.toast.show(this.c.syncLimited(time));
      return;
    }
    this.syncing.set(true);
    try {
      await this.manual.run();
    } finally {
      this.syncing.set(false);
    }
  }

  protected setMobile(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.mobile.set(on);
    setDevicePref('syncOnMobile', on);
  }

  protected cancel(): void {
    if (this.working()) return;
    this.confirming.set(false);
    this.clear.set(false);
    if (this.route.snapshot.queryParamMap.has('signout')) {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { signout: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  /** Signs out, and when asked removes this device's data. Drive is never touched. */
  protected async confirm(): Promise<void> {
    if (this.working()) return;
    this.working.set(true);
    const wipe = this.clear();
    try {
      // Sign-out is a flush event: push what is waiting first (bounded, so an offline device still signs out).
      await Promise.race([this.sync.flushPending().catch(() => undefined), new Promise((r) => setTimeout(r, 10_000))]);
      this.auth.signOut();
      if (!wipe) {
        this.confirming.set(false);
        await this.router.navigate(['/welcome']);
        return;
      }
      this.sync.ngOnDestroy();
      await this.clearDevice(this.db);
      this.fullReload('/welcome');
    } catch {
      this.toast.show(this.c.clearFailed);
      this.confirming.set(false);
      await this.router.navigate(['/welcome']);
    } finally {
      this.working.set(false);
    }
  }
}
