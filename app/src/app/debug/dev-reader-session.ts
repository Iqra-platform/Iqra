import { AndroidDevGateway } from './android-dev-gateway';
import { computed, effect, inject } from '@angular/core';
import { canOpenGatewayCheck, DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { AuthApi } from '../auth/auth.service';
import type { CommunicationSession } from '../communication/communication';
import { gatewayReaderSession } from '../communication/gateway-session';
import { DEVICE_ID } from '../core/ids';
import { DEBUG_TOOLS } from './debug-flag';
import type { DevGatewaySession } from './dev-gateway-session';
import { DEV_GATEWAY_SESSION } from './dev-gateway-session.token';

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

  let attemptedEmail: string | null = null;
  effect(() => {
    const email = auth.state() !== 'signed-out' ? auth.profile()?.email?.trim().toLowerCase() ?? null : null;
    if (!email) {
      if (attemptedEmail !== null) dev.forget();
      attemptedEmail = null;
      return;
    }
    if (attemptedEmail === email) return;
    attemptedEmail = email;
    if (identity()) return;
    if (dev.verified()) dev.forget();

    // A new install still signs in interactively. Existing sessions resume without opening the Dev check.
    void dev.refresh().catch(() => {});
  });

  const session = gatewayReaderSession({
    apiOrigin: DEV_GATEWAY_CHECK.apiOrigin, installId: () => installId,
    accountId: () => identity()?.accountId ?? null,
    gatewayAccessToken: () => identity()?.accessToken ?? null,
    includeAccessCredentials: true,
  });
  return {
    ...session,
    devPilotEnabled: () => identity() !== null,
    async request(path, init) {
      const original = identity();
      const response = await session.request(path, init);
      if (response.status !== 401 || !original || identity()?.accountId !== original.accountId) return response;
      try {
        if (identity()?.accessToken === original.accessToken) await dev.refresh();
      } catch {
        return response;
      }
      if (identity()?.accountId !== original.accountId) return response;
      void response.body?.cancel();
      return session.request(path, init);
    },
  };
}
