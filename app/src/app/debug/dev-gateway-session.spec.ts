import { describe, expect, it, vi } from 'vitest';
import { canOpenGatewayCheck, DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { DevGatewaySession } from './dev-gateway-session';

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
    const profile = { account: { email: 'reader@example.test' } };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ accessToken: 'first-iqra-token' }))
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(Response.json({ accessToken: 'second-iqra-token' }))
      .mockResolvedValueOnce(Response.json(profile))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const session = new DevGatewaySession(settings, fetcher);

    await expect(session.signIn('synthetic-code')).resolves.toBe(profile.account.email);
    await expect(session.refresh()).resolves.toBe(profile.account.email);
    await session.signOut();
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

  it('keeps unexpected response bodies and network failure details out of the diagnostic message', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('private value'))
      .mockRejectedValueOnce(new Error('private network value'));
    const session = new DevGatewaySession(settings, request);
    await expect(session.refresh()).rejects.toThrow('The Gateway returned an invalid response.');
    await expect(session.refresh()).rejects.toThrow('Cloudflare Access');
  });
});
