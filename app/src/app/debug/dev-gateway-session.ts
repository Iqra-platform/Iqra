type Settings = {
  apiOrigin: string;
  appOrigin: string;
  appVersion: string;
  installId: string;
};

type TokenResponse = { accessToken: string };
type MeResponse = { account: { email: string } };

export class DevGatewaySession {
  private accessToken: string | null = null;

  constructor(
    private readonly settings: Settings,
    private readonly request: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async signIn(code: string): Promise<string> {
    const body = JSON.stringify({
      code, platform: 'web', redirectUri: this.settings.appOrigin, appVersion: this.settings.appVersion,
    });
    return this.accept(await this.send<TokenResponse>('/v1/auth/google', 'POST', body));
  }

  async refresh(): Promise<string> {
    return this.accept(await this.send<TokenResponse>('/v1/auth/refresh', 'POST'));
  }

  async signOut(): Promise<void> {
    if (!this.accessToken) throw new Error('Refresh the Iqra session before signing out.');
    await this.send('/v1/auth/signout', 'POST', undefined, this.accessToken);
    this.accessToken = null;
  }

  private async accept(result: TokenResponse): Promise<string> {
    if (typeof result?.accessToken !== 'string' || !result.accessToken) {
      throw new Error('The Gateway did not return an Iqra session.');
    }
    this.accessToken = result.accessToken;
    const view = await this.send<MeResponse>('/v1/me', 'GET', undefined, result.accessToken);
    if (typeof view?.account?.email !== 'string') {
      throw new Error('The Gateway did not return a reader profile.');
    }
    return view.account.email;
  }

  private async send<T = void>(path: string, method: 'GET' | 'POST', body?: string, token?: string): Promise<T> {
    const headers = new Headers({
      'Iqra-Install-Id': this.settings.installId,
      'Iqra-App-Version': this.settings.appVersion,
    });
    if (method === 'POST') headers.set('X-Iqra-Csrf', '1');
    if (body) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', 'Bearer ' + token);

    let response: Response;
    try {
      response = await this.request(this.settings.apiOrigin + path, {
        method, headers, body, credentials: 'include', redirect: 'error', cache: 'no-store',
      });
    } catch {
      throw new Error('Open the protected Gateway and sign in to Cloudflare Access, then retry.');
    }
    if (!response.ok) {
      if (response.status === 409) throw new Error('Google did not return an offline grant for this account.');
      if (response.status === 503) throw new Error('Gateway sign-in is currently unavailable on Dev.');
      throw new Error('Gateway request failed (HTTP ' + response.status + ').');
    }
    if (response.status === 204) return undefined as T;
    try {
      return await response.json() as T;
    } catch {
      throw new Error('The Gateway returned an invalid response.');
    }
  }
}
