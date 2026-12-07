import { translate } from '../core/app-language';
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
 * Reading and review reminders. Off: a short invitation with one button. On: one card with the
 * way to remind (Android: phone and/or Google Calendar), the days as circles and the time.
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

    @if (!readingOn()) {
      <section class="hero" aria-labelledby="reading-hero-title">
        <span class="badge" aria-hidden="true" [innerHTML]="svg('bell', 40)"></span>
        <h3 id="reading-hero-title">{{ c.heroTitle }}</h3>
        <p>{{ c.heroBody }}</p>
        <button type="button" class="btn primary wide" data-testid="reminders-enable" [disabled]="connecting()" (click)="turnOnReading()">{{ c.heroAction }}</button>
        @if (!service.phoneAvailable) { <p class="sub hero-note">{{ c.calendarNote }}</p> }
      </section>
    } @else {
      <section class="card" aria-labelledby="reading-title">
        <label class="switch-row">
          <span class="grow">
            <span class="title" id="reading-title">{{ readingTitle }}</span>
            @if (!service.phoneAvailable) { <span class="sub">{{ c.calendarNote }}</span> }
          </span>
          @if (service.phoneAvailable) {
            <input type="checkbox" role="switch" data-testid="reading-switch" [checked]="true" (change)="toggleReading($event)" />
          } @else {
            <input type="checkbox" role="switch" data-testid="reminders-switch" [checked]="enabled()" [disabled]="connecting()" (change)="toggle($event)" />
          }
        </label>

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
          <input type="time" class="timebox" data-testid="reminder-time" [value]="view().time" (change)="setTime($event)" />
        </label>
      </section>
    }

    @if (connecting()) {
      <p class="sub status" role="status">{{ c.connecting }}</p>
    }
    @if (message(); as m) {
      <p class="sub err" role="alert" data-testid="reminders-message">{{ m }}</p>
      @if (detail(); as d) {
        <p class="sub detail" data-testid="reminders-detail" dir="ltr">{{ d }}</p>
      }
    }

    @if (service.phoneAvailable) {
      <section class="card" aria-labelledby="review-reminders-title">
        <label class="switch-row">
          <span class="lead-icon" aria-hidden="true" [innerHTML]="svg('cards', 18)"></span>
          <span class="grow">
            <span class="title" id="review-reminders-title">{{ reviewTitle }}</span>
            <span class="sub">{{ c.reviewHint }}</span>
          </span>
          <input type="checkbox" role="switch" data-testid="review-switch" [checked]="review.schedule().enabled" [disabled]="reviewBusy()" (change)="toggleReview($event)" />
        </label>
        @if (reviewDenied() || review.permissionNeeded()) {
          <p class="sub err" role="alert">{{ c.phoneNeedsPermission }}</p>
        }
        @if (review.schedule().enabled) {
          <p class="label" id="review-days">{{ c.days }}</p>
          <div class="days" role="group" aria-labelledby="review-days">
            @for (d of dayOrder(); track d) {
              <button type="button" class="day" data-testid="review-day" [attr.aria-label]="c.dayLong[d]" [attr.aria-pressed]="review.schedule().days.includes(d)" (click)="toggleReviewDay(d)">{{ c.dayShort[d] }}</button>
            }
          </div>
          <label class="time-row">
            <span class="label">{{ c.time }}</span>
            <input type="time" class="timebox" data-testid="review-time" [value]="review.schedule().time" (change)="setReviewTime($event)" />
          </label>
        }
      </section>
    }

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
    .hero { padding: 24px 12px 8px; text-align: center; }
    .badge { display: grid; place-items: center; width: 84px; height: 84px; margin: 0 auto 14px;
      border-radius: 26px; background: var(--accent-soft); color: var(--accent); }
    .hero h3 { margin: 0 0 6px; font: 600 19px var(--ui); }
    .hero p { max-width: 34ch; margin: 0 auto 18px; color: var(--muted); font-size: 14px; line-height: 1.7; }
    .hero .hero-note { margin: 10px auto 0; font-size: 13px; }
    .card { margin-top: 16px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); }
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
    .timebox { min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control);
      background: var(--surface-2); color: var(--fg); font: 600 17px var(--ui); }
    .btn { min-height: 44px; min-width: 44px; padding: 0 16px; border: 1px solid var(--line); border-radius: var(--radius-control);
      background: var(--surface); color: var(--fg); font: 600 14px var(--ui); cursor: pointer; }
    .btn:disabled { opacity: .55; cursor: default; }
    .btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .btn.wide { width: 100%; max-width: 360px; min-height: 48px; font-size: 15px; }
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

  protected svg(name: IconName, size: number): SafeHtml {
    const key = `${name}:${size}`;
    let html = this.icons.get(key);
    if (!html) {
      html = this.sanitizer.bypassSecurityTrustHtml(icon(name, size));
      this.icons.set(key, html);
    }
    return html;
  }

  protected async toggleReview(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    this.reviewDenied.set(false);
    if (!input.checked) {
      this.review.update({ enabled: false });
      return;
    }
    this.reviewBusy.set(true);
    try {
      if (await this.review.enable()) return;
      this.reviewDenied.set(true);
    } catch {
      this.reviewDenied.set(true);
    } finally {
      input.checked = this.review.schedule().enabled;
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

  /** The invitation's button: phone notifications on Android, Google Calendar on the web. */
  protected async turnOnReading(): Promise<void> {
    this.clearMessage();
    if (this.service.phoneAvailable) await this.enablePhone();
    else await this.enableCalendar();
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
