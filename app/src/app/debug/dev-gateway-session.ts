import { gatewayCapabilities, isRevokedSession, type GatewayCapabilities } from '../communication/gateway-capabilities';
import { computed, signal } from '@angular/core';
import { diag } from './diag-log';

const KNOWN_ERRORS = new Set([
  'bad_request', 'csrf_failed', 'session_revoked', 'reauth_required', 'token_expired',
  'consent_required', 'account_suspended', 'feature_disabled', 'google_error', 'busy',
]);

export class DevGatewayAccessError extends Error {
  constructor() {
    super('Open the protected Gateway and sign in to Cloudflare Access, then retry.');
    this.name = 'DevGatewayAccessError';
  }
}

export class DevGatewayConsentError extends Error {
  constructor() {
    super('Google did not return an offline grant for this account.');
    this.name = 'DevGatewayConsentError';
  }
}

type Settings = {
  apiOrigin: string;
  appOrigin: string;
  appVersion: string;
  installId: string;
};

type TokenResponse = { accessToken: string };
type MeResponse = { account: { id?: string; email: string } };
export class DevGatewaySession {
  private pendingRefresh?: Promise<string>;
  private pendingSignOut?: Promise<void>;
  private generation = 0;
  private readonly verifiedSession = signal<{ accountId: string | null; email: string; accessToken: string; capabilities: GatewayCapabilities } | null>(null);
  readonly verified = this.verifiedSession.asReadonly();
  private readonly revoked = signal<{ maxDevices: number | null } | null>(null);
  readonly revokedSession = this.revoked.asReadonly();
  readonly email = computed(() => this.verified()?.email ?? null);

  private get accessToken(): string | null { return this.verified()?.accessToken ?? null; }

  forget(): void {
    this.revoked.set(null);
    this.generation++;
    this.pendingRefresh = undefined;
    this.verifiedSession.set(null);
  }

  /** Clears local session immediately and revokes the Gateway HttpOnly refresh cookie. */
  disconnect(): void {
    const token = this.accessToken;
    this.forget();
    if (!token) return;
    const pending = this.send('/v1/auth/signout', 'POST', undefined, token)
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        if (this.pendingSignOut === pending) this.pendingSignOut = undefined;
      });
    this.pendingSignOut = pending;
  }

  revoke(): void {
    const maxDevices = this.verified()?.capabilities.maxDevices ?? null;
    this.forget();
    this.revoked.set({ maxDevices });
  }

  constructor(
    private readonly settings: Settings,
    private readonly request: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async signIn(code: string): Promise<string> {
    const body = JSON.stringify({
      code, platform: 'web', redirectUri: this.settings.appOrigin, appVersion: this.settings.appVersion,
    });
    const generation = this.generation;
    if (this.pendingSignOut) {
      await this.pendingSignOut;
      if (generation !== this.generation) throw new Error('The Dev Gateway session changed.');
    }
    return this.accept(await this.json<TokenResponse>(await this.send('/v1/auth/google', 'POST', body)), generation);
  }

  refresh(): Promise<string> {
    if (this.pendingRefresh) return this.pendingRefresh;
    const pending = this.refreshSession().finally(() => {
      if (this.pendingRefresh === pending) this.pendingRefresh = undefined;
    });
    this.pendingRefresh = pending;
    return pending;
  }

  private async refreshSession(): Promise<string> {
    const generation = this.generation;
    if (this.pendingSignOut) {
      await this.pendingSignOut;
      if (generation !== this.generation) throw new Error('The Dev Gateway session changed.');
    }
    return this.accept(await this.json<TokenResponse>(await this.send('/v1/auth/refresh', 'POST')), generation);
  }

  async signOut(): Promise<void> {
    if (!this.accessToken) throw new Error('Refresh the Iqra session before signing out.');
    await this.send('/v1/auth/signout', 'POST', undefined, this.accessToken);
    this.forget();
  }

  private async accept(result: TokenResponse, generation: number): Promise<string> {
    if (generation !== this.generation) throw new Error('The Dev Gateway session changed.');
    if (typeof result?.accessToken !== 'string' || !result.accessToken) {
      throw new Error('The Gateway did not return an Iqra session.');
    }
    const view = await this.json<MeResponse>(await this.send('/v1/me', 'GET', undefined, result.accessToken));
    if (typeof view?.account?.email !== 'string') {
      throw new Error('The Gateway did not return a reader profile.');
    }
    if (generation !== this.generation) throw new Error('The Dev Gateway session changed.');
    this.revoked.set(null);
    this.verifiedSession.set({
      capabilities: gatewayCapabilities(view),
      accountId: typeof view.account.id === 'string' ? view.account.id : null,
      email: view.account.email.trim().toLowerCase(),
      accessToken: result.accessToken,
    });
    return view.account.email;
  }

  private async send(path: string, method: 'GET' | 'POST', body?: string, token?: string): Promise<Response> {
    const headers = new Headers();
    headers.set('Iqra-Install-Id', this.settings.installId);
    headers.set('Iqra-App-Version', this.settings.appVersion);
    if (method === 'POST') headers.set('X-Iqra-Csrf', '1');
    if (body) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', 'Bearer ' + token);

    // Angular's service worker can turn a rejected cross-origin fetch into HTTP 504.
    const url = new URL(path, this.settings.apiOrigin);
    if (url.pathname.startsWith('/v1/auth/')) url.searchParams.set('ngsw-bypass', '1');
    const generation = this.generation;
    let response: Response;
    try {
      response = await this.request(url.href, {
        method, headers, body, credentials: 'include', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new DevGatewayAccessError();
    }
    if (!response.ok) {
      const payload = await response.clone().json().catch(() => null) as { error?: unknown } | null;
      const code = typeof payload?.error === 'string' && KNOWN_ERRORS.has(payload.error) ? payload.error : null;
      const hasRequestId = response.headers.has('Iqra-Request-Id');
      const wwwAuth = response.headers.get('WWW-Authenticate') ?? '';
      const isAccessChallenge = response.status === 401 && !hasRequestId && (
        wwwAuth.includes('OAuth') || wwwAuth.includes('Cloudflare-Access') || payload?.error === 'invalid_token'
      );
      diag('gateway', 'Web gateway request failed', {
        path,
        status: response.status,
        code,
        gateway: hasRequestId,
        accessChallenge: isAccessChallenge,
      });
      if (isAccessChallenge) throw new DevGatewayAccessError();
      if (path === '/v1/auth/refresh' && response.status === 401) {
        if (this.verified() && await isRevokedSession(response) && generation === this.generation) this.revoke();
        throw new Error('No Iqra session to refresh. Continue with Google.');
      }
      if (response.status === 409) throw new DevGatewayConsentError();
      if (response.status === 503) throw new Error('Gateway sign-in is currently unavailable on Dev.');
      throw new Error('Gateway request failed (HTTP ' + response.status + ').');
    }
    return response;
  }

  private async json<T>(response: Response): Promise<T> {
    try {
      return await response.json() as T;
    } catch {
      throw new Error('The Gateway returned an invalid response.');
    }
  }
}
