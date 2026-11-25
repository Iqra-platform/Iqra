import { version } from '../../../package.json';

export const APP_VERSION = version;
export const ANDROID_RELEASE = 'https://github.com/IbrahimDiab1/Iqra/releases/tag/android-latest';
export const ANDROID_DOWNLOAD = 'https://github.com/IbrahimDiab1/Iqra/releases/download/android-latest/iqra.apk';

export function isNewerRelease(candidate: unknown, current = APP_VERSION): candidate is string {
  const stableVersion = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
  if (typeof candidate !== 'string' || !stableVersion.test(candidate) || !stableVersion.test(current)) return false;
  const installed = current.split('.').map(Number);
  for (const [index, part] of candidate.split('.').map(Number).entries()) {
    if (part !== installed[index]) return part > installed[index];
  }
  return false;
}
