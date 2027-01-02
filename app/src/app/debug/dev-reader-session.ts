import { isConsentRequired, isRevokedSession } from '../communication/gateway-capabilities';
import { AndroidDevGateway } from './android-dev-gateway';
import { computed, effect, inject, signal, untracked } from '@angular/core';
import { canOpenGatewayCheck, DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { AuthApi, loadGis, SCOPES } from '../auth/auth.service';
import type { CommunicationSession } from '../communication/communication';
import { gatewayReaderSession } from '../communication/gateway-session';
import { DEVICE_ID } from '../core/ids';
import { DEBUG_TOOLS } from './debug-flag';
import { DevGatewayAccessError, DevGatewayConsentError, type DevGatewaySession } from './dev-gateway-session';
import { DEV_GATEWAY_SESSION } from './dev-gateway-session.token';
import { diag } from './diag-log';

export function matchingDevIdentity(
  reader: ReturnType<DevGatewaySession['verified']>, email: string | undefined, signedOut: boolean,
): typeof reader {
  return !signedOut && reader?.accountId && email &&
    reader.email.trim().toLowerCase() === email.trim().toLowerCase() ? reader : null;
}

/** Limited to the protected web Dev check. The application’s normal Google sign-in stays independent. */
export function devCommunicationSession(): CommunicationSession | null {
  const android = inject(AndroidDevGateway);
  if (android.available) return android;
  if (!canOpenGatewayCheck(DEBUG_TOOLS, globalThis.location?.origin ?? '')) return null;
  const dev = inject(DEV_GATEWAY_SESSION);
  const auth = inject(AuthApi);
  const installId = inject(DEVICE_ID);
  const identity = computed(() => matchingDevIdentity(dev.verified(), auth.profile()?.email, auth.state() === 'signed-out'));

  const connecting = signal(false);
  const availableToReader = () => auth.state() !== 'signed-out' && !!auth.profile()?.email;
  let generation = 0;
  let attemptedEmail: string | null = null;
  effect(() => {
    const email = auth.state() !== 'signed-out' ? auth.profile()?.email?.trim().toLowerCase() ?? null : null;
    if (!email) {
      if (attemptedEmail !== null) { generation++; dev.disconnect(); connecting.set(false); }
      attemptedEmail = null;
      return;
    }
    if (attemptedEmail === email) return;
    const switched = attemptedEmail !== null;
    attemptedEmail = email;
    generation++;
    if (identity()) return;
    if (switched || dev.verified()) dev.disconnect();

    const attempt = generation;
    untracked(() => {
      connecting.set(true);
      void loadGis().catch(() => {});
      void dev.refresh().catch(() => {}).finally(() => {
        if (attempt === generation) connecting.set(false);
      });
    });
  });

  const session = gatewayReaderSession({
    apiOrigin: DEV_GATEWAY_CHECK.apiOrigin, installId: () => installId,
    accountId: () => identity()?.accountId ?? null,
    gatewayAccessToken: () => identity()?.accessToken ?? null,
    includeAccessCredentials: true,
  });
  return {
    ...session,
    capabilities: () => identity()?.capabilities ?? null,
    revokedSession: () => availableToReader() ? dev.revokedSession() : null,
    devPilotEnabled: () => identity() !== null,
    availableToReader,
    connecting,
    accessHelpUrl: DEV_GATEWAY_CHECK.apiOrigin + '/v1/health',
    connect() {
      if (!availableToReader() || identity() || connecting() || !navigator.onLine) return Promise.resolve();
      const email = auth.profile()!.email.trim().toLowerCase();
      const attempt = generation;
      const oauth = window.google?.accounts.oauth2;
      if (!oauth?.initCodeClient) {
        void loadGis().catch(() => {});
        return Promise.resolve();
      }
      connecting.set(true);
      return new Promise<void>((resolve, reject) => {
        const finish = (error?: Error) => {
          if (attempt === generation) connecting.set(false);
          if (error) reject(error); else resolve();
        };
        try {
          oauth.initCodeClient!({
            client_id: DEV_GATEWAY_CHECK.clientId, scope: SCOPES, ux_mode: 'popup', login_hint: email,
            callback: ({ code }) => {
              if (!code || attempt !== generation) return finish();
              void dev.signIn(code).then(() => {
                if (attempt === generation && !identity()) {
                  dev.forget();
                  finish(new Error('Use the same Google account as in Iqra.'));
                } else finish();
              }, (error) => {
                const access = error instanceof DevGatewayAccessError;
                const consent = error instanceof DevGatewayConsentError;
                diag('gateway', 'Web gateway sign-in failed', { access, consent });
                finish(access || consent ? error : new Error('Could not sign in.'));
              });
            },
            error_callback: () => finish(new Error('Could not open Google sign-in.')),
          }).requestCode();
        } catch {
          finish(new Error('Could not open Google sign-in.'));
        }
      });
    },
    async request(path, init) {
      const original = identity();
      const response = await session.request(path, init);
      if ((response.status === 403 || response.status === 401) && original && identity()?.accountId === original.accountId &&
        await isConsentRequired(response)) {
        if (identity()?.accessToken === original.accessToken) dev.disconnect();
        return response;
      }
      if (response.status !== 401 || !original || identity()?.accountId !== original.accountId) return response;
      if (identity()?.accessToken === original.accessToken && await isRevokedSession(response)) {
        if (identity()?.accessToken === original.accessToken) dev.revoke();
        return response;
      }
      try {
        if (identity()?.accessToken === original.accessToken) await dev.refresh();
      } catch {
        if (identity()?.accountId === original.accountId) dev.forget();
        return response;
      }
      if (identity()?.accountId !== original.accountId) return response;
      void response.body?.cancel();
      return session.request(path, init);
    },
  };
}
