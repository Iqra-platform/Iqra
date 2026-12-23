import { RemoteConfig } from './core/remote-config';
import { COMMUNICATION_SESSION } from './communication/communication';
import { devCommunicationSession } from './debug/dev-reader-session';
import { ApplicationConfig, Injector, effect, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withNavigationErrorHandler } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { environment, FAKE_DRIVE } from '../environments/environment';
import { AuthApi } from './auth/auth.service';
import { AUTH_IMPL } from './auth/auth-impl';
import { isNativeApp } from './core/platform';
import { OpenFromDevice } from './books/import/open-from-device';
import { FakeAuthService } from './auth/fake-auth.service';
import { routes } from './app.routes';
import { DRIVE_ADAPTER, isCasDrive } from './sync/drive-adapter';
import { SyncEngine } from './sync/sync-engine';
import { SyncScheduler } from './sync/sync-scheduler';
import { LiveSyncService } from './sync/live-sync.service';
import { LiveSyncState } from './sync/live-sync-state';
import { FakeDrive } from './sync/fake-drive';
import { GatewayDrive } from './sync/gateway-drive';
import { GoogleDrive } from './sync/google-drive';
import { CALENDAR_API } from './reminders/calendar-api';
import { GatewayCalendar } from './reminders/gateway-calendar';
import { exposeE2eHandles } from './e2e-hooks';
import { fillRemindersOnOpen } from './reminders/open-fill';
import { CLOCK } from './core/clock';
import { PAGE_RELOAD, installChunkReload, isChunkLoadError, reloadOnce } from './core/chunk-reload';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: COMMUNICATION_SESSION, useFactory: devCommunicationSession },
    provideRouter(
      routes,
      // A lazy route whose chunk is gone (a deploy happened while the app was open) reloads the app once.
      withNavigationErrorHandler((e) => {
        if (isChunkLoadError(e.error)) reloadOnce(inject(CLOCK).now(), inject(PAGE_RELOAD));
      }),
    ),
    provideAppInitializer(() => {
      // Stale chunks, service worker updates and unrecoverable states are handled signed in or out. The chunk-error
      // reload is eager (a deploy can remove every lazy chunk); the service worker part loads on its own.
      const clock = inject(CLOCK);
      installChunkReload(() => clock.now(), inject(PAGE_RELOAD));
      const injector = inject(Injector);
      void import('./core/app-update').then((m) => injector.get(m.AppUpdateService).start()).catch(() => undefined);
      // Remote configuration: last-known-good at once, revalidated in the background (never blocks start).
      inject(RemoteConfig).start();
      const auth = inject(AuthApi);
      const sync = inject(SyncEngine);
      const scheduler = inject(SyncScheduler);
      const gatewaySession = inject(COMMUNICATION_SESSION, { optional: true });
      if (gatewaySession && !FAKE_DRIVE) {
        inject(LiveSyncService).start();
        let lastGatewayAccount: string | null = null;
        const drive = inject(DRIVE_ADAPTER);
        effect(
          () => {
            const accountId = gatewaySession.accountId();
            if (accountId !== lastGatewayAccount && isCasDrive(drive)) drive.clearSyncCache();
            if (accountId && accountId !== lastGatewayAccount) {
              lastGatewayAccount = accountId;
              scheduler.start();
              void sync.syncNow({ flush: false });
            } else if (!accountId) {
              lastGatewayAccount = null;
            }
          },
          { injector },
        );
      }
      if (isNativeApp() || 'launchQueue' in window) inject(OpenFromDevice);
      if (FAKE_DRIVE) {
        // e2e only: start signed in, and expose the engine and fake Drive to the tests.
        // ?signed-out leaves it signed out so /welcome can be opened.
        if (!location.search.includes('signed-out')) void auth.signIn();
        exposeE2eHandles({ __iqraSync: sync, __iqraDrive: inject(DRIVE_ADAPTER) as FakeDrive, __iqraAuth: auth,
          __iqraLiveSync: inject(LiveSyncState) });
      }
      auth.preload();
      if (environment.production && !FAKE_DRIVE) {
        void import('./analytics/analytics.service').then((m) => injector.get(m.AnalyticsService)).catch(() => undefined);
      }
      if (auth.state() === 'signed-out') return;
      // Starts the engine and syncs once; the scheduler decides every later moment (visibility, Library, reader, poll).
      scheduler.start();
      void fillRemindersOnOpen();
    }),
    provideServiceWorker('ngsw-worker.js', {
      // The e2e build runs in dev mode for Angular but has no real Drive; keep the worker out of its way.
      enabled: !isDevMode() && !FAKE_DRIVE,
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // AUTH_IMPL is Google Identity Services, or the system account sign-in in the Android build (see auth-impl.ts).
    { provide: AuthApi, useClass: FAKE_DRIVE ? FakeAuthService : AUTH_IMPL },
    {
      provide: DRIVE_ADAPTER,
      useFactory: () => {
        if (FAKE_DRIVE) return new FakeDrive();
        const config = inject(RemoteConfig);
        const session = inject(COMMUNICATION_SESSION, { optional: true });
        if (session) {
          const live = inject(LiveSyncState);
          return new GatewayDrive(
            session, () => config.flag('transfer.downloads.enabled'), undefined, undefined,
            (version) => config.observeVersionHint(version),
            (accountId, peers) => live.observe(accountId, peers),
          );
        }
        return new GoogleDrive(inject(AuthApi), undefined, undefined, () => config.flag('transfer.downloads.enabled'));
      },
    },
    {
      provide: CALENDAR_API,
      useFactory: () => {
        if (FAKE_DRIVE) return null;
        const session = inject(COMMUNICATION_SESSION, { optional: true });
        return session ? new GatewayCalendar(session) : null;
      },
    },
  ],
};
