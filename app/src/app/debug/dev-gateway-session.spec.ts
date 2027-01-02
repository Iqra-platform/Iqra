import { describe, expect, it, vi } from 'vitest';
import { canOpenGatewayCheck, DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { DevGatewayAccessError, DevGatewayConsentError, DevGatewaySession } from './dev-gateway-session';
import { matchingDevIdentity } from './dev-reader-session';

const version = '2.0.0-dev';
const settings = { ...DEV_GATEWAY_CHECK, appVersion: version, installId: 'synthetic-install' };

describe('Dev Gateway verification', () => {
  it('opens only for the configured Dev build and exact app origin', () => {
    expect(canOpenGatewayCheck(true, settings.appOrigin, 'client')).toBe(true);
    expect(canOpenGatewayCheck(false, settings.appOrigin, 'client')).toBe(false);
    expect(canOpenGatewayCheck(true, 'https://other.example.test', 'client')).toBe(false);
    expect(canOpenGatewayCheck(true, settings.appOrigin, '')).toBe(false);
  });

  it('exchanges a code, reads the reader, refreshes the cookie and signs out with the current bearer', async () => {
    const profile = { account: { id: 'test-account-id', email: 'reader@example.test' } };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ accessToken: 'first-iqra-token' }))
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(Response.json({ accessToken: 'second-iqra-token' }))
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const session = new DevGatewaySession(settings, fetcher);

    await expect(session.signIn('synthetic-code')).resolves.toBe(profile.account.email);
    expect(matchingDevIdentity(session.verified(), 'READER@example.test', false)?.accountId).toBe('test-account-id');
    expect(matchingDevIdentity(session.verified(), 'other@example.test', false)).toBeNull();
    expect(matchingDevIdentity(session.verified(), profile.account.email, true)).toBeNull();
    await expect(session.refresh()).resolves.toBe(profile.account.email);
    expect(session.verified()?.accessToken).toBe('second-iqra-token');
    await session.signOut();
    expect(session.verified()).toBeNull();
    await expect(session.signOut()).rejects.toThrow('Refresh the Iqra session');

    const requests = fetcher.mock.calls;
    expect(requests.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/v1/auth/google', '/v1/me', '/v1/auth/refresh', '/v1/me', '/v1/auth/signout',
    ]);
    for (const [, request] of requests) {
      expect(request).toMatchObject({ redirect: 'error', credentials: 'include', cache: 'no-store' });
      expect(new Headers(request?.headers).get('Iqra-Install-Id')).toBe('synthetic-install');
    }
    expect(JSON.parse(String(requests[0][1]?.body))).toEqual({
      code: 'synthetic-code', platform: 'web', redirectUri: settings.appOrigin, appVersion: version,
    });
    expect(new Headers(requests[2][1]?.headers).get('X-Iqra-Csrf')).toBe('1');
    expect(requests[2][1]?.body).toBeUndefined();
    expect(new Headers(requests[4][1]?.headers).get('Authorization')).toBe('Bearer second-iqra-token');
  });

  it('shares an in-flight refresh and reports a missing browser session', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    const session = new DevGatewaySession(settings, fetcher);
    const first = session.refresh();
    expect(session.refresh()).toBe(first);
    await expect(first).rejects.toThrow('Continue with Google');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(settings.apiOrigin + '/v1/auth/refresh?ngsw-bypass=1');
  });

  it('discards an authorization response after the reader signs out', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const session = new DevGatewaySession(settings, fetcher);
    const pending = session.signIn('fixture-code');
    session.forget();
    finish(Response.json({ accessToken: 'old-iqra-token' }));
    await expect(pending).rejects.toThrow('session changed');
    expect(session.verified()).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('keeps unexpected response bodies and network failure details out of the diagnostic message', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('private value'))
      .mockRejectedValueOnce(new Error('private network value'));
    const session = new DevGatewaySession(settings, request);
    await expect(session.refresh()).rejects.toThrow('The Gateway returned an invalid response.');
    await expect(session.refresh()).rejects.toThrow('Cloudflare Access');
  });

});

it('caches effective plan and limits, keeps the revocation notice until sign-in or account change', async () => {
  const profile = { account: { id: 'test', email: 'reader@example.test' }, plan: 'subscriber',
    limits: { 'session.maxDevices': 10, 'sync.live.maxSocketsPerReader': 10, 'sync.live.switch': true },
    devices: [{ sid: 'session-1', platform: 'web', lastUsedAt: 100, current: true }] };
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ accessToken: 'first' }))
    .mockResolvedValueOnce(Response.json(profile))
    .mockResolvedValueOnce(Response.json({ error: 'session_revoked' }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ accessToken: 'next' }))
    .mockResolvedValueOnce(Response.json({ ...profile, plan: 'free', limits: { 'session.maxDevices': 5 } }));
  const session = new DevGatewaySession(settings, fetcher);
  await session.signIn('code');
  expect(session.verified()?.capabilities).toMatchObject({ plan: 'subscriber', maxDevices: 10, maxSocketsPerReader: 10, devices: profile.devices });
  await expect(session.refresh()).rejects.toThrow('Continue with Google');
  expect(session.verified()).toBeNull();
  expect(session.revokedSession()).toEqual({ maxDevices: 10 });
  await session.signIn('code');
  expect(session.revokedSession()).toBeNull();
  expect(session.verified()?.capabilities).toMatchObject({ plan: 'free', maxDevices: 5, maxSocketsPerReader: 0 });
});

it('throws DevGatewayAccessError on Cloudflare Access Managed OAuth 401 challenges', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(
    { error: 'invalid_token', error_description: 'Missing or invalid access token' },
    { status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="OAuth", error="invalid_token"' } },
  ));
  const session = new DevGatewaySession(settings, fetcher);
  await expect(session.refresh()).rejects.toBeInstanceOf(DevGatewayAccessError);
  await expect(session.refresh()).rejects.toThrow('Cloudflare Access');
});

it('disconnects by clearing verified state immediately, signing out the cookie, and awaiting sign-out before refresh or sign-in', async () => {
  const profile = { account: { id: 'test-account-id', email: 'reader@example.test' } };
  let finishSignOut!: (response: Response) => void;
  const order: string[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname;
    order.push(path);
    if (path === '/v1/auth/google') return Response.json({ accessToken: 'first-iqra-token' });
    if (path === '/v1/me') return Response.json(profile);
    if (path === '/v1/auth/signout') return new Promise<Response>((resolve) => { finishSignOut = resolve; });
    if (path === '/v1/auth/refresh') return Response.json({ accessToken: 'second-iqra-token' });
    throw new Error(`Unexpected path: ${path}`);
  });
  const session = new DevGatewaySession(settings, fetcher);
  await session.signIn('synthetic-code');
  expect(session.verified()?.accessToken).toBe('first-iqra-token');

  session.disconnect();
  expect(session.verified()).toBeNull();
  const refreshPromise = session.refresh();
  expect(order).toEqual(['/v1/auth/google', '/v1/me', '/v1/auth/signout']);
  expect(new Headers(fetcher.mock.calls[2][1]?.headers).get('Authorization')).toBe('Bearer first-iqra-token');

  finishSignOut(new Response(null, { status: 204 }));
  await expect(refreshPromise).resolves.toBe(profile.account.email);
  expect(order).toEqual(['/v1/auth/google', '/v1/me', '/v1/auth/signout', '/v1/auth/refresh', '/v1/me']);
});

it('throws DevGatewayConsentError when /v1/auth/google returns 409', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: 'consent_required' }, { status: 409 }));
  const session = new DevGatewaySession(settings, fetcher);
  await expect(session.signIn('synthetic-code')).rejects.toBeInstanceOf(DevGatewayConsentError);
});