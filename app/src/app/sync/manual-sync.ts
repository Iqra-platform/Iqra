import { Injectable, inject, signal } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { CLOCK } from '../core/clock';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { RemoteConfig } from '../core/remote-config';
import { Allowance, EventWindow, manualAllowance } from './sync-policy';
import { SyncEngine } from './sync-engine';

/**
 * The "Sync now" button's limits: a cooldown plus hourly and daily counts (sync.manual.*). A refused press loses nothing:
 * changes are already saved on this device and the automatic passes still run.
 */
@Injectable({ providedIn: 'root' })
export class ManualSync {
  private readonly clock = inject(CLOCK);
  private readonly config = inject(RemoteConfig);
  private readonly engine = inject(SyncEngine);
  private readonly auth = inject(AuthApi);
  private readonly gatewaySession = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly window = new EventWindow(
    () => getDevicePref<number[]>('syncManualPresses', []),
    (times) => setDevicePref('syncManualPresses', times),
  );
  /** Bumped after each press, so views re-read the allowance. */
  readonly pressed = signal(0);

  allowance(): Allowance {
    return manualAllowance(this.window, this.clock.now(), (key) => this.config.num(key));
  }

  /** Runs a flush pass if allowed. Returns the allowance that applied. */
  async run(): Promise<Allowance> {
    const allowance = this.allowance();
    if (!allowance.allowed) return allowance;
    this.window.record(this.clock.now());
    this.pressed.update((n) => n + 1);
    if (this.gatewaySession && !this.gatewaySession.accountId() && this.auth.state() !== 'signed-out') {
      await this.gatewaySession.connect?.().catch(() => undefined);
    }
    await this.engine.syncNow({ flush: true });
    return allowance;
  }
}
