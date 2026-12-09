import { SETTINGS_COPY } from './settings-copy';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { newId } from '../core/ids';
import { SettingsService } from '../core/settings.service';
import { CALENDAR_API } from '../reminders/calendar-api';
import { FakeCalendar } from '../reminders/fake-calendar';
import { fillRemindersOnOpen } from '../reminders/open-fill';
import { ReminderService } from '../reminders/reminder.service';
import { SyncEngine } from '../sync/sync-engine';
import { ReviewReminderService } from '../reminders/review-reminder.service';
import { RemindersSection } from './reminders.section';

const NOW = new Date(2026, 10, 18, 22, 0).getTime();

describe('RemindersSection', () => {
  let db: IqraDb;
  let fixture: ComponentFixture<RemindersSection>;
  let el: HTMLElement;
  let svc: ReminderService;
  let settings: SettingsService;
  let cal: FakeCalendar;

  const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const text = () => el.textContent!.replace(/\s+/g, ' ');
  const stored = async () => (await db.settings.get('settings'))?.reminders as Record<string, unknown>;
  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function create(reminders: Record<string, unknown> = {}): Promise<void> {
    await settings.update({ reminders });
    fixture = TestBed.createComponent(RemindersSection);
    el = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('[data-testid="reminders-switch"], [data-testid="reminders-enable"]')).not.toBeNull();
      if (reminders['enabled']) expect(q('[data-testid="reminder-time"]')).not.toBeNull();
    });
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    db = new IqraDb(`iqra-test-${newId()}`);
    cal = new FakeCalendar();
    TestBed.configureTestingModule({
      providers: [
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => NOW } },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: CALENDAR_API, useValue: cal },
        { provide: SyncEngine, useValue: { syncNow: async () => undefined } },
      ],
    });
    svc = TestBed.inject(ReminderService);
    settings = TestBed.inject(SettingsService);
  });

  afterEach(async () => {
    vi.useRealTimers();
    fixture?.destroy();
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('when off, shows the reading and review switches only, with no invitation or test control', async () => {
    await create();
    expect(q<HTMLInputElement>('[data-testid="reminders-enable"]').checked).toBe(false);
    expect(q<HTMLInputElement>('[data-testid="review-switch"]').checked).toBe(false);
    expect(text()).toContain('Reading reminders');
    expect(text()).toContain('Review reminders');
    expect(text()).not.toContain('A small habit, every day');
    expect(el.querySelector('[data-testid="reminders-switch"]')).toBeNull();
    expect(el.querySelector('[data-testid="reminder-day"]')).toBeNull();
    expect(el.querySelector('[data-testid="test-reminder"]')).toBeNull();
  });

  it('the button calls enable once, shows the connecting state, then the card', async () => {
    await create();
    let release!: (v: 'ok') => void;
    const enable = vi.spyOn(svc, 'enable').mockReturnValue(new Promise((r) => (release = r)));
    q<HTMLButtonElement>('[data-testid="reminders-enable"]').click();
    fixture.detectChanges();
    expect(enable).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Connecting to Google Calendar…');
    release('ok');
    await settle();
    expect(text()).not.toContain('Connecting to Google Calendar…');
  });

  it('when on, shows one card with the switch, the days and the time, and no summary line', async () => {
    await create({ enabled: true, calendarId: 'c' });
    expect(q<HTMLInputElement>('[data-testid="reminders-switch"]').checked).toBe(true);
    expect(el.querySelectorAll('[data-testid="reminder-day"]').length).toBe(7);
    expect(q('[data-testid="reminder-time"]')).not.toBeNull();
    expect(text()).not.toContain('Next:');
    expect(el.querySelector('[data-testid="reminders-enable"]')).toBeNull();
  });

  it('shows the denied message and stays off', async () => {
    await create();
    vi.spyOn(svc, 'enable').mockResolvedValue('denied');
    q<HTMLButtonElement>('[data-testid="reminders-enable"]').click();
    await settle();
    expect(text()).toContain("Google didn't allow calendar access. Reminders stay off.");
    expect(q('[data-testid="reminders-enable"]')).not.toBeNull();
  });

  it('stays quiet and off when the popup is cancelled', async () => {
    await create();
    vi.spyOn(svc, 'enable').mockResolvedValue('cancelled');
    q<HTMLButtonElement>('[data-testid="reminders-enable"]').click();
    await settle();
    expect(q('[data-testid="reminders-message"]')).toBeNull();
    expect(q('[data-testid="reminders-enable"]')).not.toBeNull();
  });

  it('shows the days inline in the week order of the settings, with full names for screen readers', async () => {
    await create({ enabled: true, calendarId: 'c' });
    const labels = () => Array.from(el.querySelectorAll('[data-testid="reminder-day"]')).map((b) => b.getAttribute('aria-label'));
    expect(Array.from(el.querySelectorAll('[data-testid="reminder-day"]')).map((b) => b.textContent!.trim())).toEqual(['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']);
    expect(labels()).toEqual(['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    await settings.update({ weekStartsOn: 1 });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(labels()[0]).toBe('Monday');
    });
  });

  it('day toggles update days, debounced, then rebuild once', async () => {
    await create({ enabled: true, calendarId: 'c', days: [6, 0] });
    const rebuild = vi.spyOn(svc, 'rebuild').mockResolvedValue({ created: 0, removed: 0 });
    const day = (label: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('[data-testid="reminder-day"]')).find((b) => b.getAttribute('aria-label') === label)!;
    day('Monday').click();
    day('Sunday').click();
    fixture.detectChanges();
    expect(day('Monday').getAttribute('aria-pressed')).toBe('true');
    expect(day('Sunday').getAttribute('aria-pressed')).toBe('false');
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(async () => expect((await stored())['days']).toEqual([1, 6]));
    await vi.waitFor(() => expect(rebuild).toHaveBeenCalledTimes(1));
  });

  it('changing the time triggers one debounced rebuild', async () => {
    await create({ enabled: true, calendarId: 'c' });
    const rebuild = vi.spyOn(svc, 'rebuild').mockResolvedValue({ created: 0, removed: 0 });
    const input = q<HTMLInputElement>('[data-testid="reminder-time"]');
    for (const v of ['20:00', '20:15', '20:30']) {
      input.value = v;
      input.dispatchEvent(new Event('change'));
    }
    await vi.advanceTimersByTimeAsync(599);
    expect(rebuild).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    await vi.waitFor(async () => expect((await stored())['time']).toBe('20:30'));
    await vi.waitFor(() => expect(rebuild).toHaveBeenCalledTimes(1));
  });

  it('turning off asks first; No keeps the events, Yes removes them', async () => {
    await create({ enabled: true, calendarId: 'c' });
    const disable = vi.spyOn(svc, 'disable').mockResolvedValue();
    q<HTMLInputElement>('[data-testid="reminders-switch"]').click();
    fixture.detectChanges();
    expect(text()).toContain('Remove upcoming reminders from the calendar?');
    q<HTMLButtonElement>('[data-testid="remove-no"]').click();
    await settle();
    expect(disable).toHaveBeenCalledWith({ removeEvents: false });

    await settings.update({ reminders: { enabled: true, calendarId: 'c' } });
    await settle();
    q<HTMLInputElement>('[data-testid="reminders-switch"]').click();
    fixture.detectChanges();
    q<HTMLButtonElement>('[data-testid="remove-yes"]').click();
    await settle();
    expect(disable).toHaveBeenLastCalledWith({ removeEvents: true });
  });

  it('shows the Reconnect Calendar state and reconnects', async () => {
    await create({ enabled: true, calendarId: 'c' });
    svc.needsPermission.set(true);
    fixture.detectChanges();
    const reconnect = vi.spyOn(svc, 'reconnect').mockResolvedValue('ok');
    q<HTMLButtonElement>('[data-testid="reconnect"]').click();
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('explains a revoked permission and offers Reconnect even though reminders are off', async () => {
    await create({ enabled: true, calendarId: 'c' });
    await TestBed.inject(AuthApi).requestScope('https://www.googleapis.com/auth/calendar.app.created');
    const { CalendarAuthError } = await import('../reminders/calendar-api');
    cal.failWith = new CalendarAuthError('revoked');
    expect(await svc.fill()).toBe('needs-permission');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('[data-testid="needs-permission"]')).not.toBeNull();
      expect(q('[data-testid="reminders-enable"]')).not.toBeNull();
    });
    expect(q('[data-testid="reconnect"]')).not.toBeNull();
    cal.failWith = null;
    q<HTMLButtonElement>('[data-testid="reconnect"]').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('[data-testid="needs-permission"]')).toBeNull();
      expect(q<HTMLInputElement>('[data-testid="reminders-switch"]').checked).toBe(true);
    });
  });

  describe('Calendar errors', () => {
    const msg = () => q('[data-testid="reminders-message"]');
    const detail = () => el.querySelector('[data-testid="reminders-detail"]');
    const turnOn = async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await create();
      q<HTMLButtonElement>('[data-testid="reminders-enable"]').click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(msg()).not.toBeNull();
      });
    };

    it('the Calendar API being off says so, with the reason and a log line', async () => {
      const { CalendarTransientError } = await import('../reminders/calendar-api');
      cal.failWith = new CalendarTransientError('x', 403, 'accessNotConfigured');
      await turnOn();
      expect(msg().textContent).toContain(SETTINGS_COPY.reminders.apiDisabled);
      expect(detail()!.textContent).toContain('403 accessNotConfigured');
      expect(console.warn).toHaveBeenCalled();
      expect(q('[data-testid="reminders-enable"]')).not.toBeNull();
    });

    it('insufficient permissions says the scope was not granted', async () => {
      const { CalendarAuthError } = await import('../reminders/calendar-api');
      cal.failWith = new CalendarAuthError('x', 403, 'insufficientPermissions');
      await turnOn();
      expect(msg().textContent).toContain(SETTINGS_COPY.reminders.scopeNotGranted);
      expect(detail()!.textContent).toContain('insufficientPermissions');
    });

    it('a network fault says Google could not be reached', async () => {
      cal.failWith = new TypeError('Failed to fetch');
      await turnOn();
      expect(msg().textContent).toContain("Couldn't reach Google. Check your connection and try again.");
    });

    it('anything else shows the status and reason, not the network text', async () => {
      const { CalendarTransientError } = await import('../reminders/calendar-api');
      cal.failWith = new CalendarTransientError('x', 500, 'backendError');
      await turnOn();
      expect(msg().textContent).toContain(SETTINGS_COPY.reminders.apiError);
      expect(detail()!.textContent).toContain('500 backendError');
      expect(msg().textContent).not.toContain("Couldn't reach");
    });

    it('a later successful try clears the message and the detail', async () => {
      const { CalendarTransientError } = await import('../reminders/calendar-api');
      cal.failWith = new CalendarTransientError('x', 403, 'accessNotConfigured');
      await turnOn();
      cal.failWith = null;
      q<HTMLButtonElement>('[data-testid="reminders-enable"]').click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(msg()).toBeNull();
        expect(detail()).toBeNull();
      });
    });
  });

  it('has no quote source, own lines or test reminder controls', async () => {
    await create({ enabled: true, calendarId: 'c' });
    expect(el.querySelector('[data-testid="quote-source"]')).toBeNull();
    expect(el.querySelector('[data-testid="custom-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="test-reminder"]')).toBeNull();
  });

  it('mentions the Iqra calendar once reminders are on', async () => {
    await create({ enabled: true, calendarId: 'c' });
    expect(text()).toContain('Reminders appear in your "Iqra" calendar');
  });
});

describe('fillRemindersOnOpen', () => {
  let db: IqraDb;

  beforeEach(() => {
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [
        { provide: DB, useValue: db },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: CALENDAR_API, useValue: new FakeCalendar() },
        { provide: SyncEngine, useValue: { syncNow: async () => undefined } },
      ],
    });
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('does not fill when reminders are disabled', async () => {
    const fill = vi.spyOn(ReminderService.prototype, 'fill').mockResolvedValue({ created: 0, removed: 0 });
    await TestBed.runInInjectionContext(() => fillRemindersOnOpen());
    expect(fill).not.toHaveBeenCalled();
    fill.mockRestore();
  });

  it('fills once when reminders are enabled', async () => {
    await TestBed.inject(SettingsService).update({ reminders: { enabled: true, calendarId: 'c' } });
    const fill = vi.spyOn(ReminderService.prototype, 'fill').mockResolvedValue({ created: 0, removed: 0 });
    await TestBed.runInInjectionContext(() => fillRemindersOnOpen());
    expect(fill).toHaveBeenCalledTimes(1);
    fill.mockRestore();
  });

  it('fills on app start when only phone reminders are on', async () => {
    await TestBed.inject(SettingsService).update({ reminders: { phone: true } });
    const fill = vi.spyOn(ReminderService.prototype, 'fill').mockResolvedValue({ created: 0, removed: 0 });
    await TestBed.runInInjectionContext(() => fillRemindersOnOpen());
    expect(fill).toHaveBeenCalledTimes(1);
    fill.mockRestore();
  });
});

describe('RemindersSection phone option', () => {
  const g = globalThis as { Capacitor?: unknown };
  let db: IqraDb;

  // Phone reminders load the Capacitor plugin lazily, and loading @capacitor/core replaces globalThis.Capacitor
  // with the web runtime. Load it once up front, so it cannot swap out a test's Android stub mid-test.
  beforeAll(async () => {
    await import('../reminders/local-notifier');
    delete g.Capacitor;
  });

  beforeEach(() => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
    TestBed.configureTestingModule({
      providers: [
        { provide: DB, useValue: db },
        { provide: CLOCK, useValue: { now: () => NOW } },
        { provide: AuthApi, useClass: FakeAuthService },
        { provide: CALENDAR_API, useValue: new FakeCalendar() },
        { provide: SyncEngine, useValue: { syncNow: async () => undefined } },
      ],
    });
  });

  afterEach(async () => {
    delete g.Capacitor;
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('is hidden on the web', async () => {
    const fixture = TestBed.createComponent(RemindersSection);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="phone-switch"]')).toBeNull();
    fixture.destroy();
  });

  it('on the web, the review switch adds review reminders to Google Calendar', async () => {
    const fixture = TestBed.createComponent(RemindersSection);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    fixture.detectChanges();
    const review = TestBed.inject(ReviewReminderService);
    const enableCalendar = vi.spyOn(review, 'enableCalendar').mockImplementation(async () => {
      review.update({ calendar: true });
      return 'ok';
    });
    el.querySelector<HTMLInputElement>('[data-testid="review-switch"]')!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="review-time"]')).not.toBeNull();
    });
    expect(enableCalendar).toHaveBeenCalledTimes(1);
    expect(el.querySelector('[data-testid="review-phone"]')).toBeNull();
    expect(el.textContent).toContain('Reminders appear in your "Iqra" calendar');
    fixture.destroy();
  });

  it('shows the time with its chevron beside it', async () => {
    await TestBed.inject(SettingsService).update({ reminders: { enabled: true, calendarId: 'c', time: '21:30' } });
    const fixture = TestBed.createComponent(RemindersSection);
    const el = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="reminder-time-text"]')?.textContent).toMatch(/9:30/);
    });
    expect(el.querySelector('.timebox .chev')).not.toBeNull();
    fixture.destroy();
  });

  async function android(reminders: Record<string, unknown> = {}) {
    g.Capacitor = { isNativePlatform: () => true };
    await TestBed.inject(SettingsService).update({ reminders });
    const fixture = TestBed.createComponent(RemindersSection);
    const el = fixture.nativeElement as HTMLElement;
    const on = reminders['phone'] || reminders['enabled'];
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector(on ? '[data-testid="reading-switch"]' : '[data-testid="reminders-enable"]')).not.toBeNull();
    }, { timeout: 5000 });
    return { fixture, el, svc: TestBed.inject(ReminderService) };
  }

  it('when off in the Android app, invites with one button that turns on phone notifications', async () => {
    const { fixture, el, svc } = await android();
    const enablePhone = vi.spyOn(svc, 'enablePhone').mockResolvedValue('ok');
    expect(el.querySelector('[data-testid="phone-switch"]')).toBeNull();
    expect(el.querySelector('[data-testid="review-switch"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="reminders-enable"]')!.click();
    await fixture.whenStable();
    expect(enablePhone).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('review reminders in the Android app offer phone and Google Calendar too', async () => {
    const { fixture, el } = await android();
    TestBed.inject(ReviewReminderService).update({ enabled: true });
    fixture.detectChanges();
    expect(el.querySelector<HTMLInputElement>('[data-testid="review-phone"]')!.checked).toBe(true);
    expect(el.querySelector<HTMLInputElement>('[data-testid="review-calendar"]')!.checked).toBe(false);
    fixture.destroy();
  });

  it('when on in the Android app, offers phone and Google Calendar as the way to remind', async () => {
    const { fixture, el } = await android({ phone: true });
    expect(el.querySelector<HTMLInputElement>('[data-testid="phone-switch"]')!.checked).toBe(true);
    expect(el.querySelector<HTMLInputElement>('[data-testid="reminders-switch"]')!.checked).toBe(false);
    expect(el.querySelector<HTMLInputElement>('[data-testid="reading-switch"]')!.checked).toBe(true);
    expect(el.textContent).toContain('Google Calendar');
    expect(el.textContent).toContain('Phone notification');
    fixture.destroy();
  });

  it('the Android master switch asks about calendar events, then turns off both ways', async () => {
    const { fixture, el, svc } = await android({ phone: true, enabled: true, calendarId: 'c' });
    const disable = vi.spyOn(svc, 'disable').mockResolvedValue();
    const disablePhone = vi.spyOn(svc, 'disablePhone').mockResolvedValue();
    el.querySelector<HTMLInputElement>('[data-testid="reading-switch"]')!.click();
    fixture.detectChanges();
    expect(el.ownerDocument.body.textContent).toContain('Remove upcoming reminders from the calendar?');
    el.ownerDocument.querySelector<HTMLButtonElement>('[data-testid="remove-no"]')!.click();
    await fixture.whenStable();
    expect(disable).toHaveBeenCalledWith({ removeEvents: false });
    expect(disablePhone).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });
});
