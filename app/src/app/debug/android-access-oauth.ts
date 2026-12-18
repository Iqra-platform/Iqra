import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';

export const androidAccessCallback = 'io.github.ibrahimdiab1.iqra.dev:/oauth/callback';
const resource = DEV_GATEWAY_CHECK.apiOrigin;
const issuer = 'https://muddy-hat-6aaf.cloudflareaccess.com';

type Json = Record<string, unknown>;
export type AccessGrant = { clientId: string; accessToken: string; refreshToken: string; expiresAt: number };

export class AccessOAuthHttpError extends Error {
  constructor(readonly status: number) {
    super('Cloudflare Access rejected the request.');
  }
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function post(url: string, body: URLSearchParams | Json, request: typeof fetch): Promise<Json> {
  const form = body instanceof URLSearchParams;
  const response = await request(url, { method: 'POST', redirect: 'error',
    headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: form ? body.toString() : JSON.stringify(body) });
  if (!response.ok) throw new AccessOAuthHttpError(response.status);
  return await response.json() as Json;
}

export async function startAndroidAccess(request: typeof fetch = fetch) {
  const response = await request(resource + '/.well-known/oauth-authorization-server', { redirect: 'error' });
  if (!response.ok) throw new AccessOAuthHttpError(response.status);
  const metadata = await response.json() as Json;
  const endpoint = (key: string, route: string) => {
    const expected = issuer + '/cdn-cgi/access/oauth/' + route;
    if (metadata['issuer'] !== issuer || metadata[key] !== expected) throw new Error('Unexpected Cloudflare Access issuer.');
    return expected;
  };
  const authorization = endpoint('authorization_endpoint', 'authorization');
  const token = endpoint('token_endpoint', 'token');
  const registration = endpoint('registration_endpoint', 'registration');
  const client = await post(registration, {
    client_name: 'Iqra Android Dev', redirect_uris: [androidAccessCallback],
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
  }, request);
  if (typeof client['client_id'] !== 'string' || !client['client_id']) throw new Error('Missing Cloudflare client ID.');
  const clientId = client['client_id'];
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const url = new URL(authorization);
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: androidAccessCallback, resource,
    response_type: 'code', state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  const deadline = Date.now() + 10 * 60_000;
  let consumed = false;
  return { url: url.href, async complete(callback: string): Promise<AccessGrant> {
    const result = new URL(callback);
    const code = result.searchParams.get('code');
    if (consumed || Date.now() > deadline || result.href.split('?')[0] !== androidAccessCallback ||
      result.hash || result.searchParams.getAll('state').length !== 1 || result.searchParams.get('state') !== state ||
      result.searchParams.getAll('code').length !== 1 || !code || result.searchParams.has('error')) {
      throw new Error('Cloudflare Access returned an invalid callback.');
    }
    consumed = true;
    return parseGrant(await post(token, new URLSearchParams({ grant_type: 'authorization_code',
      client_id: clientId, resource, code, redirect_uri: androidAccessCallback, code_verifier: verifier }), request), clientId);
  } };
}

export async function refreshAndroidAccess(current: AccessGrant, request: typeof fetch = fetch): Promise<AccessGrant> {
  const response = await post(issuer + '/cdn-cgi/access/oauth/token', new URLSearchParams({ grant_type: 'refresh_token',
    client_id: current.clientId, resource, refresh_token: current.refreshToken }), request);
  return parseGrant(response, current.clientId, current.refreshToken);
}

function parseGrant(body: Json, clientId: string, previousRefresh?: string): AccessGrant {
  const refreshToken = body['refresh_token'] ?? previousRefresh;
  if (typeof body['access_token'] !== 'string' || !body['access_token'] || typeof refreshToken !== 'string' || !refreshToken ||
    typeof body['expires_in'] !== 'number' || !Number.isFinite(body['expires_in']) || body['expires_in'] <= 0) {
    throw new Error('Cloudflare Access returned an invalid grant.');
  }
  return { clientId, accessToken: body['access_token'], refreshToken, expiresAt: Date.now() + body['expires_in'] * 1000 };
}
