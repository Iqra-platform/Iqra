import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { ANDROID_RELEASE, APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { UpdateNotice } from '../core/update-notice';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';

type FeedbackKind = 'bug' | 'suggestion';
const SITE = 'https://ibrahimdiab1.github.io/Iqra';
const REPO = 'https://github.com/IbrahimDiab1/Iqra';

@Component({
  selector: 'iqra-about-section',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <div>
        <strong>Iqra</strong>
        <p class="sub">Version {{ version }} &middot; {{ platform }}</p>
      </div>
      <a [href]="changelog">What&rsquo;s new</a>
    </div>
    @if (updates.update(); as update) {
      <div class="row">
        <span>Update available</span>
        @if (update.kind === 'web') {
          <button type="button" class="link" (click)="update.install()">Update now</button>
        } @else {
          <a [href]="androidRelease">Get update</a>
        }
      </div>
    }
    <div class="row feedback-links">
      <button type="button" class="link" (click)="open('bug')">Report a problem</button>
      <button type="button" class="link" (click)="open('suggestion')">Suggest an improvement</button>
    </div>
    <nav class="row legal" aria-label="About links">
      <a [href]="site + '/privacy.html'">Privacy policy</a>
      <a [href]="site + '/terms.html'">Terms of use</a>
      <a [href]="source">Source code</a>
    </nav>

    <f-sheet [open]="kind() !== null" [title]="title()" (closed)="close()">
      @if (kind(); as type) {
        <form id="iqra-feedback" (submit)="submit($event)">
          <label for="feedback-message">{{ type === 'bug' ? 'What happened?' : 'What would make Iqra better?' }}</label>
          <textarea id="feedback-message" rows="5" maxlength="2000" dir="auto" required
            [readOnly]="sending()" [value]="message()" (input)="message.set($any($event.target).value)"
            aria-describedby="feedback-hint feedback-disclosure"></textarea>
          <p class="sub" id="feedback-hint">{{ type === 'bug' ? 'Include the steps to reproduce it and what you expected.' : 'Tell us what you were trying to do and what would help.' }}</p>
          <p class="sub" id="feedback-disclosure">Your account email ({{ email() }}), app version, platform and language will be included so we can follow up. Leave out passwords and private book content.</p>
          @if (status()) { <p class="sub" role="status">{{ status() }}</p> }
        </form>
      }
      @if (kind()) {
        <div sheet-foot class="actions">
          <button type="button" class="link" [disabled]="sending()" (click)="close()">Cancel</button>
          <button type="submit" form="iqra-feedback" class="send"
            [disabled]="sending() || !endpoint() || !message().trim() || !email()">
            {{ sending() ? 'Sending...' : kind() === 'bug' ? 'Send report' : 'Send suggestion' }}
          </button>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; padding: 5px 0; border-top: 1px solid var(--line); }
    .row:first-child { border-top: 0; }
    .sub { margin: 4px 0 0; color: var(--muted); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
    form .sub { margin-block: 10px; }
    a, .link { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
    a { text-underline-offset: 2px; }
    .link { padding: 0 4px; border: 0; background: none; }
    .legal, .feedback-links { justify-content: flex-start; }
    label { display: block; margin-bottom: 6px; font-weight: 600; }
    textarea { display: block; width: 100%; min-height: 104px; padding: 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 16px/1.45 var(--ui); resize: vertical; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; width: 100%; }
    .send { min-height: 44px; padding: 0 14px; border: 0; border-radius: var(--radius-control); background: var(--accent); color: var(--accent-fg); font-weight: 600; }
    button:disabled { opacity: .55; cursor: default; }
  `,
})
export class AboutSection {
  protected readonly updates = inject(UpdateNotice);
  private readonly auth = inject(AuthApi);
  private readonly toast = inject(ToastService);
  protected readonly version = APP_VERSION;
  protected readonly androidRelease = ANDROID_RELEASE;
  protected readonly site = SITE;
  protected readonly source = REPO;
  protected readonly changelog = REPO + '/blob/main/CHANGELOG.md';
  protected readonly platform = isNativeApp() ? 'Android' : 'Web';
  protected readonly email = computed(() => this.auth.profile()?.email ?? '');
  protected readonly kind = signal<FeedbackKind | null>(null);
  protected readonly title = computed(() => this.kind() === 'bug' ? 'Report a problem' : 'Suggest an improvement');
  protected readonly message = signal('');
  protected readonly status = signal('');
  protected readonly endpoint = signal<string | null>(null);
  protected readonly sending = signal(false);
  private requestId = 0;

  protected open(kind: FeedbackKind): void {
    this.kind.set(kind);
    this.message.set('');
    this.endpoint.set(null);
    this.status.set('Connecting...');
    void this.loadEndpoint(++this.requestId);
  }

  protected close(): void {
    if (this.sending()) return;
    this.requestId++;
    this.kind.set(null);
  }

  private async loadEndpoint(id: number): Promise<void> {
    try {
      const res = await fetch(new URL('feedback-config.json', document.baseURI), {
        cache: 'no-cache', signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error('Feedback configuration unavailable.');
      const config = await res.json() as { endpoint?: string };
      const endpoint = new URL(config.endpoint ?? '');
      if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('Invalid endpoint.');
      if (id !== this.requestId) return;
      this.endpoint.set(endpoint.href);
      this.status.set('');
    } catch {
      if (id === this.requestId) this.status.set('Feedback is currently unavailable.');
    }
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const kind = this.kind();
    const message = this.message().trim();
    const endpoint = this.endpoint();
    const email = this.email();
    if (!kind || !message || message.length > 2000 || !endpoint || !email || this.sending()) return;
    this.sending.set(true);
    this.status.set('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, message, email, version: APP_VERSION, platform: this.platform, language: navigator.language }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 429) {
        this.status.set('Too many submissions. Wait a minute and try again.');
        return;
      }
      if (!response.ok) throw new Error('Feedback could not be sent.');
      this.kind.set(null);
      this.message.set('');
      this.toast.show(kind === 'bug' ? 'Report sent. Thank you.' : 'Suggestion sent. Thank you.');
    } catch {
      this.status.set('Could not send feedback. Please try again.');
    } finally {
      this.sending.set(false);
    }
  }
}
