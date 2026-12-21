import { Injectable, OnDestroy, Signal, computed, inject, signal } from '@angular/core';
import { DEBUG_TOOLS } from '../debug/debug-flag';
import { androidConfigUrl } from '../../environments/deployment';
import { APP_VERSION } from './app-version';
import { CLOCK } from './clock';
import { getDevicePref, setDevicePref } from './device-prefs';
import { isNativeApp } from './platform';

/** A number setting: its bundled default and the safe range every value is clamped to. */
interface NumberSpec {
  def: number;
  min: number;
  max: number;
}

/**
 * Every value the remote configuration may change (docs/features/platform/remote-config.md and sync-policy.md). The ranges
 * are compiled into each release, so a wrong config can tune behaviour but never cause a request storm or hold data back
 * for long. A key not listed here is ignored.
 */
export const NUMBER_SPECS = {
  'sync.class.annotations.debounceSec': { def: 120, min: 5, max: 1800 },
  'sync.class.annotations.maxWaitSec': { def: 600, min: 60, max: 7200 },
  'sync.class.readingState.maxWaitSec': { def: 900, min: 120, max: 7200 },
  'sync.class.library.debounceSec': { def: 10, min: 2, max: 600 },
  'sync.class.library.maxWaitSec': { def: 120, min: 10, max: 1800 },
  'sync.class.library.urgentDebounceSec': { def: 2, min: 1, max: 60 },
  'sync.class.settings.debounceSec': { def: 5, min: 2, max: 300 },
  'sync.class.settings.maxWaitSec': { def: 30, min: 10, max: 900 },
  'sync.class.review.debounceSec': { def: 120, min: 5, max: 1800 },
  'sync.class.review.maxWaitSec': { def: 600, min: 60, max: 7200 },
  'sync.poll.visibleSec': { def: 300, min: 60, max: 3600 },
  'sync.poll.idleSec': { def: 900, min: 300, max: 7200 },
  'sync.poll.idlePasses': { def: 3, min: 1, max: 10 },
  'sync.staleSec': { def: 300, min: 30, max: 3600 },
  'sync.live.annotationDebounceSec': { def: 2, min: 1, max: 60 },
  'sync.live.positionSettleSec': { def: 5, min: 2, max: 120 },
  'sync.live.reviewDebounceSec': { def: 3, min: 1, max: 30 },
  'sync.live.fallbackPollSec': { def: 20, min: 10, max: 300 },
  'sync.live.soloGraceSec': { def: 120, min: 30, max: 600 },
  'sync.focusStaleSec': { def: 15, min: 5, max: 300 },
  'sync.manual.cooldownSec': { def: 30, min: 10, max: 600 },
  'sync.manual.perHour': { def: 6, min: 1, max: 60 },
  'sync.manual.perDay': { def: 30, min: 5, max: 500 },
  'sync.auto.passesPerHour': { def: 30, min: 5, max: 120 },
  'sync.auto.passesPerDay': { def: 200, min: 30, max: 2000 },
  'sync.retry.baseSec': { def: 2, min: 1, max: 60 },
  'sync.retry.factor': { def: 2, min: 1.5, max: 4 },
  'sync.retry.maxSec': { def: 300, min: 30, max: 3600 },
  'sync.retry.jitter': { def: 0.3, min: 0, max: 0.5 },
  'config.refreshMin': { def: 15, min: 5, max: 60 },
} satisfies Record<string, NumberSpec>;

export const FLAG_DEFAULTS = {
  /** Kill switch: local saving continues, Drive sync pauses. */
  'sync.enabled': true,
  /** Kill switches for book file transfers. */
  'transfer.uploads.enabled': true,
  'transfer.downloads.enabled': true,
  'reader.notifications.enabled': false,
  'reader.notifications.preferences.enabled': false,
  'reader.contact.enabled': false,
  'reader.coupons.enabled': false,
  'reader.activity.enabled': DEBUG_TOOLS,
} satisfies Record<string, boolean>;

export type NumberKey = keyof typeof NUMBER_SPECS;
export type FlagKey = keyof typeof FLAG_DEFAULTS;
type Values = Partial<Record<NumberKey | FlagKey, number | boolean>>;

/** The document at /config/v1.json. */
export interface ConfigDoc {
  schema: 1;
  version: string;
  values?: Record<string, unknown>;
  rules?: { platform?: string; minAppVersion?: string; maxAppVersion?: string; values?: Record<string, unknown> }[];
}

export interface ConfigContext {
  platform: 'web' | 'android';
  appVersion: string;
}

interface Stored {
  version: string;
  fetchedAt: number;
  doc: ConfigDoc;
}

const STORE_KEY = 'remoteConfig';
const FETCH_TIMEOUT_MS = 3000;
const HINT_REFRESH_INTERVAL_MS = 30_000;

/** Reads one value from a document: known key, right type, numbers clamped. Anything else is dropped. */
function accept(values: Values, key: string, raw: unknown): void {
  if (key in NUMBER_SPECS) {
    const spec = NUMBER_SPECS[key as NumberKey];
    if (typeof raw === 'number' && Number.isFinite(raw)) values[key as NumberKey] = Math.min(spec.max, Math.max(spec.min, raw));
  } else if (key in FLAG_DEFAULTS) {
    if (typeof raw === 'boolean') values[key as FlagKey] = raw;
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  const pb = b.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** True when the value is a usable config document. A document that fails this is ignored as a whole. */
export function isConfigDoc(value: unknown): value is ConfigDoc {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Partial<ConfigDoc>;
  return (
    doc.schema === 1 &&
    typeof doc.version === 'string' &&
    (doc.values === undefined || (typeof doc.values === 'object' && doc.values !== null && !Array.isArray(doc.values))) &&
    (doc.rules === undefined || Array.isArray(doc.rules))
  );
}

/** The values a document sets for this platform and version: base values, then each matching rule in order. */
export function resolveConfig(doc: ConfigDoc, ctx: ConfigContext): Values {
  const values: Values = {};
  for (const [key, raw] of Object.entries(doc.values ?? {})) accept(values, key, raw);
  for (const rule of doc.rules ?? []) {
    if (!rule || typeof rule !== 'object') continue;
    if (rule.platform !== undefined && rule.platform !== ctx.platform) continue;
    if (typeof rule.minAppVersion === 'string' && compareVersions(ctx.appVersion, rule.minAppVersion) < 0) continue;
    if (typeof rule.maxAppVersion === 'string' && compareVersions(ctx.appVersion, rule.maxAppVersion) > 0) continue;
    for (const [key, raw] of Object.entries(rule.values ?? {})) accept(values, key, raw);
  }
  return values;
}

/** Where the app reads its config: the web origin itself, or the deployed origin from the Android app. */
export function configUrl(): string {
  return isNativeApp() ? androidConfigUrl() : '/config/v1.json';
}

/**
 * The remote configuration (docs/features/platform/remote-config.md). It starts from the last good document stored on this
 * device, or the bundled defaults, and never waits for the network. It revalidates at start, every `config.refreshMin`
 * while visible, and on return after that long.
 */
@Injectable({ providedIn: 'root' })
export class RemoteConfig implements OnDestroy {
  private readonly clock = inject(CLOCK);
  private readonly ctx: ConfigContext = { platform: isNativeApp() ? 'android' : 'web', appVersion: APP_VERSION };
  private readonly doc = signal<ConfigDoc | null>(null);
  private readonly resolved = computed(() => {
    const doc = this.doc();
    return doc ? resolveConfig(doc, this.ctx) : {};
  });
  /** The version of the document in use, or null for the bundled defaults. */
  readonly version: Signal<string | null> = computed(() => this.doc()?.version ?? null);

  private fetchedAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingHint: string | null = null;
  private lastRefreshStartedAt: number | null = null;
  private refreshInFlight: Promise<void> | null = null;
  private started = false;
  private readonly onVisible = (): void => {
    if (document.visibilityState === 'visible' && this.clock.now() - this.fetchedAt >= this.refreshMs()) void this.refresh();
  };

  constructor() {
    const stored = getDevicePref<Stored | null>(STORE_KEY, null);
    if (stored && isConfigDoc(stored.doc)) {
      this.doc.set(stored.doc);
      this.fetchedAt = stored.fetchedAt;
    }
  }

  num(key: NumberKey): number {
    const value = this.resolved()[key];
    return typeof value === 'number' ? value : NUMBER_SPECS[key].def;
  }

  flag(key: FlagKey): boolean {
    const value = this.resolved()[key];
    return typeof value === 'boolean' ? value : FLAG_DEFAULTS[key];
  }

  /** Revalidates now and keeps revalidating. Calling it again does nothing. */
  start(): void {
    if (this.started) return;
    this.started = true;
    document.addEventListener('visibilitychange', this.onVisible);
    this.arm();
    void this.refresh();
  }

  /** A Gateway may announce a newer config. Coalesce hints and never await a config fetch in a sync request. */
  observeVersionHint(version: string): void {
    const hint = version.trim();
    if (!hint || hint === this.version()) return;
    this.pendingHint = hint;
    this.refreshFromHint();
  }

  private refreshFromHint(): void {
    if (this.pendingHint === null || this.pendingHint === this.version()) {
      this.pendingHint = null;
      clearTimeout(this.hintTimer);
      this.hintTimer = undefined;
      return;
    }
    if (this.hintTimer !== undefined) return;
    const elapsed = this.lastRefreshStartedAt === null ? Infinity : performance.now() - this.lastRefreshStartedAt;
    if (elapsed < HINT_REFRESH_INTERVAL_MS) {
      this.hintTimer = setTimeout(() => {
        this.hintTimer = undefined;
        this.refreshFromHint();
      }, HINT_REFRESH_INTERVAL_MS - elapsed);
      return;
    }
    this.pendingHint = null;
    void this.refresh();
  }

  /** Reuse an outstanding fetch so startup, focus and Gateway hints cannot race or overwrite one another. */
  refresh(): Promise<void> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.lastRefreshStartedAt = performance.now();
    const pending = this.fetchConfig().finally(() => {
      if (this.refreshInFlight === pending) this.refreshInFlight = null;
    });
    this.refreshInFlight = pending;
    return pending;
  }

  /** Fetches the document. Offline, unreachable or invalid: the current document stays. */
  private async fetchConfig(): Promise<void> {
    const url = configUrl();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const native = isNativeApp();
      const res = await fetch(url, {
        cache: 'no-cache', signal: controller.signal,
        credentials: native ? 'omit' : 'same-origin',
        ...(native && { redirect: 'error' as const }),
      });
      if (res.status === 304) {
        const current = this.doc();
        if (current) this.apply(current);
        return;
      }
      if (!res.ok) return;
      const doc: unknown = await res.json();
      if (!isConfigDoc(doc)) {
        console.warn('Remote config ignored: not a valid document');
        return;
      }
      this.apply(doc);
    } catch {
      // Offline or unreachable: last-known-good stays in use.
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Uses a validated document and keeps it as last-known-good. */
  apply(doc: ConfigDoc): void {
    this.fetchedAt = this.clock.now();
    this.doc.set(doc);
    if (this.pendingHint === doc.version) {
      this.pendingHint = null;
      clearTimeout(this.hintTimer);
      this.hintTimer = undefined;
    }
    setDevicePref<Stored>(STORE_KEY, { version: doc.version, fetchedAt: this.fetchedAt, doc });
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    clearTimeout(this.hintTimer);
    this.hintTimer = undefined;
    this.pendingHint = null;
    this.started = false;
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  /** The next periodic check; re-armed each time, so a new `config.refreshMin` takes effect. */
  private arm(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (!this.started) return;
      if (document.visibilityState === 'visible') void this.refresh();
      this.arm();
    }, this.refreshMs());
  }

  private refreshMs(): number {
    return this.num('config.refreshMin') * 60_000;
  }
}
