import { registerPlugin } from '@capacitor/core';
import { APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import type { Diagnostics } from './communication';

const native = registerPlugin<{ read(): Promise<{ osVersion: string; deviceClass: Diagnostics['deviceClass'] }> }>('IqraDiagnostics');

export async function supportDiagnostics(): Promise<Diagnostics> {
  const appVersion = APP_VERSION;
  if (isNativeApp()) {
    try {
      const { osVersion, deviceClass } = await native.read();
      return { appVersion, platform: 'android', osVersion, deviceClass };
    } catch {
      return { appVersion, platform: 'android', osVersion: 'unknown', deviceClass: 'unknown' };
    }
  }
  // The browser does not reliably expose an accurate device class or OS version. Do not infer it from viewport size.
  return { appVersion, platform: 'web', osVersion: 'unknown', deviceClass: 'unknown' };
}
