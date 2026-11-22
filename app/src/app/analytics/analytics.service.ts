import { DestroyRef, Injectable, computed, effect, inject } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { analyticsUserId } from './account-id';
import { analyticsConsent, appOpened, setEventSink, type EventSink } from './events';

export interface AnalyticsTransport {
  configure(enabled: boolean, userId: string | null): Promise<void>;
  record: EventSink;
}

const MIN_AWAY_MS = 5000;

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly auth = inject(AuthApi);
  private readonly subject = computed(() => this.auth.profile()?.subject);
  private readonly signedOut = computed(() => this.auth.state() === 'signed-out');
  private ready = false;
  private transport: AnalyticsTransport | null = null;
  private configuring = Promise.resolve();
  private generation = 0;
  private hiddenAt = 0;
  private pendingOpen: 'launch' | 'resume' | null = null;
  private hasOpened = false;

  constructor() {
    effect((cleanup) => {
      const enabled = analyticsConsent();
      const signedOut = this.signedOut();
      const subject = this.subject();
      const generation = ++this.generation;
      this.ready = false;
      setEventSink(null);
      if (!enabled) {
        this.pendingOpen = null;
        this.hasOpened = false;
      }
      this.configuring = this.configuring.then(() => this.configure(generation, enabled, signedOut, subject)).catch(() => undefined);
      cleanup(() => {
        this.generation++;
        setEventSink(null);
      });
    });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        this.hiddenAt = Date.now();
      } else {
        const duration = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
        this.hiddenAt = 0;
        if (analyticsConsent() && (!this.hasOpened || duration >= MIN_AWAY_MS)) this.recordOpen();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      setEventSink(null);
    });
  }

  private async configure(generation: number, enabled: boolean, signedOut: boolean, subject: string | undefined): Promise<void> {
    const current = () => generation === this.generation && analyticsConsent() === enabled;
    if (!current()) return;
    const native = isNativeApp();
    if (!this.transport && (enabled || native)) {
      this.transport = native
        ? (await import('./analytics-native')).nativeTransport()
        : await (await import('./analytics-web')).webTransport(() => current() && enabled);
    }
    if (!current() || !this.transport) return;
    const id = enabled && !signedOut ? await analyticsUserId(subject) : null;
    if (!current()) return;
    await this.transport.configure(enabled, id);
    if (!current() || !enabled) return;
    const transport = this.transport;
    this.ready = true;
    setEventSink((name, values) => {
      if (this.signedOut() !== signedOut || this.subject() !== subject) return;
      try {
        transport.record(name, { ...values, iqra_version: APP_VERSION });
      } catch {
        // Analytics must never interrupt the app.
      }
    });
    if (document.visibilityState === 'visible' && (!this.hasOpened || this.pendingOpen)) this.recordOpen();
  }

  private recordOpen(): void {
    const kind = this.pendingOpen ?? (this.hasOpened ? 'resume' : 'launch');
    // A WebView can become visible while the SDK or its new account identity is still loading.
    if (!this.ready) {
      this.pendingOpen = kind;
      return;
    }
    this.pendingOpen = null;
    this.hasOpened = true;
    appOpened(kind);
  }
}
