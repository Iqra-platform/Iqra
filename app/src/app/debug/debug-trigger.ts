import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { DEBUG_TOOLS } from './debug-flag';
import { diag, errorText, installDiagCapture } from './diag-log';

/** A change in acceleration (m/s²) between two readings that counts as one jolt of a shake. */
export const SHAKE_JOLT = 14;
/** Jolts needed inside SHAKE_WINDOW_MS. */
export const SHAKE_JOLTS = 3;
export const SHAKE_WINDOW_MS = 1_000;
/** Taps on the version line in Settings › About that open the screen. */
export const VERSION_TAPS = 7;

/**
 * Opens the Dev debug screen: shake the phone, open any page with `?debug=1`, or tap the version in Settings seven
 * times. In production builds nothing is installed and `open` stays false.
 */
@Injectable({ providedIn: 'root' })
export class DebugTrigger {
  private readonly openSignal = signal(false);
  readonly open = this.openSignal.asReadonly();
  readonly enabled = DEBUG_TOOLS;
  private jolts: number[] = [];
  private last: { x: number; y: number; z: number } | null = null;
  private taps: number[] = [];

  constructor() {
    if (!DEBUG_TOOLS) return;
    const win = inject(DOCUMENT).defaultView;
    if (!win) return;
    installDiagCapture(win);
    inject(Router, { optional: true })?.events.subscribe((event) => {
      if (event instanceof NavigationEnd) diag('nav', event.urlAfterRedirects.split('?')[0]);
      else if (event instanceof NavigationError) diag('nav', 'failed', { url: event.url.split('?')[0], error: errorText(event.error) });
    });
    if (new URLSearchParams(win.location.search).has('debug')) this.show('url');
    win.addEventListener('devicemotion', (event) => this.onMotion(event));
  }

  show(source = 'manual'): void {
    if (!DEBUG_TOOLS || this.openSignal()) return;
    diag('debug', 'screen opened', { source });
    this.openSignal.set(true);
  }

  close(): void {
    this.openSignal.set(false);
  }

  /** Called from the version line; the seventh tap within 3 s opens the screen. */
  versionTapped(now = Date.now()): void {
    if (!DEBUG_TOOLS) return;
    this.taps = [...this.taps.filter((t) => now - t < 3_000), now];
    if (this.taps.length >= VERSION_TAPS) {
      this.taps = [];
      this.show('version taps');
    }
  }

  /** Exposed for tests. */
  onMotion(event: Pick<DeviceMotionEvent, 'accelerationIncludingGravity'>, now = Date.now()): void {
    const a = event.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    const current = { x: a.x, y: a.y, z: a.z };
    const prev = this.last;
    this.last = current;
    if (!prev) return;
    const delta = Math.abs(current.x - prev.x) + Math.abs(current.y - prev.y) + Math.abs(current.z - prev.z);
    if (delta < SHAKE_JOLT) return;
    this.jolts = [...this.jolts.filter((t) => now - t < SHAKE_WINDOW_MS), now];
    if (this.jolts.length >= SHAKE_JOLTS) {
      this.jolts = [];
      this.show('shake');
    }
  }
}
