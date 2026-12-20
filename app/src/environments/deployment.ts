declare const IQRA_GOOGLE_CLIENT_ID: string | undefined;
declare const IQRA_ANDROID_ORIGIN: string | undefined;
declare const IQRA_CONFIG_ORIGIN: string | undefined;

// Keep public defaults here for local builds and the currently deployed Google projects.
export function googleClientId(fallback: string): string {
  return typeof IQRA_GOOGLE_CLIENT_ID === 'string' ? IQRA_GOOGLE_CLIENT_ID : fallback;
}

export const googleClients = {
  development: '923189502083-5kgqcp0d9v2osc0b6qqi5e98clklo8ri.apps.googleusercontent.com',
  production: '923189502083-g03b6rumfs8cbje0ppq7ocv56c4rmuqb.apps.googleusercontent.com',
};

export function androidArtifact(path: string): string | null {
  return typeof IQRA_ANDROID_ORIGIN === 'string' ? new URL(path, IQRA_ANDROID_ORIGIN).href : null;
}

/** Native builds read the public application's config, independent of the APK distribution origin. */
export function androidConfigUrl(): string {
  const origin = (typeof IQRA_CONFIG_ORIGIN === 'string' && IQRA_CONFIG_ORIGIN) || 'https://iqra.ibrahim0diab.workers.dev';
  return new URL('/config/v1.json', origin).href;
}
