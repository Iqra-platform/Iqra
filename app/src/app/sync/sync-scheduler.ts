import { Injectable, OnDestroy, effect, inject, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { AuthApi } from '../auth/auth.service';
import { CLOCK } from '../core/clock';
import { Repo } from '../core/repo';
import { DEFAULT_SYNC_CONFIG, SyncConfigService } from './sync-config';
import { SyncEngine } from './sync-engine';

/** Default: a last check older than this counts as stale: coming back to the tab or opening the Library checks again. */
export const STALE_MS = DEFAULT_SYNC_CONFIG.staleMs;
/** Default background poll while the tab is visible. */
export const POLL_MS = DEFAULT_SYNC_CONFIG.pollMs;
/** Default poll after IDLE_PASSES passes in a row that found nothing new. */
export const SLOW_POLL_MS = DEFAULT_SYNC_CONFIG.slowPollMs;
const IDLE_PASSES = 3;

/**
 * When to sync (docs/architecture/sync-quota.md). The engine copies local changes to Drive within their flush delay;
 * this decides the other moments. App start and a new token after a lapse run a full pass. Coming back to the tab or the
 * Library (if stale), the connection returning and the poll run a quick pass, which only lists Drive when another
 * device wrote. Hiding the app and leaving the reader flush pending changes at once. The engine shares one pass among
 * callers, and nothing here starts a pass offline, hidden (poll), without sign-in or during a rate-limit backoff.
 * SyncConfig.autoSync false stops the poll and stale checks; checkpoints and manual sync go on.
 */
@Injectable({ providedIn: 'root' })
export class SyncScheduler implements OnDestroy {
  private readonly engine = inject(SyncEngine);
  private readonly auth = inject(AuthApi);
  private readonly clock = inject(CLOCK);
  private readonly router = inject(Router);
  private readonly repo = inject(Repo);
  private readonly config = inject(SyncConfigService);

  private started = false;
  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private idle = 0;
  private routerSub: Subscription | null = null;
  private changesSub: Subscription | null = null;
  private seenToken = this.auth.tokenVersion();

  private readonly onVisible = (): void => {
    if (document.visibilityState === 'visible') {
      void this.config.refresh();
      this.resetBackoff();
      this.armPoll(this.config.config().pollMs);
      this.syncIfStale();
    } else {
      clearTimeout(this.pollTimer);
      this.pollTimer = undefined;
      this.flush();
    }
  };
  /** The page may be closing (tab closed, app swiped away): copy pending changes now. Best effort. */
  private readonly onPageHide = (): void => this.flush();
  private readonly onOnline = (): void => {
    this.resetBackoff();
    if (this.engine.inBackoff()) return;
    if (this.canSync()) void this.engine.syncQuick().catch(() => undefined);
    else if (this.canTry()) void this.engine.resume('quick').catch(() => undefined);
  };

  constructor() {
    // A new token (silent renewal after a 401, or the Reconnect click) retries a sync that was waiting for it.
    effect(() => {
      const version = this.auth.tokenVersion();
      untracked(() => this.onToken(version));
    });
  }

  /** Starts the engine and the triggers, and syncs once. Calling it again does nothing. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.config.refresh();
    this.engine.start();
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('online', this.onOnline);
    this.routerSub = this.router.events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      this.resetBackoff();
      if (e.urlAfterRedirects.split(/[?#]/)[0] === '/library') this.syncIfStale();
    });
    this.changesSub = this.repo.changes$.subscribe(() => this.resetBackoff());
    this.armPoll(this.config.config().pollMs);
    void this.engine.resume().catch(() => undefined);
  }

  /** The reader closed: once its position and session are saved (or failed), copy pending changes to Drive at once. */
  afterReader(done: Promise<unknown>): void {
    void done
      .catch(() => undefined)
      .then(() => (this.started && this.canSync() ? this.engine.flush() : undefined))
      .catch(() => undefined);
  }

  ngOnDestroy(): void {
    clearTimeout(this.pollTimer);
    this.pollTimer = undefined;
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('online', this.onOnline);
    this.routerSub?.unsubscribe();
    this.routerSub = null;
    this.changesSub?.unsubscribe();
    this.changesSub = null;
    this.started = false;
  }

  /** Online and signed in with a live session: a pass would be useful and allowed. */
  private canSync(): boolean {
    return navigator.onLine && this.auth.state() === 'signed-in';
  }

  /** Online and linked to an account (possibly lapsed): a pass may renew the token silently first. */
  private canTry(): boolean {
    return navigator.onLine && this.auth.state() !== 'signed-out';
  }

  private flush(): void {
    if (this.started && this.canSync()) void this.engine.flush().catch(() => undefined);
  }

  private syncIfStale(): void {
    if (!this.started || !this.canTry() || !this.config.config().autoSync || this.engine.inBackoff()) return;
    const last = this.engine.lastSyncedAt();
    if (last === null || this.clock.now() - last >= this.config.config().staleMs) void this.engine.resume('quick').catch(() => undefined);
  }

  private onToken(version: number): void {
    if (version === this.seenToken) return;
    this.seenToken = version;
    if (this.started && this.canSync() && this.engine.status() !== 'synced') void this.engine.syncNow().catch(() => undefined);
  }

  /**
   * The owner is active (tab shown, connection back, a page opened, something changed): the poll is quick again. Only a
   * slowed poll is re-armed, so a stream of changes cannot keep pushing a normal poll back.
   */
  private resetBackoff(): void {
    const wasSlow = this.idle >= IDLE_PASSES;
    this.idle = 0;
    if (wasSlow && this.pollTimer !== undefined) this.armPoll(this.config.config().pollMs);
  }

  private armPoll(delayMs: number): void {
    clearTimeout(this.pollTimer);
    this.pollTimer = undefined;
    if (!this.started || document.visibilityState !== 'visible') return;
    this.pollTimer = setTimeout(() => void this.poll(), delayMs);
  }

  /** One poll tick. The next one is armed only after this pass ends, so passes never overlap. */
  private async poll(): Promise<void> {
    this.pollTimer = undefined;
    if (document.visibilityState === 'visible' && this.canSync() && this.config.config().autoSync && !this.engine.inBackoff()) {
      try {
        await this.engine.resume('quick');
      } catch {
        // The engine reports its own failures through its status.
      }
      this.idle = this.engine.lastPassChanged ? 0 : this.idle + 1;
    }
    const { pollMs, slowPollMs } = this.config.config();
    this.armPoll(this.idle >= IDLE_PASSES ? slowPollMs : pollMs);
  }
}
