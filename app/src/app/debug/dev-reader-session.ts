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
  if (!canOpenGatewayCheck(DEBUG_TOOLS, globalThis.location?.origin ?? '')) return null;
  const dev = inject(DEV_GATEWAY_SESSION);
  const auth = inject(AuthApi);
  const installId = inject(DEVICE_ID);
  const identity = computed(() => matchingDevIdentity(dev.verified(), auth.profile()?.email, auth.state() === 'signed-out'));

  let hadMatchingIdentity = false;
  effect(() => {
    if (identity()) {
      hadMatchingIdentity = true;
    } else if (hadMatchingIdentity) {
      hadMatchingIdentity = false;
      dev.forget();
    }
  });

  const session = gatewayReaderSession({
    apiOrigin: DEV_GATEWAY_CHECK.apiOrigin, installId: () => installId,
    accountId: () => identity()?.accountId ?? null,
    gatewayAccessToken: () => identity()?.accessToken ?? null,
    includeAccessCredentials: true,
  });
  return { ...session, devPilotEnabled: () => !!identity() && dev.communicationEnabled() };
}
