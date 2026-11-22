import { Injectable, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import type { Subscription } from 'rxjs';
import { PAGE_RELOAD, reloadOnce } from './chunk-reload';
import { CLOCK } from './clock';
import { getDevicePref, setDevicePref } from './device-prefs';
import { isNewerRelease } from './app-version';
import { isNativeApp } from './platform';
import { UpdateNotice } from './update-notice';

/** An update check on becoming visible is skipped when one ran this recently. */
const CHECK_EVERY_MS = 30_000;

const READER_URL = /^\/read(?:[/?#]|$)/;

const ANDROID_CHECK_MS = 6 * 60 * 60 * 1000;
// This moving tag points to the last published signed APK. Raw content is CDN-cached and supports CORS.
const ANDROID_VERSION_URL = 'https://raw.githubusercontent.com/IbrahimDiab1/Iqra/android-latest/app/package.json';

/** Finds updates quietly. Service-worker recovery still reloads an unrecoverable app once. */
@Injectable({ providedIn: 'root' })
export class AppUpdateService implements OnDestroy {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly router = inject(Router);
  private readonly clock = inject(CLOCK);
  private readonly reload = inject(PAGE_RELOAD);

  private readonly notice = inject(UpdateNotice);
  private readonly native = isNativeApp();
  private started = false;
  private androidLastCheck = getDevicePref<number>('android-update-checked', 0);
  private lastCheck = 0;
  private subs: Subscription[] = [];
  private readonly onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    this.check();
  };

  start(): void {
    if (this.started) return;
    this.started = true;
    if (this.native) {
      const cached = getDevicePref<unknown>('android-available-version', null);
      if (isNewerRelease(cached)) this.notice.offer({ kind: 'android', version: cached });
    }
    document.addEventListener('visibilitychange', this.onVisible);
    const sw = this.sw;
    if (sw?.isEnabled) {
      this.subs.push(
        sw.versionUpdates.subscribe((event) => {
          if (event.type !== 'VERSION_READY') return;
          this.notice.offer({ kind: 'web', install: () => {
            // Switch the shell and lazy routes together, only outside the reader.
            if (!READER_URL.test(this.router.url)) this.reload();
          } });
        }),
        sw.unrecoverable.subscribe(() => reloadOnce(this.clock.now(), this.reload)),
      );
    }
    this.check();
  }

  ngOnDestroy(): void {
    document.removeEventListener('visibilitychange', this.onVisible);
    for (const s of this.subs.splice(0)) s.unsubscribe();
    this.started = false;
  }

  private check(): void {
    if (!navigator.onLine) return;
    if (this.native) {
      void this.checkAndroid();
      return;
    }
    const sw = this.sw;
    if (!sw?.isEnabled) return;
    const now = this.clock.now();
    if (now - this.lastCheck < CHECK_EVERY_MS) return;
    this.lastCheck = now;
    sw.checkForUpdate().catch(() => false);
  }

  private async checkAndroid(): Promise<void> {
    const now = this.clock.now();
    if (this.androidLastCheck > 0 && now - this.androidLastCheck < ANDROID_CHECK_MS) return;
    this.androidLastCheck = now;
    setDevicePref('android-update-checked', now);
    try {
      const res = await fetch(ANDROID_VERSION_URL, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return;
      const release = await res.json() as { version?: unknown };
      if (this.started && isNewerRelease(release.version)) {
        this.notice.offer({ kind: 'android', version: release.version });
        // Remember an available update across restarts until the reader installs it.
        setDevicePref('android-available-version', release.version);
      }
    } catch {
      // Release checks are optional and never block reading.
    }
  }
}
