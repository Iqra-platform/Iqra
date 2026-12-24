import { APP_VERSION } from '../core/app-version';
import { DEBUG_TOOLS } from '../debug/debug-flag';
import type { CommunicationSession } from './communication';

export interface GatewayReaderSessionOptions {
  apiOrigin: string;
  accountId(): string | null;
  gatewayAccessToken(): string | null;
  installId(): string;
  fetch?: typeof fetch;
  /** The existing protected browser Dev origin requires its Cloudflare Access cookie. */
  includeAccessCredentials?: boolean;
}

const ALLOWED_PREFIXES = ['/v1/me/', '/v1/sync/', '/v1/books/', '/v1/calendar/'];
const isAllowedGatewayPath = (value: string): boolean =>
  ALLOWED_PREFIXES.some((prefix) => value.startsWith(prefix)) ||
  (DEBUG_TOOLS && value === '/v1/dev/metrics');

/** Transport created by the app's Iqra auth provider after it has validated the reader identity. */
export function gatewayReaderSession(options: GatewayReaderSessionOptions): CommunicationSession {
  const origin = new URL(options.apiOrigin);
  const loopback = origin.hostname === 'localhost' || origin.hostname === '127.0.0.1' || origin.hostname === '[::1]';
  if ((origin.protocol !== 'https:' && !(origin.protocol === 'http:' && loopback)) ||
    origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Expected a Gateway origin with no credentials or path');
  }
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  return {
    accountId: () => options.accountId(),
    request(path, init = {}) {
      if (!isAllowedGatewayPath(path)) throw new Error('Expected an Iqra reader resource');
      const url = new URL(path, origin);
      if (!isAllowedGatewayPath(url.pathname)) throw new Error('Expected an Iqra reader resource');
      const token = options.gatewayAccessToken();
      if (!options.accountId() || !token) return Promise.resolve(new Response(null, { status: 401 }));

      const headers = new Headers(init.headers);
      headers.set('Authorization', 'Bearer ' + token);
      headers.set('Iqra-Install-Id', options.installId());
      headers.set('Iqra-App-Version', APP_VERSION);
      if (init.method && !['GET', 'HEAD'].includes(init.method)) {
        headers.set('X-Iqra-Csrf', '1');
        // Angular's service worker reports a rejected fetch as 504. Submit directly,
        // without adding a header to the cross-origin preflight.
        url.searchParams.set('ngsw-bypass', '1');
      }
      return fetcher(url, { ...init, headers, credentials: options.includeAccessCredentials ? 'include' : 'omit', redirect: 'error', cache: 'no-store' });
    },
  };
}
