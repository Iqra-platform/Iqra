import { Component, DestroyRef, inject, signal } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { APP_VERSION } from '../core/app-version';
import { DB } from '../core/db';
import { DEVICE_ID } from '../core/ids';
import { isNativeApp } from '../core/platform';
import { SyncEngine } from '../sync/sync-engine';
import { buildSnapshot } from './debug-snapshot';
import { DebugTrigger } from './debug-trigger';
import { clearDiag, diag, diagEntries, formatDiag, onDiag } from './diag-log';

/**
 * The Dev-only debug screen: a state snapshot plus the diagnostics log, copied as plain text for a bug report.
 * English only and always left-to-right, because it is a developer tool and the log is code-like.
 */
@Component({
  selector: 'iqra-debug-panel',
  template: `
    <section class="panel" dir="ltr" role="dialog" aria-modal="true" aria-label="Debug" data-testid="debug-panel">
      <header>
        <strong>Debug · {{ version }}</strong>
        <button type="button" data-testid="debug-close" (click)="trigger.close()">Close</button>
      </header>
      <div class="actions">
        <button type="button" class="primary" data-testid="debug-copy" (click)="copy()">{{ copied() ? 'Copied' : 'Copy report' }}</button>
        <button type="button" data-testid="debug-sync" (click)="syncNow()">Sync now</button>
        <button type="button" data-testid="debug-refresh" (click)="refresh()">Refresh</button>
        <button type="button" data-testid="debug-clear" (click)="clear()">Clear log</button>
      </div>
      <pre class="snapshot" data-testid="debug-snapshot">{{ snapshot() }}</pre>
      <pre class="log" data-testid="debug-log">{{ log() }}</pre>
      @if (fallback()) {
        <p class="hint">Copy was blocked. Select the text below and copy it.</p>
        <textarea readonly [value]="fallback()"></textarea>
      }
    </section>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 1000; display: block; background: color-mix(in srgb, var(--bg, #000) 60%, transparent); }
    .panel { position: absolute; inset: max(8px, env(safe-area-inset-top)) 8px max(8px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 14px; background: var(--surface, #fff); color: var(--fg, #111); border: 1px solid var(--line, #ccc); font: 13px var(--ui, system-ui); }
    header { display: flex; justify-content: space-between; align-items: center; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; }
    button { min-height: 40px; padding: 0 12px; border: 1px solid var(--line, #ccc); border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
    button.primary { background: var(--accent, #2a6); border-color: transparent; color: var(--accent-fg, #fff); font-weight: 600; }
    pre { margin: 0; padding: 8px; border-radius: 8px; background: color-mix(in srgb, var(--fg, #000) 6%, transparent); font: 11px/1.45 ui-monospace, monospace; white-space: pre-wrap; word-break: break-all; overflow: auto; }
    .snapshot { flex: none; max-height: 38%; }
    .log { flex: 1; min-height: 0; }
    textarea { width: 100%; min-height: 120px; font: 11px ui-monospace, monospace; }
    .hint { margin: 0; }
  `,
})
export class DebugPanelComponent {
  protected readonly trigger = inject(DebugTrigger);
  private readonly db = inject(DB);
  private readonly auth = inject(AuthApi);
  private readonly gatewaySession = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly sync = inject(SyncEngine);
  private readonly deviceId = inject(DEVICE_ID);
  protected readonly version = APP_VERSION;
  protected readonly snapshot = signal('Collecting…');
  protected readonly log = signal(formatDiag(diagEntries()));
  protected readonly copied = signal(false);
  protected readonly fallback = signal('');

  constructor() {
    const stop = onDiag(() => this.log.set(formatDiag(diagEntries())));
    inject(DestroyRef).onDestroy(stop);
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    this.snapshot.set(
      await buildSnapshot({
        db: this.db,
        version: APP_VERSION,
        deviceId: this.deviceId,
        native: isNativeApp(),
        authState: this.auth.state(),
        authLapsed: this.auth.lapsed(),
        gateway: !this.gatewaySession
          ? 'none'
          : this.gatewaySession.accountId()
            ? 'connected'
            : this.gatewaySession.connecting?.()
              ? 'connecting'
              : this.gatewaySession.revokedSession?.()
                ? 'revoked'
                : 'disconnected',
        syncStatus: this.sync.status(),
        syncError: this.sync.lastError(),
        lastSyncedAt: this.sync.lastSyncedAt(),
      }),
    );
  }

  protected async syncNow(): Promise<void> {
    diag('debug', 'sync requested from debug screen');
    if (this.gatewaySession && !this.gatewaySession.accountId()) {
      diag('debug', 'connecting gateway session');
      await this.gatewaySession.connect?.().catch((e) => {
        diag('debug', 'gateway connect failed', { error: e instanceof Error ? e.message : String(e) });
      });
    }
    await this.sync.syncNow();
    await this.refresh();
  }

  protected clear(): void {
    clearDiag();
  }

  protected async copy(): Promise<void> {
    await this.refresh();
    const text = `${this.snapshot()}\n\n--- log (${diagEntries().length}) ---\n${formatDiag(diagEntries())}`;
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2_000);
    } catch {
      this.fallback.set(text);
    }
  }
}
