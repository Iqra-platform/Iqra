import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { appLanguage, translate as t } from '../core/app-language';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import {
  Communication, CommunicationHttpError, codePointCount, normalizedText, supportDraftKey, validParagraph, validSubject,
  type Diagnostics, type Ticket, type TicketDetail, type TicketKind, type TicketStatus,
} from './communication';
import { supportDiagnostics } from './diagnostics';

const statuses: Record<TicketStatus, string> = {
  new: t('New', 'جديد'), in_review: t('In review', 'قيد المراجعة'),
  needs_details: t('Needs details', 'نحتاج تفاصيل'), closed: t('Closed', 'مغلق'),
};

const draftKey = supportDraftKey;
const retryWindow = 7 * 24 * 60 * 60 * 1000;
type Draft = { kind: TicketKind; subject: string; body: string; steps: string; pending?: Pending };
type Pending = { key: string; at: number; diagnostics?: Diagnostics };
const emptyDraft: Draft = { kind: 'idea', subject: '', body: '', steps: '' };

@Component({
  selector: 'iqra-contact-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './communication.css',
  template: `
    <section class="page" aria-labelledby="contact-title">
      <a class="back" routerLink="/settings">{{ t('Back to settings', 'الرجوع إلى الإعدادات') }}</a>
      <h1 id="contact-title">{{ t('Contact us', 'تواصل معنا') }}</h1>
      @if (api.connectionRequired()) {
        <p class="status" role="status">{{ api.connecting() ? t('Connecting…', 'جاري الاتصال…') :
          t('Connect to send messages and view replies.', 'اتصل عشان تبعت الرسائل وتشوف الردود.') }}</p>
        @if (!api.connecting()) {
          <button class="plain" type="button" (click)="api.connect()">{{ t('Retry', 'حاول تاني') }}</button>
          @if (api.accessHelpUrl; as url) {
            <a [href]="url" target="_blank" rel="noopener">{{ t('Open secure sign-in', 'افتح تسجيل الدخول الآمن') }}</a>
          }
        }
      } @else {
      <div class="tabs" role="group" [attr.aria-label]="t('Contact options', 'خيارات التواصل')">
        <button type="button" [attr.aria-pressed]="mode() === 'compose'" (click)="mode.set('compose')">{{ t('New message', 'رسالة جديدة') }}</button>
        <button type="button" [attr.aria-pressed]="mode() === 'requests'" (click)="loadRequests()">{{ t('My requests', 'طلباتي') }}</button>
      </div>
      @if (error()) { <p class="status error" role="alert">{{ error() }}</p> }
      @if (notice()) { <p class="status" role="status">{{ notice() }}</p> }
      @if (mode() === 'compose') {
        <form class="card padded stack" (submit)="$event.preventDefault(); send()">
          <div class="tabs" role="group" [attr.aria-label]="t('Message type', 'نوع الرسالة')">
            <button type="button" [disabled]="locked()" [attr.aria-pressed]="draft().kind === 'idea'" (click)="setKind('idea')">{{ t('Feature idea', 'اقتراح ميزة') }}</button>
            <button type="button" [disabled]="locked()" [attr.aria-pressed]="draft().kind === 'bug'" (click)="setKind('bug')">{{ t('Report a bug', 'بلاغ مشكلة') }}</button>
          </div>
          <label>{{ t('Subject', 'العنوان') }}
            <input dir="auto" required [value]="draft().subject" (input)="field('subject', $event)" [readOnly]="locked()"
              aria-describedby="subject-count" [attr.aria-invalid]="subjectLength() > 80" />
          </label>
          <small id="subject-count" [class.error]="subjectLength() > 80">{{ subjectLength() }} / 80</small>
          <label>{{ draft().kind === 'bug' ? t('What happened?', 'إيه اللي حصل؟') : t('What would you like?', 'إيه اللي تحب نضيفه؟') }}
            <textarea dir="auto" required rows="4" [value]="draft().body" (input)="field('body', $event)" [readOnly]="locked()"></textarea>
          </label>
          <small [class.error]="bodyLength() > 2000">{{ bodyLength() }} / 2000</small>
          @if (draft().kind === 'bug') {
            <label>{{ t('Steps to reproduce (optional)', 'خطوات تكرار المشكلة (اختياري)') }}
              <textarea dir="auto" rows="2" [value]="draft().steps" (input)="field('steps', $event)" [readOnly]="locked()"></textarea>
            </label>
            <small [class.error]="stepsLength() > 1000">{{ stepsLength() }} / 1000</small>
            <p class="summary">
              {{ t('Your report includes the Iqra version, device type and OS version.', 'البلاغ بيبعت إصدار اقرأ ونوع الجهاز وإصدار النظام تلقائيًا.') }}
              @if (outgoingDiagnostics(); as outgoing) { <bdi>{{ describe(outgoing) }}</bdi> }
            </p>
          }
          <small>{{ t('Leave out passwords, book text and private notes.', 'ما تبعتش كلمات مرور أو نصوص الكتب أو ملاحظاتك الخاصة.') }}</small>
          @if (draft().pending) {
            <small>{{ t('Retry this same draft to confirm whether it was received.', 'جرّب إرسال نفس المسودة للتأكد من وصولها.') }}</small>
            @if (retryExpired()) {
              <label><input type="checkbox" (change)="verified($event)" /> {{ t('I checked My requests for this message', 'راجعت طلباتي للتأكد من وصول الرسالة') }}</label>
              <button type="button" class="plain" [disabled]="!checkedRequests()" (click)="startNewDraft()">{{ t('Start a new draft', 'ابدأ مسودة جديدة') }}</button>
            }
          }
          <button type="submit" class="primary" [disabled]="!ready() || busy() || retryExpired()">
            {{ draft().pending ? t('Retry submission', 'إعادة محاولة الإرسال') : t('Send message', 'إرسال الرسالة') }}
          </button>
        </form>
      } @else if (detail(); as ticket) {
        <section class="card padded stack">
          <button class="plain" type="button" (click)="loadRequests()">{{ t('Back to requests', 'الرجوع لطلباتي') }}</button>
          <p class="muted"><bdi>#{{ ticket.reference }}</bdi> · {{ statuses[ticket.status] }}</p>
          <h2 dir="auto">{{ ticket.subject }}</h2>
          @for (message of ticket.messages; track message.id) {
            <div class="message">
              <small>{{ message.authorKind === 'staff' ? t('Iqra support', 'دعم اقرأ') : t('You', 'أنت') }} · {{ date(message.createdAt) }}</small>
              <p dir="auto">{{ message.body }}</p>
            </div>
          }
          @if (ticket.status === 'needs_details') {
            <label>{{ t('Add details', 'أضف تفاصيل') }}
              <textarea rows="3" dir="auto" [value]="reply()" [readOnly]="busy() || !!replyAttempt" (input)="reply.set(value($event))"></textarea>
            </label>
            <button class="primary" type="button" [disabled]="busy() || !replyReady()" (click)="sendReply()">{{ t('Send details', 'إرسال التفاصيل') }}</button>
          }
        </section>
      } @else {
        @if (loading()) { <p role="status">{{ t('Loading requests…', 'جاري تحميل الطلبات…') }}</p> }
        @if (!loading() && !error() && !tickets().length) { <p class="padded card muted">{{ t('You haven’t sent any requests yet.', 'لسه ما بعتّش أي طلبات.') }}</p> }
        @if (tickets().length) {
          <div class="card">
            @for (ticket of tickets(); track ticket.id) {
              <button class="row" type="button" (click)="open(ticket.id)">
                <small><bdi>#{{ ticket.reference }}</bdi> · {{ statuses[ticket.status] }}</small>
                <strong dir="auto">{{ ticket.subject }}</strong>
              </button>
            }
          </div>
        }
        @if (cursor()) { <button class="plain" type="button" [disabled]="loading()" (click)="loadRequests(true)">{{ t('More requests', 'طلبات أقدم') }}</button> }
        @if (error() && !tickets().length) { <button class="plain" type="button" (click)="loadRequests()">{{ t('Retry', 'حاول تاني') }}</button> }
      }
      }
    </section>
  `,
})
export class ContactPage {
  protected readonly api = inject(Communication);
  private readonly route = inject(ActivatedRoute);
  private owner: string | null = null;
  private viewRequest = 0;
  protected readonly t = t;
  protected readonly statuses = statuses;
  protected readonly mode = signal<'compose' | 'requests'>('compose');
  protected readonly draft = signal<Draft>(emptyDraft);
  protected readonly diagnostics = signal<Diagnostics | null>(null);
  protected readonly outgoingDiagnostics = computed(() => this.draft().pending?.diagnostics ?? this.diagnostics());
  protected readonly subjectLength = computed(() => codePointCount(this.draft().subject));
  protected readonly bodyLength = computed(() => codePointCount(this.draft().body));
  protected readonly stepsLength = computed(() => codePointCount(this.draft().steps));
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly loading = signal(false);
  protected readonly tickets = signal<Ticket[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly detail = signal<TicketDetail | null>(null);
  protected readonly reply = signal('');
  protected replyAttempt?: { key: string; body: string; revision: number };
  protected readonly checkedRequests = signal(false);
  protected retryExpired(): boolean {
    const pending = this.draft().pending;
    return !!pending && Date.now() - pending.at >= retryWindow;
  }

  protected verified(event: Event): void {
    this.checkedRequests.set((event.target as HTMLInputElement).checked);
  }

  protected startNewDraft(): void {
    if (!this.checkedRequests() || !this.retryExpired()) return;
    this.save({ ...this.draft(), pending: undefined });
    this.checkedRequests.set(false);
  }

  protected readonly locked = computed(() => this.busy() || !!this.draft().pending);
  protected readonly ready = computed(() => {
    const { kind, subject, body, steps } = this.draft();
    return this.api.account() !== null && this.api.contact() && validSubject(subject) && this.bodyLength() > 0 &&
      validParagraph(body, 2000) && (kind === 'idea' || (!!this.outgoingDiagnostics() && validParagraph(steps, 1000)));
  });
  protected readonly replyReady = computed(() => !!normalizedText(this.reply()) && validParagraph(this.reply(), 2000));
  private readonly dateTime = new Intl.DateTimeFormat(appLanguage, { dateStyle: 'medium', timeStyle: 'short' });

  constructor() {
    effect(() => {
      const account = this.api.account();
      if (this.owner === account) return;
      this.owner = account;
      this.viewRequest++;
      this.busy.set(false);
      this.loading.set(false);
      this.tickets.set([]);
      this.cursor.set(null);
      this.detail.set(null);
      this.reply.set('');
      this.replyAttempt = undefined;
      this.error.set('');
      this.notice.set('');
      const stored = getDevicePref<{ account: string; draft: Draft } | null>(draftKey, null);
      this.draft.set(account && stored?.account === account ? stored.draft : emptyDraft);
      if (stored && !this.api.connectionRequired() && stored.account !== account) setDevicePref(draftKey, null);
      const ticket = this.route.snapshot.queryParamMap.get('ticket');
      if (account && ticket) void this.open(ticket);
    });
    void supportDiagnostics().then(diagnostics => this.diagnostics.set(diagnostics));
  }

  protected date(value: string): string {
    const time = new Date(value);
    return Number.isNaN(time.getTime()) ? '' : this.dateTime.format(time);
  }

  protected describe(d: Diagnostics): string {
    const unknown = t('Unknown', 'غير معروف');
    const types = { phone: t('Phone', 'هاتف'), tablet: t('Tablet', 'جهاز لوحي'), desktop: t('Desktop', 'كمبيوتر'), unknown };
    return ['Iqra ' + d.appVersion, types[d.deviceClass], (d.platform === 'android' ? 'Android' : d.platform === 'web' ? t('Web', 'الويب') : unknown) +
      ' ' + (d.osVersion === 'unknown' ? unknown : d.osVersion)].join(' · ');
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  private save(draft: Draft): void {
    this.draft.set(draft);
    const account = this.api.account();
    if (account) setDevicePref(draftKey, { account, draft });
  }

  protected setKind(kind: TicketKind): void {
    if (!this.locked()) this.save({ ...this.draft(), kind });
  }

  protected field(field: 'subject' | 'body' | 'steps', event: Event): void {
    if (!this.locked()) this.save({ ...this.draft(), [field]: this.value(event) });
  }

  private showError(error: unknown): string {
    if (error instanceof CommunicationHttpError) {
      if (error.status === 429) return error.retryAt ?
        t('Try again after ', 'جرّب بعد ') + this.date(error.retryAt.toISOString()) :
        t('Too many requests. Wait a moment and try again.', 'وصلت للحد. استنى شوية وحاول تاني.');
      if (error.status === 409) return t('This request changed. Open it again before trying.', 'الطلب اتغيّر. افتحه تاني قبل المحاولة.');
    }
    return t('The action could not be completed. Try again when you’re connected.', 'العملية ما كملتش. حاول تاني لما تكون متصل.');
  }

  protected async send(): Promise<void> {
    const account = this.api.account();
    if (!account || !this.ready() || this.busy()) return;
    const draft = this.draft();
    const diagnostics = draft.kind === 'bug' ? this.outgoingDiagnostics() ?? undefined : undefined;
    const pending = draft.pending ?? { key: crypto.randomUUID(), at: Date.now(), diagnostics };
    if (Date.now() - pending.at >= retryWindow) {
      this.error.set(t('Check My requests for this submission before starting a new message.',
        'راجع طلباتي للتأكد من وصول الرسالة قبل ما تبدأ رسالة جديدة.'));
      return;
    }
    this.save({ ...draft, pending });
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const result = await this.api.createTicket({
        kind: draft.kind, subject: normalizedText(draft.subject), body: normalizedText(draft.body),
        ...(draft.kind === 'bug' ? { steps: normalizedText(draft.steps), diagnostics: pending.diagnostics } : {}),
      }, pending.key);
      if (this.api.account() !== account) return;
      this.save(emptyDraft);
      this.notice.set(t('Message received. Reference #', 'رسالتك وصلت. رقم الطلب #') + result.reference);
      await this.loadRequests();
    } catch (error) {
      if (this.api.account() !== account) return;
      // A Gateway attempt cap can reject a retry before it reaches the receipt. Keep the original key then.
      if (!draft.pending && error instanceof CommunicationHttpError && [400, 413, 422, 429].includes(error.status)) {
        this.save({ ...draft, pending: undefined });
      }
      this.error.set(this.showError(error));
    } finally {
      if (this.api.account() === account) this.busy.set(false);
    }
  }

  protected async loadRequests(more = false): Promise<void> {
    const request = ++this.viewRequest;
    this.mode.set('requests');
    this.detail.set(null);
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.api.tickets(more ? this.cursor() ?? undefined : undefined);
      if (this.viewRequest !== request) return;
      const items = more ? [...this.tickets(), ...page.items] : page.items;
      this.tickets.set([...new Map(items.map(item => [item.id, item])).values()]);
      this.cursor.set(page.nextCursor);
    } catch (error) {
      if (this.viewRequest === request) this.error.set(this.showError(error));
    } finally {
      if (this.viewRequest === request) this.loading.set(false);
    }
  }

  protected async open(id: string, afterReply = false): Promise<void> {
    const request = ++this.viewRequest;
    this.mode.set('requests');
    this.loading.set(true);
    this.error.set('');
    try {
      const ticket = await this.api.ticket(id);
      if (this.viewRequest !== request) return;
      if (!afterReply && this.detail()?.id !== id) {
        this.reply.set('');
        this.replyAttempt = undefined;
      }
      this.detail.set(ticket);
    } catch (error) {
      if (this.viewRequest === request) this.error.set(this.showError(error));
    } finally {
      if (this.viewRequest === request) this.loading.set(false);
    }
  }

  protected async sendReply(): Promise<void> {
    const ticket = this.detail();
    const account = this.api.account();
    if (!ticket || this.busy() || !this.replyReady()) return;
    const { key, body, revision } = this.replyAttempt ??
      { key: crypto.randomUUID(), body: normalizedText(this.reply()), revision: ticket.revision };
    this.replyAttempt = { key, body, revision };
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.respond(ticket.id, { body, revision }, key);
      if (this.api.account() !== account || this.detail()?.id !== ticket.id) return;
      this.reply.set('');
      this.replyAttempt = undefined;
      await this.open(ticket.id, true);
    } catch (error) {
      if (this.api.account() !== account) return;
      if (error instanceof CommunicationHttpError && [400, 409, 413, 422, 429].includes(error.status)) this.replyAttempt = undefined;
      this.error.set(this.showError(error));
    } finally {
      if (this.api.account() === account) this.busy.set(false);
    }
  }
}
