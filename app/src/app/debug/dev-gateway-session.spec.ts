import { describe, expect, it, vi } from 'vitest';
import { canOpenGatewayCheck, DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { DevGatewaySession } from './dev-gateway-session';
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
    expect(requests.map(([url]) => String(url).replace(settings.apiOrigin, ''))).toEqual([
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

  it('enables communication only after an authorized inbox response for this account', async () => {
    const first = { account: { id: 'allowed', email: 'fixture@example.test' } };
    const second = { account: { id: 'other', email: 'other@example.test' } };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ accessToken: 'fixture-access' }))
      .mockResolvedValueOnce(Response.json(first))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ items: [] }))
      .mockResolvedValueOnce(Response.json({ accessToken: 'another-access' }))
      .mockResolvedValueOnce(Response.json(second));
    const session = new DevGatewaySession(settings, fetcher);
    await session.signIn('synthetic-code');
    await expect(session.enableCommunication()).rejects.toThrow('HTTP 404');
    expect(session.communicationEnabled()).toBe(false);
    await session.enableCommunication();
    expect(session.communicationEnabled()).toBe(true);
    const [url, init] = fetcher.mock.calls[3];
    expect(String(url)).toBe(settings.apiOrigin + '/v1/me/notifications?limit=1');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fixture-access');
    await session.refresh();
    expect(session.communicationEnabled()).toBe(false);
  });

  it('keeps unexpected response bodies and network failure details out of the diagnostic message', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('private value'))
      .mockRejectedValueOnce(new Error('private network value'));
    const session = new DevGatewaySession(settings, request);
    await expect(session.refresh()).rejects.toThrow('The Gateway returned an invalid response.');
    await expect(session.refresh()).rejects.toThrow('Cloudflare Access');
  });

  it('continues a snapshot before pulling changes with the applied cursor', async () => {
    const page = (body: object, revision: number) => Response.json(body, {
      headers: { 'X-Iqra-Sync-Revision': String(revision) },
    });
    const rk = 'F'.repeat(22);
    const token = 'fixture.' + btoa(JSON.stringify({ rk, iid: 'test-device' })).replace(/=+$/, '') + '.fixture';
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ accessToken: token }))
      .mockResolvedValueOnce(Response.json({ account: { email: 'reader@example.test' } }))
      .mockResolvedValueOnce(page({ records: [{ privateContent: 'fixture text' }], nextCursor: 'p+1', hasMore: true }, 10))
      .mockResolvedValueOnce(page({ records: [], nextCursor: 'after 10', hasMore: false }, 10))
      .mockResolvedValueOnce(new Response(null, { status: 410 }))
      .mockResolvedValueOnce(page({ records: [], nextCursor: 'after 12', hasMore: false }, 12));
    const session = new DevGatewaySession(settings, fetcher);
    await expect(session.checkReading()).rejects.toThrow('Sign in');
    expect(() => session.readingPilotReference()).toThrow('Sign in');
    await session.refresh();
    expect(session.readingPilotReference()).toBe(rk);
    await expect(session.checkReading()).resolves.toEqual({ count: 1, revision: 10, hasMore: true });
    await expect(session.checkReading()).resolves.toEqual({ count: 0, revision: 10, hasMore: false });
    await expect(session.checkReading()).rejects.toThrow('cursor expired');
    await expect(session.checkReading(true)).resolves.toEqual({ count: 0, revision: 12, hasMore: false });

    const checks = fetcher.mock.calls.slice(2);
    expect(checks.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/v1/sync/bootstrap', '/v1/sync/bootstrap', '/v1/sync/changes', '/v1/sync/bootstrap',
    ]);
    expect(new URL(String(checks[1][0])).searchParams.get('cursor')).toBe('p+1');
    expect(new URL(String(checks[2][0])).searchParams.get('after')).toBe('after 10');
    const headers = new Headers(checks[2][1]?.headers);
    expect(headers.get('X-Iqra-Applied-Cursor')).toBe('after 10');
    expect(headers.get('Authorization')).toBe('Bearer ' + token);
    expect(new URL(String(checks[3][0])).search).toBe('');
  });
});
