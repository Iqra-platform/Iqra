import { Injectable, signal } from '@angular/core';
import { syncConfigUrl } from '../../environments/deployment';

/**
 * How often the app talks to Google Drive. Every local change is saved on the device at once; these values only decide
 * when the saved changes are copied to Drive and when other devices' changes are checked. The defaults ship with the
 * app, and the deployment can override them without a release (see docs/architecture/sync-quota.md).
 */
export interface SyncConfig {
  /** False stops timed flushes, polls and stale checks. Checkpoints (reader closed, app hidden) and manual sync go on. */
  autoSync: boolean;
  /** False pauses PDF and cover uploads. Reading and sync go on. */
  uploads: boolean;
  /** Longest wait before notes, highlights, library and settings changes are copied to Drive. */
  contentFlushMs: number;
  /** Longest wait before reading position, read pages and reading sessions are copied to Drive. */
  progressFlushMs: number;
  /** Check for other devices' changes this often while the app is visible. */
  pollMs: number;
  /** The poll after several checks in a row found nothing new. */
  slowPollMs: number;
  /** Coming back to the app or the Library checks again when the last check is older than this. */
  staleMs: number;
  /** A full Drive listing runs at least this often, even when the change marker says nothing changed. */
  fullCheckMs: number;
  /** Shortest time between two manual syncs. */
  manualCooldownMs: number;
  /** First pause after Drive reports a rate limit. It doubles on each repeat, up to 32 times. */
  rateLimitBackoffMs: number;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  autoSync: true,
  uploads: true,
  contentFlushMs: 15 * SECOND,
  progressFlushMs: 3 * MINUTE,
  pollMs: 5 * MINUTE,
  slowPollMs: 15 * MINUTE,
  staleMs: 1 * MINUTE,
  fullCheckMs: 30 * MINUTE,
  manualCooldownMs: 30 * SECOND,
  rateLimitBackoffMs: 2 * MINUTE,
};

/**
 * Bounds for remote values. A mistaken or hostile file can slow sync down, but never make it faster than these minimums
 * or slower than these maximums, so it can neither flood Drive nor leave changes unsaved for hours.
 */
const BOUNDS: Record<Exclude<keyof SyncConfig, 'autoSync' | 'uploads'>, [number, number]> = {
  contentFlushMs: [5 * SECOND, 10 * MINUTE],
  progressFlushMs: [30 * SECOND, 30 * MINUTE],
  pollMs: [1 * MINUTE, 60 * MINUTE],
  slowPollMs: [1 * MINUTE, 120 * MINUTE],
  staleMs: [15 * SECOND, 30 * MINUTE],
  fullCheckMs: [5 * MINUTE, 24 * 60 * MINUTE],
  manualCooldownMs: [5 * SECOND, 10 * MINUTE],
  rateLimitBackoffMs: [30 * SECOND, 30 * MINUTE],
};

/** Keeps known keys only, clamps numbers to their bounds and falls back to the defaults for anything else. */
export function sanitizeSyncConfig(raw: unknown): SyncConfig {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const config: SyncConfig = { ...DEFAULT_SYNC_CONFIG };
  if (typeof source['autoSync'] === 'boolean') config.autoSync = source['autoSync'];
  if (typeof source['uploads'] === 'boolean') config.uploads = source['uploads'];
  for (const [key, [min, max]] of Object.entries(BOUNDS) as [keyof typeof BOUNDS, [number, number]][]) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) config[key] = Math.min(max, Math.max(min, Math.round(value)));
  }
  if (config.slowPollMs < config.pollMs) config.slowPollMs = config.pollMs;
  return config;
}

const STORAGE_KEY = 'iqra.syncConfig';
/** The remote file is fetched again after this long. */
const REFRESH_MS = 60 * MINUTE;
const FETCH_TIMEOUT_MS = 10 * SECOND;

/**
 * The sync configuration in force: the last remote file this device saw (kept for offline starts), or the defaults.
 * A missing, slow or malformed file never blocks or breaks sync.
 */
@Injectable({ providedIn: 'root' })
export class SyncConfigService {
  private readonly value = signal<SyncConfig>(this.cached());
  private fetchedAt: number | null = null;
  private loading: Promise<void> | null = null;

  readonly config = this.value.asReadonly();

  /** Fetches the remote file when the last fetch is older than an hour. Never rejects. */
  refresh(fetchFn: typeof fetch = (input, init) => fetch(input, init), now = Date.now()): Promise<void> {
    const url = syncConfigUrl();
    if (!url || (this.fetchedAt !== null && now - this.fetchedAt < REFRESH_MS)) return Promise.resolve();
    this.loading ??= this.load(url, fetchFn, now).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  /** Test seam and emergency override: replaces the configuration in force. */
  set(raw: unknown): void {
    this.value.set(sanitizeSyncConfig(raw));
  }

  private async load(url: string, fetchFn: typeof fetch, now: number): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetchFn(url, { cache: 'no-cache', signal: controller.signal });
      if (!res.ok) return;
      const config = sanitizeSyncConfig(await res.json());
      this.fetchedAt = now;
      this.value.set(config);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      } catch {
        // Storage full or blocked: the configuration still applies for this run.
      }
    } catch {
      // Offline, blocked or not JSON: keep the configuration in force.
    } finally {
      clearTimeout(timer);
    }
  }

  private cached(): SyncConfig {
    try {
      const text = localStorage.getItem(STORAGE_KEY);
      return text ? sanitizeSyncConfig(JSON.parse(text)) : { ...DEFAULT_SYNC_CONFIG };
    } catch {
      return { ...DEFAULT_SYNC_CONFIG };
    }
  }
}
