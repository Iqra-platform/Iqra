import { UpdateNotice } from './update-notice';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUpdateService } from './app-update';
import { PAGE_RELOAD, RELOAD_GUARD_MS, installChunkReload, isChunkLoadError, reloadOnce } from './chunk-reload';
import { CLOCK } from './clock';

describe('isChunkLoadError', () => {
  it('recognises the ways a failed lazy chunk is reported', () => {
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 12 failed.'))).toBe(true);
    expect(isChunkLoadError('Loading CSS chunk 3 failed')).toBe(true);
    expect(isChunkLoadError({ rejection: new TypeError('Failed to fetch dynamically imported module') })).toBe(true);
  });

  it('ignores everything else', () => {
    expect(isChunkLoadError(new Error('Network down'))).toBe(false);
    expect(isChunkLoadError(new TypeError('Failed to fetch'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});

describe('reloadOnce', () => {
  beforeEach(() => sessionStorage.clear());

  it('reloads the first time and not again within a minute, so a broken build cannot loop', () => {
    const reload = vi.fn();
    expect(reloadOnce(1_000_000, reload)).toBe(true);
    expect(reloadOnce(1_000_000 + RELOAD_GUARD_MS - 1, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadOnce(1_000_000 + RELOAD_GUARD_MS, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('keeps the open page offline and leaves the reload available after reconnecting', () => {
    const reload = vi.fn();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      expect(reloadOnce(1_000_000, reload)).toBe(false);
      expect(reload).not.toHaveBeenCalled();
      online.mockReturnValue(true);
      expect(reloadOnce(1_000_001, reload)).toBe(true);
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      online.mockRestore();
    }
  });

  it('does not reload when the guard cannot be stored', () => {
    const reload = vi.fn();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(reloadOnce(5, reload)).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('installChunkReload', () => {
  beforeEach(() => sessionStorage.clear());

  it('reloads once when a lazy chunk fails to load (unhandled rejection or error event)', () => {
    const reload = vi.fn();
    const stop = installChunkReload(() => 1_000_000, reload);
    try {
      const rejection = new Event('unhandledrejection') as Event & { reason: unknown };
      rejection.reason = new TypeError('Failed to fetch dynamically imported module: /chunk-1.js');
      window.dispatchEvent(rejection);
      expect(reload).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new ErrorEvent('error', { message: 'Loading chunk 4 failed.' }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      stop();
    }
  });

  it('does not reload for an ordinary error, and stops listening when stopped', () => {
    const reload = vi.fn();
    const stop = installChunkReload(() => 1_000_000, reload);
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom', error: new Error('boom') }));
    expect(reload).not.toHaveBeenCalled();
    stop();
    window.dispatchEvent(new ErrorEvent('error', { message: 'Loading chunk 4 failed.' }));
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('AppUpdateService', () => {
  let reload: ReturnType<typeof vi.fn>;
  let now: number;
  let versions: Subject<{ type: string }>;
  let unrecoverable: Subject<unknown>;
  let sw: { isEnabled: boolean; versionUpdates: Subject<{ type: string }>; unrecoverable: Subject<unknown>; checkForUpdate: ReturnType<typeof vi.fn>; activateUpdate: ReturnType<typeof vi.fn> };
  let service: AppUpdateService;
  let router: Router;

  function setup(enabled = true): void {
    sessionStorage.clear();
    reload = vi.fn();
    now = 10_000_000;
    versions = new Subject();
    unrecoverable = new Subject();
    sw = {
      isEnabled: enabled,
      versionUpdates: versions,
      unrecoverable,
      checkForUpdate: vi.fn().mockResolvedValue(false),
      activateUpdate: vi.fn().mockResolvedValue(true),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: SwUpdate, useValue: sw },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: CLOCK, useValue: { now: () => now } },
      ],
    });
    router = TestBed.inject(Router);
    service = TestBed.inject(AppUpdateService);
    service.start();
  }

  afterEach(() => {
    service?.ngOnDestroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function show(visible: boolean): void {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('checks for a new version on start and each time the app comes back to the front', () => {
    setup();
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(1);
    now += 40_000;
    show(true);
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(2);
    // Not again right away, and not while hidden.
    show(true);
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(2);
    now += 40_000;
    show(false);
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it('offers a ready version and reloads only when the user chooses Update now', async () => {
    setup();
    await router.navigateByUrl('/library');
    versions.next({ type: 'VERSION_READY' });
    const notice = TestBed.inject(UpdateNotice);
    const update = notice.update();
    expect(notice.show()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    expect(sw.activateUpdate).not.toHaveBeenCalled();
    notice.later();
    versions.next({ type: 'VERSION_READY' });
    expect(notice.show()).toBe(false);
    if (update?.kind === 'web') update.install();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the reader open even if an update is ready', async () => {
    setup();
    await router.navigateByUrl('/read/b1');
    versions.next({ type: 'VERSION_READY' });
    const update = TestBed.inject(UpdateNotice).update();
    if (update?.kind === 'web') update.install();
    expect(reload).not.toHaveBeenCalled();
    show(true);
    await router.navigateByUrl('/library');
    expect(reload).not.toHaveBeenCalled();
    if (update?.kind === 'web') update.install();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('checks the published Android version across starts without hitting the network again', async () => {
    localStorage.removeItem('iqra.device.android-update-checked');
    localStorage.removeItem('iqra.device.android-available-version');
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    vi.stubGlobal('IQRA_ANDROID_ORIGIN', 'https://downloads.example.test');
    const fetchRelease = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: '99.0.0' }) });
    vi.stubGlobal('fetch', fetchRelease);
    try {
      setup(false);
      const notice = TestBed.inject(UpdateNotice);
      await vi.waitFor(() => expect(notice.update()).toEqual({ kind: 'android', version: '99.0.0' }));
      service.ngOnDestroy();
      service.start();
      show(true);
      expect(fetchRelease).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem('iqra.device.android-update-checked');
      localStorage.removeItem('iqra.device.android-available-version');
    }
  });

  it('ignores other version events', async () => {
    setup();
    versions.next({ type: 'VERSION_DETECTED' });
    versions.next({ type: 'VERSION_INSTALLATION_FAILED' });
    await Promise.resolve();
    expect(sw.activateUpdate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once when the service worker is in an unrecoverable state', () => {
    setup();
    unrecoverable.next({ reason: 'hash mismatch' });
    unrecoverable.next({ reason: 'hash mismatch' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('with the service worker off (dev, e2e) nothing is checked or activated', () => {
    setup(false);
    expect(sw.checkForUpdate).not.toHaveBeenCalled();
    versions.next({ type: 'VERSION_READY' });
    expect(sw.activateUpdate).not.toHaveBeenCalled();
  });
});
