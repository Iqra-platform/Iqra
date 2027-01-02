import { gatewayCapabilities, isConsentRequired, isRevokedSession, type GatewayCapabilities } from '../communication/gateway-capabilities';
import { DestroyRef, Injectable, InjectionToken, computed, effect, inject, signal, untracked } from '@angular/core';
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { AuthApi, SCOPES } from '../auth/auth.service';
import type { CommunicationSession } from '../communication/communication';
import { APP_VERSION } from '../core/app-version';
import { DEVICE_ID } from '../core/ids';
import { AccessOAuthHttpError, androidAccessCallback, refreshAndroidAccess, startAndroidAccess, type AccessGrant } from './android-access-oauth';
import { DEBUG_TOOLS } from './debug-flag';
import { diag, errorText } from './diag-log';

const bridge = registerPlugin<{
  authorize(input: { url: string }): Promise<{ callback: string }>;
  cancel(): Promise<void>;
  read(): Promise<{ value?: string }>;
  write(input: { value: string | null }): Promise<void>;
}>('IqraAndroidAccess');

const google = registerPlugin<{
  authorize(input: { email: string; scopes: string[]; serverClientId: string; forceRefreshToken?: boolean }): Promise<{ code: string }>;
}>('IqraGoogleAuthorization');

type Saved = { email: string; access: AccessGrant; refreshToken: string };
type Active = { accountId: string; email: string; accessToken: string; until: number; capabilities: GatewayCapabilities };

export function toNativeResponse(
  response: { status: number; headers: Record<string, string>; data: unknown },
  binary = false,
): Response {
  if (response.status === 204 || response.status === 304) {
    return new Response(null, { status: response.status, headers: response.headers });
  }
  if (response.status >= 300 && response.status < 400) throw new Error('Gateway redirected the native request.');
  if (binary && response.status >= 200 && response.status < 300 && typeof response.data === 'string') {
    const raw = atob(response.data.replace(/\s+/g, ''));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Response(bytes, { status: response.status, headers: response.headers });
  }
  const body = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
  return new Response(body, { status: response.status, headers: response.headers });
}

export const nativeGatewayRequest: typeof fetch = async (input, init) => {
  const url = String(input);
  const method = (init?.method ?? 'GET').toUpperCase();
  const binary = method === 'GET' && new URL(url).pathname.startsWith('/v1/books/files/');
  const response = await CapacitorHttp.request({
    url, method, headers: Object.fromEntries(new Headers(init?.headers)),
    data: init?.body, disableRedirects: true, connectTimeout: 12000, readTimeout: 45000,
    ...(binary ? { responseType: 'blob' as const } : {}),
  });
  return toNativeResponse(response, binary);
};

export function sendAndroidGateway(
  access: AccessGrant, install: string, appVersion: string, path: string,
  init?: RequestInit, iqraToken?: string, fetcher: typeof fetch = nativeGatewayRequest,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Iqra-Native-Client', 'android');
  headers.set('Authorization', 'Bearer ' + access.accessToken);
  if (iqraToken) headers.set('Iqra-Native-Authorization', 'Bearer ' + iqraToken);
  headers.set('Iqra-Install-Id', install);
  headers.set('Iqra-App-Version', appVersion);
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return fetcher(DEV_GATEWAY_CHECK.apiOrigin + path, { ...init, headers });
}

export const ANDROID_GATEWAY_TRANSPORT = new InjectionToken('Android Dev Gateway transport', {
  providedIn: 'root',
  factory: () => ({
    available: DEBUG_TOOLS && Capacitor.getPlatform() === 'android' && !!DEV_GATEWAY_CHECK.clientId,
    bridge, google, request: nativeGatewayRequest,
  }),
});

@Injectable({ providedIn: 'root' })
export class AndroidDevGateway implements CommunicationSession {
  private readonly auth = inject(AuthApi);
  private readonly install = inject(DEVICE_ID);
  private readonly transport = inject(ANDROID_GATEWAY_TRANSPORT);
  readonly available = this.transport.available;
  private readonly email = computed(() => this.auth.state() === 'signed-out' ? null : this.auth.profile()?.email.trim().toLowerCase() || null);
  private readonly active = signal<Active | null>(null);
  private saved?: Saved;
  private pending?: Promise<void>;
  private connection?: Promise<void>;
  private connectionInteractive = false;
  private forceRefreshToken = false;
  private generation = 0;
  readonly accountId = computed(() => {
    const session = this.active();
    return session && session.email === this.email() ? session.accountId : null;
  });
  readonly capabilities = computed(() => this.accountId() ? this.active()?.capabilities ?? null : null);
  private readonly revoked = signal<{ maxDevices: number | null } | null>(null);
  readonly revokedSession = this.revoked.asReadonly();
  readonly devPilotEnabled = () => this.accountId() !== null;
  readonly availableToReader = () => this.available && this.email() !== null;
  readonly connecting = () => this.busy();
  readonly busy = signal(false);

  constructor() {
    if (!this.available) return;
    const online = signal(navigator.onLine);
    const onOnline = () => online.set(true);
    const onOffline = () => online.set(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    });
    let previous: string | null = null;
    let attempted = false;
    effect(() => {
      const email = this.email();
      const signedIn = this.auth.state() !== 'signed-out';
      const connected = online();
      const changed = email !== previous;
      const disconnect = changed && previous !== null;
      if (changed) attempted = false;
      previous = email;
      untracked(() => {
        if (disconnect) this.clear();
        if (email && signedIn && connected && !attempted) {
          attempted = true;
          void this.startConnection(false).catch(() => {});
        }
      });
    });
  }

  connect(): Promise<void> {
    if (!this.availableToReader() || this.accountId() || !navigator.onLine) return Promise.resolve();
    if (this.connection) {
      this.connectionInteractive = true;
      return this.connection;
    }
    return this.startConnection(true);
  }

  private startConnection(interactive: boolean): Promise<void> {
    this.connectionInteractive = interactive;
    const attempt = this.connectOnce().finally(() => {
      if (this.connection === attempt) {
        this.connection = undefined;
        this.connectionInteractive = false;
        this.busy.set(false);
      }
    });
    this.connection = attempt;
    return attempt;
  }

  private async connectOnce(): Promise<void> {
    const email = this.email();
    if (!email) return;
    this.busy.set(true);
    const generation = this.generation;
    let clearedStale = false;
    try {
      await this.resume(email, generation);
    } catch (error) {
      const interactive = this.connectionInteractive;
      const status = error instanceof AccessOAuthHttpError ? '-' + error.status : '';
      diag('gateway', 'Android session resume failed', {
        stage: 'resume' + status,
        revoked: !!this.revokedSession(),
        interactive,
        error: errorText(error),
      });
      if (this.revokedSession() && !interactive) return;
      if (!this.saved && this.email() === email) clearedStale = true;
      else throw error;
    }
    if (this.accountId() || (!clearedStale && generation !== this.generation) || this.email() !== email) return;
    await this.authorize(email);
  }

  private async authorize(email: string): Promise<void> {
    let stage = 'access-start';
    const generation = ++this.generation;
    try {
      const attempt = await startAndroidAccess(this.transport.request);
      if (generation !== this.generation || this.email() !== email) return;
      stage = 'access-return';
      const { callback } = await this.transport.bridge.authorize({ url: attempt.url });
      if (generation !== this.generation || this.email() !== email) return;
      stage = 'access-exchange';
      const access = await attempt.complete(callback);
      if (generation !== this.generation || this.email() !== email) return;
      stage = 'google';
      const { code } = await this.transport.google.authorize({
        email,
        scopes: SCOPES.split(' '),
        serverClientId: DEV_GATEWAY_CHECK.clientId,
        ...(this.forceRefreshToken ? { forceRefreshToken: true } : {}),
      });
      if (generation !== this.generation || this.email() !== email) return;
      stage = 'gateway';
      const response = await this.send(access, '/v1/auth/google', {
        method: 'POST', body: JSON.stringify({ code, platform: 'android', redirectUri: androidAccessCallback, appVersion: APP_VERSION }),
      });
      if (response.status === 409) this.forceRefreshToken = true;
      stage = response.ok ? 'session' : 'gateway-' + response.status;
      await this.accept(access, email, generation, response);
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      const googleStatus = stage === 'google' && typeof code === 'string' && /^GOOGLE_(STATUS_\d+|SCOPE|NO_CODE)$/.test(code);
      const status = error instanceof AccessOAuthHttpError ? '-' + error.status : googleStatus ? '-' + code : '';
      if (generation === this.generation) diag('gateway', 'Android session connection failed', { stage: stage + status });
      throw error;
    }
  }

  async request(path: string, init?: RequestInit): Promise<Response> {
    const accountId = this.accountId();
    const url = new URL(path, DEV_GATEWAY_CHECK.apiOrigin);
    if (!accountId || !this.saved) return new Response(null, { status: 401 });
    if (url.origin !== DEV_GATEWAY_CHECK.apiOrigin || (
      !['/v1/me/', '/v1/sync/', '/v1/books/', '/v1/calendar/'].some((p) => url.pathname.startsWith(p)) &&
      !(DEBUG_TOOLS && url.pathname === '/v1/dev/metrics')
    )) {
      throw new Error('Invalid reader route.');
    }
    if (Math.min(this.active()?.until ?? 0, this.saved.access.expiresAt) <= Date.now() + 30_000) await this.refresh();
    if (!this.saved || this.accountId() !== accountId) return new Response(null, { status: 401 });
    const generation = this.generation;
    const response = await this.send(this.saved.access, url.pathname + url.search, init, this.active()?.accessToken);
    if ((response.status === 403 || response.status === 401) && this.accountId() === accountId && await isConsentRequired(response) &&
      generation === this.generation) {
      this.forceRefreshToken = true;
      this.clear();
      return response;
    }
    if (response.status !== 401 || this.accountId() !== accountId) return response;
    if (await isRevokedSession(response) && generation === this.generation) {
      this.clear(true);
      return response;
    }
    if (generation !== this.generation) return response;
    try { await this.refresh(true); }
    catch { return response; }
    if (!this.saved || this.accountId() !== accountId) return response;
    void response.body?.cancel();
    return this.send(this.saved.access, url.pathname + url.search, init, this.active()?.accessToken);
  }

  private async resume(email: string, generation: number): Promise<void> {
    const result = await this.transport.bridge.read();
    if (!result.value || generation !== this.generation) return;
    let saved: Saved;
    try {
      saved = JSON.parse(result.value) as Saved;
    } catch {
      this.clear();
      throw new Error('Corrupt saved Android Dev session.');
    }
    if (saved.email !== email) return;
    this.saved = saved;
    await this.refresh();
  }

  private refresh(forceAccess = false): Promise<void> {
    if (this.pending) return this.pending;
    const attempt = this.refreshOnce(forceAccess).finally(() => {
      if (this.pending === attempt) this.pending = undefined;
    });
    this.pending = attempt;
    return attempt;
  }

  private async refreshOnce(forceAccess: boolean): Promise<void> {
    const saved = this.saved;
    const generation = this.generation;
    if (!saved || this.email() !== saved.email) return;
    let access: AccessGrant;
    try {
      access = !forceAccess && saved.access.expiresAt > Date.now() + 30_000 ? saved.access : await refreshAndroidAccess(saved.access, this.transport.request);
    } catch (error) {
      if (generation === this.generation && error instanceof AccessOAuthHttpError && [400, 401].includes(error.status)) this.clear();
      throw error;
    }
    if (generation !== this.generation || this.email() !== saved.email) return;
    let response = await this.send(access, '/v1/auth/refresh', {
      method: 'POST', body: JSON.stringify({ refreshToken: saved.refreshToken }),
    });
    if (response.status === 401 && !response.headers.has('Iqra-Request-Id') && !forceAccess) {
      void response.body?.cancel();
      try {
        access = await refreshAndroidAccess(saved.access, this.transport.request);
      } catch (error) {
        if (generation === this.generation && error instanceof AccessOAuthHttpError && [400, 401].includes(error.status)) this.clear();
        throw error;
      }
      if (generation !== this.generation || this.email() !== saved.email) return;
      response = await this.send(access, '/v1/auth/refresh', {
        method: 'POST', body: JSON.stringify({ refreshToken: saved.refreshToken }),
      });
    }
    if (!response.ok) {
      const revoked = response.status === 401 ? await isRevokedSession(response) : false;
      diag('gateway', 'Android refresh response failed', {
        status: response.status,
        gateway: response.headers.has('Iqra-Request-Id'),
        revoked,
      });
      if (response.status === 401 && generation === this.generation) this.clear(revoked);
    }
    await this.accept(access, saved.email, generation, response);
  }

  private async accept(access: AccessGrant, email: string, generation: number, response: Response): Promise<void> {
    if (!response.ok) throw new Error('Could not open the Iqra Dev session.');
    const tokens = await response.json() as { accessToken: string; refreshToken: string; expiresIn: number };
    if (!tokens.accessToken || !tokens.refreshToken || !(tokens.expiresIn > 0)) throw new Error('Iqra did not return a native session.');
    const profile = await this.send(access, '/v1/me', undefined, tokens.accessToken);
    if (!profile.ok) {
      diag('gateway', 'Android profile verification failed', {
        status: profile.status,
        gateway: profile.headers.has('Iqra-Request-Id'),
      });
      throw new Error('Could not verify the Iqra Dev account.');
    }
    const view = await profile.json() as { account: { id: string; email: string } };
    const { account } = view;
    if (account?.email?.trim().toLowerCase() !== email || !account.id) throw new Error('Use the same Google account as in Iqra.');
    if (generation !== this.generation || this.email() !== email) return;
    this.saved = { access, email, refreshToken: tokens.refreshToken };
    await this.transport.bridge.write({ value: JSON.stringify(this.saved) });
    if (generation !== this.generation || this.email() !== email) return;
    this.forceRefreshToken = false;
    this.revoked.set(null);
    this.active.set({ accountId: account.id, email, accessToken: tokens.accessToken, until: Date.now() + tokens.expiresIn * 1000, capabilities: gatewayCapabilities(view) });
    diag('gateway', 'Android session connected');
  }

  private send(access: AccessGrant, path: string, init?: RequestInit, iqraToken?: string): Promise<Response> {
    return sendAndroidGateway(access, this.install, APP_VERSION, path, init, iqraToken, this.transport.request);
  }

  private clear(revoked = false): void {
    this.revoked.set(revoked ? { maxDevices: this.active()?.capabilities.maxDevices ?? null } : null);
    this.generation++;
    this.connection = undefined;
    this.pending = undefined;
    this.busy.set(false);
    const saved = this.saved;
    const active = this.active();
    this.saved = undefined;
    this.active.set(null);
    void this.transport.bridge.write({ value: null }).catch(() => {});
    void this.transport.bridge.cancel().catch(() => {});
    if (saved && active && !revoked) void this.send(saved.access, '/v1/auth/signout', { method: 'POST' }, active.accessToken).catch(() => {});
  }
}
