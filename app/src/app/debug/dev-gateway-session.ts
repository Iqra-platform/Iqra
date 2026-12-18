import { computed, signal } from '@angular/core';
import type { ReadingPilotCursor, ReadingPilotOperation, ReadingPilotRecord } from '../sync/reading-pilot-model';

type Settings = {
  apiOrigin: string;
  appOrigin: string;
  appVersion: string;
  installId: string;
};

type TokenResponse = { accessToken: string };
type MeResponse = { account: { id?: string; email: string } };
type ReadingPage = { revision?: number; records?: unknown[]; changes?: unknown[]; nextCursor: string; hasMore: boolean };
type ReadingCheck = { count: number; revision: number; hasMore: boolean };
export class ReadingPilotHttpError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfterMs = 0) { super(message); }
}

export class DevGatewaySession {
  private readingCursor: ReadingPilotCursor | null = null;
  private pendingRefresh?: Promise<string>;
  private generation = 0;
  private readonly verifiedSession = signal<{ accountId: string | null; email: string; accessToken: string } | null>(null);
  readonly verified = this.verifiedSession.asReadonly();
  readonly email = computed(() => this.verified()?.email ?? null);

  private get accessToken(): string | null { return this.verified()?.accessToken ?? null; }

  forget(): void {
    this.generation++;
    this.pendingRefresh = undefined;
    this.verifiedSession.set(null);
    this.readingCursor = null;
  }

  constructor(
    private readonly settings: Settings,
    private readonly request: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** Diagnostic reference for configuring the Dev pilot. Gateway authorization still uses the full session. */
  readingPilotReference(): string {
    const claims = this.accessToken?.split('.')[1];
    if (claims) {
      try {
        const { rk } = JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/'))) as { rk?: unknown };
        if (typeof rk === 'string' && /^[A-Za-z0-9_-]{22}$/.test(rk)) return rk;
      } catch {
        // Give the same message for a missing or malformed reference.
      }
    }
    throw new Error('Sign in to the Dev Gateway to get a reader reference.');
  }

  async signIn(code: string): Promise<string> {
    const body = JSON.stringify({
      code, platform: 'web', redirectUri: this.settings.appOrigin, appVersion: this.settings.appVersion,
    });
    const generation = this.generation;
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
    return this.accept(await this.json<TokenResponse>(await this.send('/v1/auth/refresh', 'POST')), generation);
  }

  async signOut(): Promise<void> {
    if (!this.accessToken) throw new Error('Refresh the Iqra session before signing out.');
    await this.send('/v1/auth/signout', 'POST', undefined, this.accessToken);
    this.forget();
  }

  async checkReading(startOver = false): Promise<ReadingCheck> {
    const page = await this.readReadingPage(startOver ? undefined : this.readingCursor ?? undefined);
    this.readingCursor = page.cursor;
    return { count: page.entries.length, revision: page.revision, hasMore: page.hasMore };
  }

  async readReadingPage(cursor?: ReadingPilotCursor) {
    const token = this.accessToken;
    if (!token) throw new Error('Sign in to the Dev Gateway first.');
    const pulling = cursor?.kind === 'changes';
    const query = cursor ? '?' + new URLSearchParams([[pulling ? 'after' : 'cursor', cursor.value]]) : '';
    const path = '/v1/sync/' + (pulling ? 'changes' : 'bootstrap') + query;
    const response = await this.send(path, 'GET', undefined, token,
      pulling ? { 'X-Iqra-Applied-Cursor': cursor.value } : {});
    const value = await this.json<ReadingPage>(response);
    if (this.accessToken !== token) throw new Error('The Dev Gateway session changed. Try again.');
    const revision = response.headers.get('X-Iqra-Sync-Revision');
    const entries = pulling ? value?.changes : value?.records;
    if (!Array.isArray(entries) || typeof value.nextCursor !== 'string' || !value.nextCursor || value.nextCursor.length > 4096
      || typeof value.hasMore !== 'boolean' || revision === null || !/^\d+$/.test(revision)
      || !Number.isSafeInteger(Number(revision))) {
      throw new Error('The Gateway returned an invalid reading sync page.');
    }
    const kind = !pulling && value.hasMore ? 'snapshot' : 'changes';
    return { entries: entries as ReadingPilotRecord[], cursor: { value: value.nextCursor, kind } satisfies ReadingPilotCursor,
      revision: Number(revision), hasMore: value.hasMore };
  }

  async appendReading(operation: ReadingPilotOperation): Promise<void> {
    const token = this.accessToken;
    if (!token) throw new Error('Sign in to the Dev Gateway first.');
    const response = await this.send('/v1/sync/changes', 'POST', JSON.stringify({ operations: [operation] }), token);
    const ack = await this.json<{ accepted: string[] }>(response);
    if (this.accessToken !== token || !Array.isArray(ack?.accepted) || !ack.accepted.includes(operation.opId)) {
      throw new Error('The Gateway did not confirm the reading edit.');
    }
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
    this.readingCursor = null;
    this.verifiedSession.set({
      accountId: typeof view.account.id === 'string' ? view.account.id : null,
      email: view.account.email.trim().toLowerCase(),
      accessToken: result.accessToken,
    });
    return view.account.email;
  }

  private async send(path: string, method: 'GET' | 'POST', body?: string, token?: string,
    extra: HeadersInit = {}, timeoutMs = 20_000): Promise<Response> {
    const headers = new Headers(extra);
    headers.set('Iqra-Install-Id', this.settings.installId);
    headers.set('Iqra-App-Version', this.settings.appVersion);
    if (method === 'POST') headers.set('X-Iqra-Csrf', '1');
    if (body) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', 'Bearer ' + token);

    // Angular's service worker can turn a rejected cross-origin fetch into HTTP 504.
    const url = new URL(path, this.settings.apiOrigin);
    if (url.pathname.startsWith('/v1/auth/')) url.searchParams.set('ngsw-bypass', '1');
    let response: Response;
    try {
      response = await this.request(url.href, {
        method, headers, body, credentials: 'include', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new Error('Open the protected Gateway and sign in to Cloudflare Access, then retry.');
    }
    if (!response.ok) {
      if (path.startsWith('/v1/sync/')) {
        const message = response.status === 404 ? 'Reading sync is unavailable for this Dev account.'
          : response.status === 410 ? 'The reading sync cursor expired. Start a new snapshot.'
            : 'Reading sync returned HTTP ' + response.status + '.';
        const seconds = Number(response.headers.get('Retry-After'));
        const retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
        throw new ReadingPilotHttpError(response.status, message, retryAfterMs);
      }
      if (path === '/v1/auth/refresh' && response.status === 401) {
        throw new Error('No Iqra session to refresh. Continue with Google.');
      }
      if (response.status === 409) throw new Error('Google did not return an offline grant for this account.');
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
