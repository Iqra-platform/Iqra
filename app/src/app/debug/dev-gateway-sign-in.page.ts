import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { loadGis, SCOPES } from '../auth/auth.service';
import { DB } from '../core/db';
import { Repo } from '../core/repo';
import { isPdfPilotBook } from '../sync/reading-pilot-model';
import { ReadingPilotService } from '../sync/reading-pilot.service';
import { DEV_GATEWAY_SESSION } from './dev-gateway-session.token';

@Component({
  selector: 'iqra-dev-gateway-sign-in',
  imports: [RouterLink],
  template: `
    <main dir="ltr">
      <h1>Gateway sign-in check</h1>
      <p><a [href]="healthUrl" target="_blank" rel="noopener">Open Cloudflare Access</a></p>
      <div class="actions">
        <button type="button" [disabled]="busy() || !ready()" (click)="signIn()">Continue with Google</button>
        <button type="button" [disabled]="busy()" (click)="refresh()">Refresh session</button>
        <button type="button" [disabled]="busy() || !hasSession()" (click)="signOut()">Sign out</button>
      </div>
      @if (hasSession()) {
        <h2>Reading sync check</h2>
        <p>Read from the Gateway using a separate test cursor.</p>
        <div class="actions">
          <button type="button" [disabled]="busy()" (click)="checkReading(false)">Check reading sync</button>
          <button type="button" [disabled]="busy()" (click)="checkReading(true)">Start a new snapshot</button>
          <button type="button" [disabled]="busy()" (click)="copyPilotReference()">Copy Dev reader reference</button>
        </div>
        <h2>Pilot book</h2>
        <label>
          Fresh PDF
          <select #book>
            <option value="">Choose a book</option>
            @for (item of pilotBooks() ?? []; track item.id) {
              <option [value]="item.id">{{ item.title }}</option>
            }
          </select>
        </label>
        <div class="actions">
          <button type="button" [disabled]="busy()" (click)="enableBook(book.value)">Enable for this book</button>
          <button type="button" [disabled]="busy()" (click)="pilot.syncNow()">Sync pilot book now</button>
        </div>
        <p>{{ pilot.status() }}</p>
        <div class="actions">
          <button type="button" [disabled]="busy()" (click)="enableCommunication()">Enable notifications and Contact us</button>
          <a routerLink="/library">Return to the library</a>
        </div>
      }
      <p role="status" aria-live="polite">{{ status() }}</p>
    </main>
  `,
  styles: `
    main { max-width: 44rem; margin-inline: auto; padding: 1.5rem; }
    .actions { display: flex; flex-wrap: wrap; gap: .5rem; }
    button { min-height: 44px; padding-inline: .75rem; color: inherit; font: inherit; }
  `,
})
export class DevGatewaySignInPage {
  protected readonly healthUrl = DEV_GATEWAY_CHECK.apiOrigin + '/v1/health';
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);
  protected readonly hasSession = signal(false);
  protected readonly status = signal('Loading Google sign-in…');
  private readonly session = inject(DEV_GATEWAY_SESSION);
  protected readonly pilot = inject(ReadingPilotService);
  private readonly db = inject(DB);
  protected readonly pilotBooks = inject(Repo).live(() =>
    this.db.books.filter(book => !book.deleted && isPdfPilotBook(book.id)).toArray());

  constructor() {
    void loadGis().then(() => {
      const available = !!window.google?.accounts.oauth2.initCodeClient;
      this.ready.set(available);
      this.status.set(available ? 'Ready to verify a Dev reader session.' : 'Google code sign-in is unavailable.');
    }).catch(() => this.status.set('Google sign-in could not load.'));
  }

  protected signIn(): void {
    const oauth = window.google?.accounts.oauth2;
    if (!oauth?.initCodeClient || this.busy()) return;
    this.busy.set(true);
    this.status.set('Waiting for Google…');
    try {
      const client = oauth.initCodeClient({
        client_id: DEV_GATEWAY_CHECK.clientId, scope: SCOPES, ux_mode: 'popup',
        callback: ({ code }) => {
          if (!code) return this.failed('Google did not return an authorization code.');
          void this.run(() => this.session.signIn(code), 'Signed in');
        },
        error_callback: () => this.failed('The Google sign-in window did not complete.'),
      });
      client.requestCode();
    } catch {
      this.failed('The Google sign-in window could not open.');
    }
  }

  protected async refresh(): Promise<void> {
    await this.run(() => this.session.refresh(), 'Refreshed');
  }

  protected async checkReading(startOver: boolean): Promise<void> {
    this.busy.set(true);
    try {
      const { count, revision, hasMore } = await this.session.checkReading(startOver);
      this.status.set(`Gateway revision ${revision}. Records in this response: ${count}.` +
        (hasMore ? ' More results are available.' : ''));
    } catch (error) {
      this.status.set(error instanceof Error ? error.message : 'The reading sync check failed.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async enableBook(bookId: string): Promise<void> {
    this.busy.set(true);
    try {
      await this.pilot.enable(bookId);
      this.status.set('Reading sync enabled for this PDF.');
    } catch (error) {
      this.status.set(error instanceof Error ? error.message : 'Could not enable the pilot.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async enableCommunication(): Promise<void> {
    this.busy.set(true);
    try {
      await this.session.enableCommunication();
      this.status.set('Notifications and Contact us are enabled for this session.');
    } catch (error) {
      this.status.set(error instanceof Error ? error.message : 'Reader communication could not be enabled.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async copyPilotReference(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.session.readingPilotReference());
      this.status.set('Copied the Dev reader reference.');
    } catch (error) {
      this.status.set(error instanceof Error && error.name === 'Error' ? error.message : 'Could not copy the reader reference.');
    }
  }

  protected async signOut(): Promise<void> {
    this.busy.set(true);
    try {
      await this.session.signOut();
      this.hasSession.set(false);
      this.status.set('Signed out.');
    } catch {
      this.status.set('The Gateway could not sign out. Refresh the session and retry.');
    } finally {
      this.busy.set(false);
    }
  }

  private async run(operation: () => Promise<string>, action: string): Promise<void> {
    this.busy.set(true);
    try {
      const email = await operation();
      this.hasSession.set(true);
      this.status.set(action + ' as ' + email + '.');
    } catch (error) {
      this.status.set(error instanceof Error ? error.message : 'The Gateway check failed.');
    } finally {
      this.busy.set(false);
    }
  }

  private failed(message: string): void {
    this.status.set(message);
    this.busy.set(false);
  }
}
