import { expect, it, vi } from 'vitest';
import { androidAccessCallback, refreshAndroidAccess, startAndroidAccess } from './android-access-oauth';
const issuer = 'https://muddy-hat-6aaf.cloudflareaccess.com';
const oauth = issuer + '/cdn-cgi/access/oauth/';

function mockAccess() {
  return vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ issuer, authorization_endpoint: oauth + 'authorization',
      token_endpoint: oauth + 'token', registration_endpoint: oauth + 'registration' }))
    .mockResolvedValueOnce(Response.json({ client_id: 'fixture-client' }))
    .mockResolvedValueOnce(Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 900 }));
}

it('uses S256, binds the callback to state, and exchanges the code only once', async () => {
  const request = mockAccess();
  const flow = await startAndroidAccess(request);
  const url = new URL(flow.url);
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('redirect_uri')).toBe(androidAccessCallback);
  await expect(flow.complete(androidAccessCallback + '?code=a&state=incorrect')).rejects.toThrow();
  const callback = androidAccessCallback + '?code=a&state=' + url.searchParams.get('state');
  await expect(flow.complete(callback)).resolves.toMatchObject({ clientId: 'fixture-client', refreshToken: 'fixture-refresh' });
  await expect(flow.complete(callback)).rejects.toThrow();
  const form = new URLSearchParams(String(request.mock.calls[2][1]?.body));
  expect(form.get('code_verifier')).toHaveLength(43);
  expect(form.get('resource')).toBe(url.searchParams.get('resource'));
});

it('refuses untrusted discovery endpoints and retains the current refresh token if rotation is omitted', async () => {
  const invalid = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ issuer, authorization_endpoint: 'https://outside.example/' }));
  await expect(startAndroidAccess(invalid)).rejects.toThrow('Unexpected Cloudflare Access issuer');
  expect(invalid).toHaveBeenCalledTimes(1);
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: 'fresh', expires_in: 900 }));
  await expect(refreshAndroidAccess({ clientId: 'client', accessToken: 'old', refreshToken: 'current', expiresAt: 0 }, request))
    .resolves.toMatchObject({ accessToken: 'fresh', refreshToken: 'current' });
});
