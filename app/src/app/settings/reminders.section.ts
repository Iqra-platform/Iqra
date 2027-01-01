import { appLanguage, translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import type { ReminderSettings } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { ReminderService } from '../reminders/reminder.service';
import { ReviewReminderService } from '../reminders/review-reminder.service';
import { REMINDER_DEFAULTS } from '../reminders/schedule';
import { SheetComponent } from '../ui/sheet.component';
import { icon, type IconName } from '../ui/icons';
import { describeCalendarError } from '../reminders/calendar-errors';
import { SETTINGS_COPY } from './settings-copy';

const DEBOUNCE_MS = 600;
type Day = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Reading and review reminders: one card each with its switch. On: the way to remind (Android:
 * phone and/or Google Calendar), the days as circles and the time.
 */
@Component({
  selector: 'iqra-reminders-section',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (service.needsPermission()) {
      <div class="notice" role="alert">
        <p class="grow err" data-testid="needs-permission">{{ c.needsPermission }}</p>
        <button type="button" class="btn" data-testid="reconnect" [disabled]="connecting()" (click)="reconnect()">{{ c.reconnect }}</button>
      </div>
    }

    <section class="card" aria-labelledby="reading-title">
      <label class="switch-row">
        <span class="lead-icon" aria-hidden="true" [innerHTML]="svg('bell', 18)"></span>
        <span class="grow">
          <span class="title" id="reading-title">{{ readingTitle }}</span>
          <span class="sub">{{ c.readingHint }}</span>
        </span>
        @if (!readingOn()) {
          <input type="checkbox" role="switch" data-testid="reminders-enable" [checked]="false" [disabled]="connecting()" (change)="turnOnReading($event)" />
        } @else if (service.phoneAvailable) {
          <input type="checkbox" role="switch" data-testid="reading-switch" [checked]="true" (change)="toggleReading($event)" />
        } @else {
          <input type="checkbox" role="switch" data-testid="reminders-switch" [checked]="enabled()" [disabled]="connecting()" (change)="toggle($event)" />
        }
      </label>

      @if (readingOn()) {
        @if (!service.phoneAvailable) { <p class="sub note">{{ c.calendarNote }}</p> }
        @if (service.phoneAvailable) {
          <p class="label" id="reminder-how">{{ c.how }}</p>
          <div class="methods" role="group" aria-labelledby="reminder-how">
            <label class="method">
              <input type="checkbox" data-testid="phone-switch" [checked]="phoneOn()" (change)="togglePhone($event)" />
              <span class="method-icon" aria-hidden="true" [innerHTML]="svg('bell', 18)"></span>
              <span>{{ c.phoneChip }}</span>
            </label>
            <label class="method">
              <input type="checkbox" data-testid="reminders-switch" [checked]="enabled()" [disabled]="connecting()" (change)="toggle($event)" />
              <span class="method-icon" aria-hidden="true" [innerHTML]="svg('calendar', 18)"></span>
              <span>{{ c.calendarLabel }}</span>
            </label>
          </div>
          @if (enabled()) { <p class="sub note">{{ c.calendarNote }}</p> }
          @if (service.phoneNeedsPermission() && phoneOn()) {
            <p class="sub err" role="alert" data-testid="phone-needs-permission">{{ c.phoneNeedsPermission }}</p>
          }
        }

        <p class="label" id="reading-days">{{ c.days }}</p>
        <div class="days" role="group" aria-labelledby="reading-days">
          @for (d of dayOrder(); track d) {
            <button type="button" class="day" data-testid="reminder-day" [attr.aria-label]="c.dayLong[d]" [attr.aria-pressed]="view().days.includes(d)" (click)="toggleDay(d)">{{ c.dayShort[d] }}</button>
          }
        </div>

        <label class="time-row">
          <span class="label">{{ c.time }}</span>
          <span class="timebox">
            <span data-testid="reminder-time-text">{{ timeText(view().time) }}</span>
            <span class="chev" aria-hidden="true" [innerHTML]="svg('chevD', 16)"></span>
            <input type="time" data-testid="reminder-time" [value]="view().time" (click)="openPicker($event)" (change)="setTime($event)" />
          </span>
        </label>
      }
    </section>

    @if (connecting()) {
      <p class="sub status" role="status">{{ c.connecting }}</p>
    }
    @if (message(); as m) {
      <p class="sub err" role="alert" data-testid="reminders-message">{{ m }}</p>
      @if (detail(); as d) {
        <p class="sub detail" data-testid="reminders-detail" dir="ltr">{{ d }}</p>
      }
    }

    <section class="card" aria-labelledby="review-reminders-title">
      <label class="switch-row">
        <span class="lead-icon" aria-hidden="true" [innerHTML]="svg('cards', 18)"></span>
        <span class="grow">
          <span class="title" id="review-reminders-title">{{ reviewTitle }}</span>
          <span class="sub">{{ c.reviewHint }}</span>
        </span>
        <input type="checkbox" role="switch" data-testid="review-switch" [checked]="review.on()" [disabled]="reviewBusy()" (change)="toggleReview($event)" />
      </label>
      @if (reviewDenied() || review.permissionNeeded()) {
        <p class="sub err" role="alert">{{ c.phoneNeedsPermission }}</p>
      }
      @if (reviewMessage(); as m) {
        <p class="sub err" role="alert" data-testid="review-message">{{ m }}</p>
      }
      @if (review.on()) {
        @if (service.phoneAvailable) {
          <p class="label" id="review-how">{{ c.how }}</p>
          <div class="methods" role="group" aria-labelledby="review-how">
            <label class="method">
              <input type="checkbox" data-testid="review-phone" [checked]="review.schedule().enabled" [disabled]="reviewBusy()" (change)="toggleReviewPhone($event)" />
              <span class="method-icon" aria-hidden="true" [innerHTML]="svg('bell', 18)"></span>
              <span>{{ c.phoneChip }}</span>
            </label>
            <label class="method">
              <input type="checkbox" data-testid="review-calendar" [checked]="review.schedule().calendar" [disabled]="reviewBusy()" (change)="toggleReviewCalendar($event)" />
              <span class="method-icon" aria-hidden="true" [innerHTML]="svg('calendar', 18)"></span>
              <span>{{ c.calendarLabel }}</span>
            </label>
          </div>
        }
        @if (review.schedule().calendar) { <p class="sub note">{{ c.calendarNote }}</p> }
        @if (review.calendarNeedsPermission()) {
          <div class="notice inline" role="alert">
            <p class="grow err">{{ c.needsPermission }}</p>
            <button type="button" class="btn" data-testid="review-reconnect" [disabled]="reviewBusy()" (click)="reconnectReview()">{{ c.reconnect }}</button>
          </div>
        }
        <p class="label" id="review-days">{{ c.days }}</p>
        <div class="days" role="group" aria-labelledby="review-days">
          @for (d of dayOrder(); track d) {
            <button type="button" class="day" data-testid="review-day" [attr.aria-label]="c.dayLong[d]" [attr.aria-pressed]="review.schedule().days.includes(d)" (click)="toggleReviewDay(d)">{{ c.dayShort[d] }}</button>
          }
        </div>
        <label class="time-row">
          <span class="label">{{ c.time }}</span>
          <span class="timebox">
            <span>{{ timeText(review.schedule().time) }}</span>
            <span class="chev" aria-hidden="true" [innerHTML]="svg('chevD', 16)"></span>
            <input type="time" data-testid="review-time" [value]="review.schedule().time" (click)="openPicker($event)" (change)="setReviewTime($event)" />
          </span>
        </label>
      }
    </section>

    <f-sheet [open]="confirming()" [title]="c.confirmTitle" (closed)="closeConfirm()">
      <div sheet-foot class="foot-row">
        <button type="button" class="btn" data-testid="remove-no" (click)="turnOff(false)">{{ c.no }}</button>
        <span class="spacer"></span>
        <button type="button" class="btn danger" data-testid="remove-yes" (click)="turnOff(true)">{{ c.yes }}</button>
      </div>
    </f-sheet>
  `,
  styles: `
    :host { display: block; }
    .grow { flex: 1; min-width: 0; }
    .sub { display: block; margin: 0; color: var(--muted); font-size: 13px; }
    .err { color: var(--danger); }
    .status { margin: 12px 4px 0; font-size: 14px; }
    .detail { margin-top: 4px; }
    .notice { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; padding: 12px 14px;
      border: 1px solid var(--danger); border-radius: 14px; }
    .notice p { margin: 0; font-size: 14px; }
    .notice.inline { margin: 12px 0 0; }
    .card { margin-top: 16px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-sm); }
    .card:first-child { margin-top: 0; }
    .switch-row { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; }
    .title { display: block; font: 600 16px var(--ui); }
    .lead-icon { display: grid; place-items: center; width: 34px; height: 34px; flex: none; border-radius: 10px;
      background: var(--accent-soft); color: var(--accent); }
    .label { display: block; margin: 16px 0 8px; color: var(--muted); font-size: 13px; font-weight: 600; }
    .methods { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .method { position: relative; display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 8px 12px;
      border: 1.5px solid var(--line); border-radius: 12px; background: var(--surface); font-size: 14px; cursor: pointer; }
    .method input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .method:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); font-weight: 600; }
    .method:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
    .method:has(input:disabled) { opacity: .55; }
    .method-icon { display: flex; flex: none; color: var(--accent); }
    .note { margin-top: 8px; }
    .days { display: flex; justify-content: space-between; gap: 6px; max-width: 380px; }
    .day { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%;
      background: var(--surface-2); color: var(--muted); font: 600 13px var(--ui); cursor: pointer; }
    .day[aria-pressed='true'] { background: var(--accent); color: var(--accent-fg); }
    .time-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; }
    .time-row .label { margin: 0; }
    /* The shown time and its chevron sit together; the real time input covers the box, invisible, and opens the picker. */
    .timebox { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 10px 0 14px;
      border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface-2); color: var(--fg);
      font: 600 17px var(--ui); cursor: pointer; }
    .timebox .chev { display: flex; color: var(--muted); }
    .timebox input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; cursor: pointer; }
    .timebox:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
    .btn { min-height: 44px; min-width: 44px; padding: 0 16px; border: 1px solid var(--line); border-radius: var(--radius-control);
      background: var(--surface); color: var(--fg); font: 600 14px var(--ui); cursor: pointer; }
    .btn:disabled { opacity: .55; cursor: default; }
    .btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .btn.danger { background: var(--danger); border-color: var(--danger); color: var(--accent-fg); }
    button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .foot-row { display: flex; align-items: center; gap: 8px; width: 100%; }
    .spacer { flex: 1; }
  `,
})
export class RemindersSection implements OnDestroy {
  protected readonly service = inject(ReminderService);
  protected readonly review = inject(ReviewReminderService);
  private readonly settings = inject(SettingsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly icons = new Map<string, SafeHtml>();

  protected readonly c = SETTINGS_COPY.reminders;
  protected readonly readingTitle = translate('Reading reminders', 'التذكير بالقراءة');
  protected readonly reviewTitle = translate('Review reminders', 'التذكير بالمراجعة');
  protected readonly reviewBusy = signal(false);
  protected readonly reviewDenied = signal(false);
  /** The Android master switch asked to turn everything off, so phone reminders go too. */
  private offAll = false;

  private readonly timeFormat = new Intl.DateTimeFormat(appLanguage, { hour: 'numeric', minute: '2-digit' });

  /** "21:30" as the reader's clock shows it, e.g. 9:30 PM. */
  protected timeText(time: string): string {
    const [h, m] = time.split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? this.timeFormat.format(new Date(2000, 0, 1, h, m)) : time;
  }

  /** Desktop browsers only focus a time field on click; open its picker as phones do. */
  protected openPicker(event: Event): void {
    try {
      (event.target as HTMLInputElement).showPicker?.();
    } catch {
      // Not allowed here (e.g. already open); the field still takes typing.
    }
  }

  protected svg(name: IconName, size: number): SafeHtml {
    const key = `${name}:${size}`;
    let html = this.icons.get(key);
    if (!html) {
      html = this.sanitizer.bypassSecurityTrustHtml(icon(name, size));
      this.icons.set(key, html);
    }
    return html;
  }

  protected readonly reviewMessage = signal<string | null>(null);

  /** The review master switch: on starts phone notifications on Android and Google Calendar on the web; off stops both. */
  protected async toggleReview(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    this.reviewDenied.set(false);
    this.reviewMessage.set(null);
    if (!input.checked) {
      this.review.update({ enabled: false });
      if (this.review.schedule().calendar) await this.review.disableCalendar();
      return;
    }
    if (this.service.phoneAvailable) await this.reviewPhoneOn();
    else await this.reviewCalendarOn();
    input.checked = this.review.on();
  }

  protected async toggleReviewPhone(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    this.reviewDenied.set(false);
    if (input.checked) await this.reviewPhoneOn();
    else this.review.update({ enabled: false });
    input.checked = this.review.schedule().enabled;
  }

  protected async toggleReviewCalendar(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    this.reviewMessage.set(null);
    if (input.checked) await this.reviewCalendarOn();
    else await this.review.disableCalendar();
    input.checked = this.review.schedule().calendar;
  }

  protected reconnectReview(): Promise<void> {
    this.reviewMessage.set(null);
    return this.reviewCalendarOn();
  }

  private async reviewPhoneOn(): Promise<void> {
    this.reviewBusy.set(true);
    try {
      if (!(await this.review.enable())) this.reviewDenied.set(true);
    } catch {
      this.reviewDenied.set(true);
    } finally {
      this.reviewBusy.set(false);
    }
  }

  private async reviewCalendarOn(): Promise<void> {
    this.reviewBusy.set(true);
    try {
      if ((await this.review.enableCalendar()) === 'denied') this.reviewMessage.set(this.c.denied);
    } catch (e) {
      const problem = describeCalendarError(e);
      console.warn('Google Calendar request failed', problem.status, problem.reason, e);
      this.reviewMessage.set(problem.message);
    } finally {
      this.reviewBusy.set(false);
    }
  }

  protected setReviewTime(event: Event): void {
    const time = (event.target as HTMLInputElement).value;
    if (time) this.review.update({ time });
  }

  protected toggleReviewDay(day: Day): void {
    const days = this.review.schedule().days;
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    if (next.length) this.review.update({ days: next });
  }
  protected readonly connecting = signal(false);
  protected readonly confirming = signal(false);
  protected readonly message = signal<string | null>(null);
  /** Google's status and reason for the message above, e.g. `403 accessNotConfigured`. */
  protected readonly detail = signal<string | null>(null);

  /** Edits made in the last 600 ms, shown at once and saved together. */
  private readonly pending = signal<Partial<ReminderSettings>>({});
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly merged = computed(() => ({ ...(this.settings.settings().reminders ?? {}), ...this.pending() }));
  protected readonly enabled = computed(() => this.merged().enabled === true);
  protected readonly phoneOn = computed(() => this.service.phoneAvailable && this.merged().phone === true);
  protected readonly readingOn = computed(() => this.enabled() || this.phoneOn());
  protected readonly view = computed(() => {
    const r = this.merged();
    return {
      days: r.days ?? REMINDER_DEFAULTS.days,
      time: r.time ?? REMINDER_DEFAULTS.time,
    };
  });

  protected readonly dayOrder = computed(() => {
    const start = this.settings.settings().weekStartsOn;
    return Array.from({ length: 7 }, (_, i) => ((start + i) % 7) as Day);
  });

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  /** The reading switch while off: phone notifications on Android, Google Calendar on the web. */
  protected async turnOnReading(event: Event): Promise<void> {
    const box = event.target as HTMLInputElement;
    this.clearMessage();
    const on = this.service.phoneAvailable ? await this.enablePhone() : await this.enableCalendar();
    if (!on) box.checked = false;
  }

  /** The Android master switch. Off turns off both ways; Google Calendar first asks about its events. */
  protected async toggleReading(event: Event): Promise<void> {
    const box = event.target as HTMLInputElement;
    this.clearMessage();
    if (box.checked) return;
    if (this.enabled()) {
      box.checked = true; // stays on until the owner answers the question
      this.offAll = true;
      this.confirming.set(true);
      return;
    }
    await this.flush();
    await this.service.disablePhone();
  }

  /** Google Calendar: the web master switch, or its choice on Android. */
  protected async toggle(event: Event): Promise<void> {
    const box = event.target as HTMLInputElement;
    this.clearMessage();
    if (!box.checked) {
      box.checked = true; // stays on until the owner answers the question
      this.confirming.set(true);
      return;
    }
    box.checked = await this.enableCalendar();
  }

  protected async togglePhone(event: Event): Promise<void> {
    const box = event.target as HTMLInputElement;
    this.clearMessage();
    if (!box.checked) {
      await this.flush();
      await this.service.disablePhone();
      return;
    }
    box.checked = await this.enablePhone();
  }

  protected closeConfirm(): void {
    this.offAll = false;
    this.confirming.set(false);
  }

  private async enableCalendar(): Promise<boolean> {
    this.connecting.set(true);
    try {
      const result = await this.service.enable();
      if (result === 'denied') this.message.set(this.c.denied);
      return result === 'ok';
    } catch (e) {
      this.report(e);
      return false;
    } finally {
      this.connecting.set(false);
    }
  }

  private async enablePhone(): Promise<boolean> {
    try {
      if ((await this.service.enablePhone()) === 'ok') return true;
    } catch (e) {
      console.warn('Phone reminders could not be switched on', e);
    }
    this.message.set(this.c.phoneDenied);
    return false;
  }

  protected async turnOff(removeEvents: boolean): Promise<void> {
    const all = this.offAll;
    this.closeConfirm();
    await this.flush();
    await this.service.disable({ removeEvents });
    if (all && this.phoneOn()) await this.service.disablePhone();
  }

  protected toggleDay(day: Day): void {
    const days = this.view().days;
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
    this.change({ days: next.sort((a, b) => a - b) });
  }

  protected setTime(event: Event): void {
    const time = (event.target as HTMLInputElement).value;
    if (time) this.change({ time });
  }

  protected async reconnect(): Promise<void> {
    this.clearMessage();
    this.connecting.set(true);
    try {
      if ((await this.service.reconnect()) === 'denied') this.message.set(this.c.denied);
    } catch (e) {
      this.report(e);
    } finally {
      this.connecting.set(false);
    }
  }

  /** Shows the edit now; saves and rebuilds the calendar once edits have paused for 600 ms. */
  private change(patch: Partial<ReminderSettings>): void {
    this.pending.update((p) => ({ ...p, ...patch }));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush().then(() => this.rebuild()), DEBOUNCE_MS);
  }

  private async flush(): Promise<void> {
    clearTimeout(this.timer);
    const patch = this.pending();
    if (!Object.keys(patch).length) return;
    await this.service.save(patch);
    this.pending.update((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !(k in patch) || (p as Record<string, unknown>)[k] !== (patch as Record<string, unknown>)[k])));
  }

  private async rebuild(): Promise<void> {
    if (Object.keys(this.pending()).length) return; // a newer edit has its own timer
    try {
      await this.service.rebuild();
    } catch (e) {
      this.report(e);
    }
  }

  private clearMessage(): void {
    this.message.set(null);
    this.detail.set(null);
  }

  /** Shows what went wrong with Google Calendar, with Google's status and reason, and logs it. */
  private report(e: unknown): void {
    const problem = describeCalendarError(e);
    console.warn('Google Calendar request failed', problem.status, problem.reason, e);
    this.message.set(problem.message);
    this.detail.set([problem.status, problem.reason].filter(Boolean).join(' ') || null);
  }
}
