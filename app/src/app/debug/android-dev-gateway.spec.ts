import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthApi, type AuthState, type Profile } from '../auth/auth.service';
import { DEVICE_ID } from '../core/ids';
import { ANDROID_GATEWAY_TRANSPORT, AndroidDevGateway, toNativeResponse } from './android-dev-gateway';
import { androidAccessCallback } from './android-access-oauth';

const bridge = { read: vi.fn(), write: vi.fn(), cancel: vi.fn(), authorize: vi.fn() };
const google = { authorize: vi.fn() };
const http = vi.fn<typeof fetch>();
const access = {
  clientId: 'fixture-client', accessToken: 'access-fixture', refreshToken: 'access-refresh', expiresAt: Date.now() + 600_000,
};
const issuer = 'https://muddy-hat-6aaf.cloudflareaccess.com';
const oauth = issuer + '/cdn-cgi/access/oauth/';

const state = signal<AuthState>('signed-out');
const profile = signal<Profile | null>(null);
const reader = { name: 'Reader', email: 'reader@example.test' };
function login() { profile.set(reader); state.set('signed-in'); TestBed.tick(); }


beforeEach(() => {
  vi.resetAllMocks();
  state.set('signed-out');
  profile.set(null);
  bridge.read.mockResolvedValue({});
  bridge.write.mockResolvedValue(undefined);
  bridge.cancel.mockResolvedValue(undefined);
  bridge.authorize.mockImplementation(({ url }: { url: string }) => Promise.resolve({
    callback: androidAccessCallback + '?code=fixture&state=' + new URL(url).searchParams.get('state'),
  }));
  google.authorize.mockResolvedValue({ code: 'fixture-code' });
  http.mockImplementation(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/.well-known/oauth-authorization-server')) {
      return Response.json({ issuer, authorization_endpoint: oauth + 'authorization',
        token_endpoint: oauth + 'token', registration_endpoint: oauth + 'registration' });
    }
    if (url.href === oauth + 'registration') return Response.json({ client_id: access.clientId });
    if (url.href === oauth + 'token') return Response.json({ access_token: access.accessToken,
      refresh_token: access.refreshToken, expires_in: 900 });
    if (url.pathname === '/v1/me') return Response.json({ account: { id: 'account-fixture', email: reader.email } });
    return Response.json({ accessToken: 'iqra-fixture', refreshToken: 'iqra-refresh', expiresIn: 900 });
  });
  TestBed.configureTestingModule({ providers: [
    { provide: AuthApi, useValue: { state, profile } }, { provide: DEVICE_ID, useValue: 'install-fixture' },
    { provide: ANDROID_GATEWAY_TRANSPORT, useValue: { available: true, bridge, google, request: http } },
  ] });
});
afterEach(() => TestBed.resetTestingModule());

it('automatically connects after sign-in and shares the connection with an entry-point click', async () => {
  const gateway = TestBed.inject(AndroidDevGateway);
  expect(gateway.availableToReader()).toBe(false);
  login();
  expect(gateway.availableToReader()).toBe(true);
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(bridge.read).toHaveBeenCalledOnce();
  expect(bridge.authorize).toHaveBeenCalledOnce();
  expect(google.authorize).toHaveBeenCalledOnce();
  expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toContain('/v1/auth/google');
  expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toContain('/v1/me');
  state.set('signed-out');
  TestBed.tick();
  expect(gateway.accountId()).toBeNull();
  expect(gateway.availableToReader()).toBe(false);
});

it('resumes previously saved credentials without another OAuth consent', async () => {
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'iqra-refresh' }) });
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(bridge.authorize).not.toHaveBeenCalled();
  expect(String(http.mock.calls[0][0])).toContain('/v1/auth/refresh');
});

it('keeps the entry points available after cancellation and permits an explicit retry', async () => {
  bridge.authorize.mockRejectedValueOnce(new Error('cancelled'));
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await expect(gateway.connect()).rejects.toThrow('cancelled');
  expect(gateway.availableToReader()).toBe(true);
  expect(gateway.accountId()).toBeNull();
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(bridge.authorize).toHaveBeenCalledTimes(2);
});

it('clears a stale saved session on 401 refresh and falls through to fresh authorize', async () => {
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'expired-refresh' }) });
  const baseHttp = http.getMockImplementation()!;
  http.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/auth/refresh') return new Response(null, { status: 401 });
    return baseHttp(input, init);
  });
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(bridge.authorize).toHaveBeenCalledOnce();
  expect(google.authorize).toHaveBeenCalledOnce();
  expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toContain('/v1/auth/refresh');
  expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toContain('/v1/auth/google');
});

it('pauses a revoked native session and reconnects explicitly without signing out Google', async () => {
  const baseHttp = http.getMockImplementation()!;
  http.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/me') return Response.json({ account: { id: 'account-fixture', email: reader.email },
      plan: 'free', limits: { 'session.maxDevices': 5, 'sync.live.maxSocketsPerReader': 0 } });
    if (url.pathname === '/v1/sync/state') return Response.json({ error: 'session_revoked' }, { status: 401 });
    return baseHttp(input, init);
  });
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await gateway.connect();
  expect(gateway.capabilities()).toMatchObject({ plan: 'free', maxDevices: 5, maxSocketsPerReader: 0 });
  expect((await gateway.request('/v1/sync/state')).status).toBe(401);
  expect(gateway.accountId()).toBeNull();
  expect(gateway.revokedSession()).toEqual({ maxDevices: 5 });
  expect(state()).toBe('signed-in');
  expect(bridge.write).toHaveBeenLastCalledWith({ value: null });
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(gateway.revokedSession()).toBeNull();
});

it('clears the native session on 403 consent_required or 401 reauth_required and forces a fresh refresh token on reconnect', async () => {
  const baseHttp = http.getMockImplementation()!;
  let failMode: 'consent' | 'reauth' | null = 'consent';
  http.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/sync/batch' && failMode === 'consent') return Response.json({ error: 'consent_required' }, { status: 403 });
    if (url.pathname === '/v1/sync/batch' && failMode === 'reauth') return Response.json({ error: 'reauth_required' }, { status: 401 });
    return baseHttp(input, init);
  });
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect((await gateway.request('/v1/sync/batch', { method: 'POST' })).status).toBe(403);
  expect(gateway.accountId()).toBeNull();
  expect(gateway.revokedSession()).toBeNull();
  expect(bridge.write).toHaveBeenLastCalledWith({ value: null });
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(google.authorize).toHaveBeenLastCalledWith(expect.objectContaining({ forceRefreshToken: true }));

  failMode = 'reauth';
  expect((await gateway.request('/v1/sync/batch', { method: 'POST' })).status).toBe(401);
  expect(gateway.accountId()).toBeNull();
  expect(gateway.revokedSession()).toBeNull();
  failMode = null;
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(google.authorize).toHaveBeenLastCalledWith(expect.objectContaining({ forceRefreshToken: true }));

  // Reset after a successful sign-in: the next ordinary reconnect does not force re-consent.
  state.set('signed-out');
  TestBed.tick();
  login();
  await gateway.connect();
  expect(google.authorize.mock.calls.at(-1)?.[0]).not.toHaveProperty('forceRefreshToken');
});

it('returns 304 Not Modified and 204 No Content with null body while rejecting 302 redirects', () => {
  const notModified = toNativeResponse({
    data: '',
    status: 304,
    headers: { ETag: '"7"', 'Iqra-Config-Version': 'v3' },
  });
  expect(notModified.status).toBe(304);
  expect(notModified.body).toBeNull();
  expect(notModified.headers.get('ETag')).toBe('"7"');
  expect(notModified.headers.get('Iqra-Config-Version')).toBe('v3');

  const noContent = toNativeResponse({
    data: '',
    status: 204,
    headers: { 'Iqra-Request-Id': 'req-1' },
  });
  expect(noContent.status).toBe(204);
  expect(noContent.body).toBeNull();

  expect(() => toNativeResponse({
    data: '',
    status: 302,
    headers: { Location: 'https://example.test/login' },
  })).toThrow('Gateway redirected the native request.');
});

it('auto-resumes a saved session on cold start when legacy AuthApi is expired', async () => {
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'iqra-refresh' }) });
  const gateway = TestBed.inject(AndroidDevGateway);
  profile.set(reader);
  state.set('expired');
  TestBed.tick();
  await vi.waitFor(() => expect(gateway.accountId()).toBe('account-fixture'));
  expect(bridge.authorize).not.toHaveBeenCalled();
  expect(String(http.mock.calls[0][0])).toContain('/v1/auth/refresh');
});

it('pauses on revoked session during background auto-resume and re-authorizes on explicit connect()', async () => {
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'revoked-refresh' }) });
  const baseHttp = http.getMockImplementation()!;
  http.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/auth/refresh') {
      return Response.json({ error: 'session_revoked' }, { status: 401, headers: { 'Iqra-Request-Id': 'req-rev' } });
    }
    return baseHttp(input, init);
  });
  const gateway = TestBed.inject(AndroidDevGateway);
  profile.set(reader);
  state.set('expired');
  TestBed.tick();
  await vi.waitFor(() => expect(gateway.revokedSession()).toEqual({ maxDevices: null }));
  expect(gateway.accountId()).toBeNull();
  expect(bridge.authorize).not.toHaveBeenCalled();

  // An explicit tap when Keystore still returns session_revoked clears and re-authorizes in one tap
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'revoked-refresh' }) });
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(gateway.revokedSession()).toBeNull();
  expect(bridge.authorize).toHaveBeenCalledOnce();
  expect(google.authorize).toHaveBeenCalledOnce();
});

it('retries Cloudflare Access refresh once on a non-Gateway 401 during /v1/auth/refresh', async () => {
  bridge.read.mockResolvedValue({ value: JSON.stringify({ email: reader.email, access, refreshToken: 'iqra-refresh' }) });
  const baseHttp = http.getMockImplementation()!;
  let refreshCalls = 0;
  http.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/auth/refresh') {
      refreshCalls++;
      if (refreshCalls === 1) return new Response(null, { status: 401 });
    }
    return baseHttp(input, init);
  });
  const gateway = TestBed.inject(AndroidDevGateway);
  login();
  await gateway.connect();
  expect(gateway.accountId()).toBe('account-fixture');
  expect(refreshCalls).toBe(2);
  expect(http.mock.calls.some(([url]) => String(url) === oauth + 'token')).toBe(true);
  expect(bridge.authorize).not.toHaveBeenCalled();
});