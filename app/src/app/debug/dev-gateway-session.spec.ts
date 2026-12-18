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
