import { InjectionToken, inject } from '@angular/core';
import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { APP_VERSION } from '../core/app-version';
import { DEVICE_ID } from '../core/ids';
import { DevGatewaySession } from './dev-gateway-session';

export const DEV_GATEWAY_SESSION = new InjectionToken('Verified Dev Gateway session', {
  providedIn: 'root',
  factory: () => new DevGatewaySession({ ...DEV_GATEWAY_CHECK, appVersion: APP_VERSION, installId: inject(DEVICE_ID) }),
});
