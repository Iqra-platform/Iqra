import { DestroyRef, Injectable, Injector, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { translate } from '../core/app-language';
import { CLOCK } from '../core/clock';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { ReminderSettings } from '../core/models';
import { isNativeApp } from '../core/platform';
import { ReviewService } from '../review/review.service';
import { NOTIFIER, buildPhoneNotifications } from './phone-notifications';
import { REMINDER_DEFAULTS, reminderSlots } from './schedule';

const PREF = 'reviewReminder';
/** enabled: phone notifications (Android). calendar: events in the Iqra Google Calendar. */
type Schedule = Pick<ReminderSettings, 'enabled' | 'days' | 'time'> & { calendar?: boolean };

@Injectable({ providedIn: 'root' })
export class ReviewReminderService {
  private readonly clock = inject(CLOCK);
  private readonly review = inject(ReviewService);
  private readonly notifier = inject(NOTIFIER);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly settings = signal(getDevicePref<Schedule | undefined>(PREF, undefined));
  private updating = Promise.resolve();

  readonly schedule = computed(() => {
    const saved = this.settings();
    return {
      enabled: saved?.enabled === true,
      calendar: saved?.calendar === true,
      days: saved?.days ?? REMINDER_DEFAULTS.days,
      time: saved?.time ?? '19:00',
    };
  });
  /** On in any way: phone notifications or Google Calendar. */
  readonly on = computed(() => this.schedule().enabled || this.schedule().calendar);
  readonly permissionNeeded = signal(false);
  /** Google Calendar access has to be granted again before review events can be added. */
  readonly calendarNeedsPermission = signal(false);

  constructor() {
    const native = isNativeApp();
    const cards = this.review.items();
    const resumed = signal(0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') resumed.update((value) => value + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
    if (native) {
      void this.notifier.onReviewOpened?.(() => void this.router.navigateByUrl('/review'))
        .catch((error: unknown) => console.warn('Could not handle review notification taps', error));
    }
    effect(() => {
      if (!this.settings()) return;
      resumed();
      const schedule = this.schedule();
      const available = schedule.enabled || schedule.calendar ? cards() : [];
      if (!available) return;
      const firstDue = available.reduce((earliest, card) => Math.min(earliest, card.srs.due), Infinity);
      this.updating = this.updating.then(() => this.sync(schedule, firstDue, native))
        .catch((error: unknown) => console.warn('Could not schedule review reminders', error));
    });
  }

  async enable(): Promise<boolean> {
    if (!isNativeApp() || !(await this.notifier.permission(true))) return false;
    this.update({ enabled: true });
    return true;
  }

  /** User gesture: connects Google Calendar and adds review events to it. */
  async enableCalendar(): Promise<'ok' | 'denied' | 'cancelled'> {
    const result = await (await this.reminders()).connect();
    if (result === 'ok') {
      this.calendarNeedsPermission.set(false);
      this.update({ calendar: true });
    }
    return result;
  }

  /** Stops the calendar events and removes the upcoming ones. */
  async disableCalendar(): Promise<void> {
    this.update({ calendar: false });
    this.calendarNeedsPermission.set(false);
    await (await this.reminders()).clearReview();
  }

  update(patch: Partial<Schedule>): void {
    const next = { ...this.schedule(), ...patch };
    setDevicePref(PREF, next);
    this.settings.set(next);
  }

  private async reminders() {
    return this.injector.get((await import('./reminder.service')).ReminderService);
  }

  private slots(schedule: Schedule, firstDue: number): Date[] {
    return reminderSlots(new Date(this.clock.now()), schedule).filter((slot) => slot.valueOf() >= firstDue);
  }

  private async sync(schedule: Schedule, firstDue: number, native: boolean): Promise<void> {
    if (schedule.calendar) {
      try {
        const result = await (await this.reminders()).fillReview(this.slots(schedule, firstDue));
        this.calendarNeedsPermission.set(result === 'needs-permission');
      } catch (error) {
        console.warn('Could not add review reminders to the calendar', error);
      }
    }
    if (native) await this.syncPhone(schedule, firstDue);
  }

  private async syncPhone(schedule: Schedule, firstDue: number): Promise<void> {
    if (schedule.enabled && !(await this.notifier.permission(false))) {
      this.permissionNeeded.set(true);
      return;
    }
    this.permissionNeeded.set(false);
    const slots = schedule.enabled ? this.slots(schedule, firstDue) : [];
    const notifications = buildPhoneNotifications(slots, () => ({
      title: translate('Ready to review?', 'حان وقت المراجعة'),
      body: translate('Revisit a few saved cards.', 'راجع بعض البطاقات التي حفظتها.'),
    }), 'review');
    await this.notifier.replaceAll(notifications, 'review');
  }
}
