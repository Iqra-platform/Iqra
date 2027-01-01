import { DestroyRef, Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { RemoteConfig } from '../core/remote-config';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { analyticsUserId } from './account-id';
import {
  ANALYTICS_CONSENT_KEY, analyticsConsent, applyAnalyticsConsent, sessionEnded, sessionOpened, setEventSink, type EventSink,
} from './events';
import { ForegroundSession } from './foreground-session';
import { OfflineAnalyticsQueue, type CapturedEvent } from './offline-queue';

export interface AnalyticsTransport {
  configure(enabled: boolean, userId: string | null): Promise<void>;
  record: EventSink;
}

interface Identity {
  email?: string;
  subject?: string;
}

interface Collection {
  account?: string;
  subject?: string;
  guest: boolean;
  initializing: boolean;
  ready: boolean;
  scope?: string;
  waiting: CapturedEvent[];
}

const MIN_AWAY_MS = 5000;
const WAITING_LIMIT = 2000;

export function appSurface(native: boolean): 'android' | 'pwa' | 'web' {
  if (native) return 'android';
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true ? 'pwa' : 'web';
}

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly auth = inject(AuthApi);
  private readonly activityInjector = inject(Injector);
  private readonly config = inject(RemoteConfig);
  private activityAttempt = '';
  private readonly email = computed(() => this.auth.profile()?.email);
  private readonly subject = computed(() => this.auth.profile()?.subject);
  private readonly signedOut = computed(() => this.auth.state() === 'signed-out');
  private readonly remoteProfile = signal<Identity | undefined>(undefined);
  private readonly native = isNativeApp();
  private readonly surface = appSurface(this.native);
  private readonly session = new ForegroundSession(
    (totalSec) => sessionEnded(totalSec),
    (sec) => { void this.recordDailyActivity(sec); },
  );
  private queue: OfflineAnalyticsQueue | undefined;
  private queueCleanup = Promise.resolve();
  private transport: AnalyticsTransport | null = null;
  private configuration = Promise.resolve();
  private active: Collection | undefined;
  private drainTimer: ReturnType<typeof setTimeout> | undefined;
  private foregroundLock: AbortController | undefined;
  private releaseForeground: (() => void) | undefined;
  private hiddenAt = 0;
  private visible = false;
  private pageHidden = false;
  private hasOpened = false;

  constructor() {
    effect((cleanup) => {
      if (!analyticsConsent()) {
        this.hasOpened = false;
        this.activityAttempt = '';
        setDevicePref('daily-activity', '');
        this.disable();
        return;
      }
      if (!this.accountMatches()) {
        this.disable();
        return;
      }
      if (this.remoteProfile()) untracked(() => this.remoteProfile.set(undefined));
      const subject = this.signedOut() ? undefined : this.subject();
      const guest = this.signedOut();
      const account = this.email();
      const current: Collection = { account, subject, guest, initializing: false, ready: false, waiting: [] };
      this.active = current;
      setEventSink((name, values) => {
        if (!this.isCurrent(current)) return;
        this.capture(current, {
          name,
          values: {
            ...values,
            app_surface: this.surface,
            iqra_version: APP_VERSION,
            user_state: current.guest ? 'guest' : 'signed_in',
          },
          capturedAt: Date.now(),
          offline: !navigator.onLine,
        });
      });
      this.updateLifecycle();
      cleanup(() => {
        this.active = undefined;
        this.stopForeground(false);
        setEventSink(null);
      });
      this.prepare(current);
    });

    const update = () => {
      this.updateLifecycle();
      this.reconnect();
    };
    const hide = () => {
      this.pageHidden = true;
      this.updateLifecycle();
    };
    const show = () => {
      this.pageHidden = false;
      update();
    };
    const blur = () => this.stopForeground(true);
    const storage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage) return;
      if (event.key === ANALYTICS_CONSENT_KEY || event.key === null) {
        applyAnalyticsConsent(event.newValue === null || event.newValue === 'true');
      }
      if (event.key === 'iqra.profile' || event.key === null) {
        try { this.remoteProfile.set(JSON.parse(event.newValue ?? 'null') ?? {}); }
        catch { this.remoteProfile.set({}); }
      }
    };
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    window.addEventListener('blur', blur);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    window.addEventListener('online', update);
    window.addEventListener('storage', storage);
    inject(DestroyRef).onDestroy(() => {
      this.active = undefined;
      this.stopForeground(false);
      clearTimeout(this.drainTimer);
      setEventSink(null);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('online', update);
      window.removeEventListener('storage', storage);
    });
  }

  private accountMatches(): boolean {
    const email = this.email();
    const subject = this.subject();
    const peer = this.remoteProfile();
    return !peer || (peer.email === email && peer.subject === subject);
  }

  private isCurrent(current: Collection): boolean {
    return this.active === current && analyticsConsent() && this.accountMatches()
      && current.account === this.email() && current.guest === this.signedOut()
      && (current.guest || current.subject === this.subject());
  }

  private disable(): void {
    if (!this.native && !analyticsConsent()) {
      this.queueCleanup = this.queueCleanup.then(() => this.clearQueue()).catch(() => undefined);
    }
    this.configuration = this.configuration.then(async () => {
      if (!this.transport && this.native) this.transport = (await import('./analytics-native')).nativeTransport();
      if (!this.active) await this.transport?.configure(false, null);
    }).catch(() => undefined);
  }

  private async clearQueue(): Promise<void> {
    const exists = this.queue || (await indexedDB.databases?.())?.some((db) => db.name === 'iqra-analytics');
    if (exists) await this.offlineQueue().events.clear();
  }

  private offlineQueue(): OfflineAnalyticsQueue {
    return this.queue ??= new OfflineAnalyticsQueue();
  }

  private prepare(current: Collection): void {
    if (!this.isCurrent(current) || current.initializing || current.ready) return;
    current.initializing = true;
    // Resolve the capture identity and persist queued events even while the SDK chunk is unavailable.
    const identity = Promise.resolve().then(async () => {
      const id = await analyticsUserId(current.subject).catch(() => null);
      await this.queueCleanup;
      if (!this.isCurrent(current)) return id;
      const scope = id ?? (current.guest ? 'guest' : undefined);
      if (!this.native && scope) {
        current.scope = scope;
        void this.offlineQueue().retain(scope).catch(() => undefined);
        for (const event of current.waiting.splice(0)) this.capture(current, event);
      }
      return id;
    });
    this.configuration = this.configuration.then(async () => {
      const id = await identity;
      if (!this.isCurrent(current)) return;
      if (!this.transport) {
        this.transport = this.native
          ? (await import('./analytics-native')).nativeTransport()
          : await (await import('./analytics-web')).webTransport(() => this.isCurrent(current));
      }
      if (!this.transport || !this.isCurrent(current)) return;
      await this.transport.configure(true, id);
      if (!this.isCurrent(current)) return;
      current.ready = true;
      this.deliverPending(current);
    }).catch(() => undefined).finally(() => { current.initializing = false; });
  }

  private reconnect(): void {
    const current = this.active;
    if (!current || !navigator.onLine || !this.isCurrent(current)) return;
    if (current.ready) this.deliverPending(current);
    else this.prepare(current);
  }

  private async recordDailyActivity(seconds: string | number): Promise<void> {
    if (!analyticsConsent() || !this.config.flag('reader.activity.enabled') || !navigator.onLine
        || typeof seconds !== 'number' || seconds < 10) return;
    const session = this.activityInjector.get(COMMUNICATION_SESSION, null);
    const account = session?.accountId();
    if (!session || !account) return;
    const day = new Date().toISOString().slice(0, 10);
    const key = account + ':' + day;
    if (this.activityAttempt === key || getDevicePref('daily-activity', '') === key) return;
    // One transmission attempt per account/device/day. Do not queue history offline.
    this.activityAttempt = key;
    try {
      const response = await session.request('/v1/me/activity', { method: 'POST' });
      if (response.status === 204 && session.accountId() === account && analyticsConsent()) setDevicePref('daily-activity', key);
    } catch { /* Foreground analytics never interrupt reading. */ }
  }

  private capture(current: Collection, event: CapturedEvent): void {
    if (current.ready && (this.native || !event.offline) && this.send(current, event)) return;
    if (!this.native && current.scope) {
      void this.offlineQueue().append(current.scope, event)
        .then(() => this.scheduleDrain(current))
        .catch(() => undefined);
    } else {
      current.waiting.push(event);
      if (current.waiting.length > WAITING_LIMIT) current.waiting.shift();
    }
  }

  private send(current: Collection, event: CapturedEvent): boolean {
    if (!this.isCurrent(current) || !current.ready || !this.transport || (!this.native && !navigator.onLine)) return false;
    try {
      this.transport.record(event.name, {
        ...event.values, delivery_mode: !this.native && event.offline ? 'offline_replay' : 'live',
      });
      return true;
    } catch {
      return false;
    }
  }

  private deliverPending(current: Collection): void {
    if (!this.native && !navigator.onLine) return;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const event of current.waiting.splice(0)) {
      if (event.capturedAt > cutoff) this.send(current, event);
    }
    this.scheduleDrain(current);
  }

  private scheduleDrain(current: Collection): void {
    const scope = current.scope;
    if (!scope || !current.ready || !navigator.onLine || !this.isCurrent(current) || this.drainTimer !== undefined) return;
    this.drainTimer = setTimeout(() => {
      this.drainTimer = undefined;
      if (!this.isCurrent(current)) {
        if (this.active) this.scheduleDrain(this.active);
        return;
      }
      void this.offlineQueue().drainBatch(scope, (event) => this.send(current, event))
        .then((more) => { if (more) this.scheduleDrain(current); })
        .catch(() => undefined);
    }, 0);
  }

  private updateLifecycle(): void {
    const visible = !this.pageHidden && document.visibilityState === 'visible';
    if (this.visible && !visible) this.hiddenAt = Date.now();
    if (visible && this.active && (!this.hasOpened || (!this.visible && Date.now() - this.hiddenAt >= MIN_AWAY_MS))) {
      sessionOpened(this.hasOpened ? 'resume' : 'launch');
      this.hasOpened = true;
    }
    this.visible = visible;
    if (visible && document.hasFocus() && this.active && this.isCurrent(this.active)) this.startForeground();
    else this.stopForeground(true);
  }

  private startForeground(): void {
    if (this.native || !navigator.locks) {
      this.session.start();
      return;
    }
    if (this.foregroundLock) return;
    const controller = new AbortController();
    this.foregroundLock = controller;
    void navigator.locks.request('iqra-analytics-foreground', { signal: controller.signal }, () => {
      if (controller.signal.aborted) return;
      this.session.start();
      return new Promise<void>((resolve) => { this.releaseForeground = resolve; });
    }).catch(() => undefined);
  }

  private stopForeground(reportTail: boolean): void {
    this.session.stop(reportTail);
    this.foregroundLock?.abort();
    this.foregroundLock = undefined;
    this.releaseForeground?.();
    this.releaseForeground = undefined;
  }
}
