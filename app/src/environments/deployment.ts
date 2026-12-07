declare const IQRA_GOOGLE_CLIENT_ID: string | undefined;
declare const IQRA_ANDROID_ORIGIN: string | undefined;
declare const IQRA_SYNC_CONFIG_URL: string | undefined;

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

/**
 * Where the remote sync configuration lives. A deployment can point every build, native ones included, at one HTTPS
 * file. Without that, the web build reads the file deployed beside it and a native build reads its bundled copy.
 */
export function syncConfigUrl(): string {
  return typeof IQRA_SYNC_CONFIG_URL === 'string' ? IQRA_SYNC_CONFIG_URL : 'config/sync.json';
}
