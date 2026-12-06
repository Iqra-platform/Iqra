import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../core/clock';
import { devicePrefKey } from '../core/device-prefs';
import { ReviewService } from '../review/review.service';
import { NOTIFIER, REVIEW_NOTIFICATION_OFFSET, type PhoneNotification } from './phone-notifications';
import { ReviewReminderService } from './review-reminder.service';

const platform = globalThis as { Capacitor?: unknown };
const now = new Date(2026, 11, 7, 9).valueOf();

describe('Android review reminders', () => {
  const cards = signal<{ srs: { due: number } }[]>([]);
  const replaceAll = vi.fn(async (_items: PhoneNotification[], _kind: string) => {});
  const permission = vi.fn(async (_ask: boolean) => true);

  beforeEach(() => {
    localStorage.removeItem(devicePrefKey('reviewReminder'));
    cards.set([]);
    replaceAll.mockClear();
    permission.mockResolvedValue(true);
    platform.Capacitor = { isNativePlatform: () => true };
    TestBed.configureTestingModule({
      providers: [
        { provide: CLOCK, useValue: { now: () => now } },
        { provide: ReviewService, useValue: { items: () => cards } },
        { provide: Router, useValue: {} },
        { provide: NOTIFIER, useValue: { permission, replaceAll } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    delete platform.Capacitor;
    localStorage.removeItem(devicePrefKey('reviewReminder'));
  });

  it('uses only the review channel and schedules slots after the earliest due card', async () => {
    const service = TestBed.inject(ReviewReminderService);
    const due = new Date(2026, 11, 9, 20).valueOf();
    cards.set([{ srs: { due } }]);
    expect(await service.enable()).toBe(true);
    TestBed.tick();
    await vi.waitFor(() => expect(replaceAll).toHaveBeenCalled());
    const [notifications, kind] = replaceAll.mock.calls.at(-1)!;
    expect(kind).toBe('review');
    expect(notifications.length).toBeGreaterThan(0);
    expect(notifications.every((n) => n.id > REVIEW_NOTIFICATION_OFFSET && n.at.valueOf() >= due)).toBe(true);

    cards.set([]);
    TestBed.tick();
    await vi.waitFor(() => expect(replaceAll).toHaveBeenLastCalledWith([], 'review'));
    expect(service.schedule().enabled).toBe(true);
  });

  it('leaves review reminders off when Android permission is denied', async () => {
    permission.mockResolvedValue(false);
    const service = TestBed.inject(ReviewReminderService);
    expect(await service.enable()).toBe(false);
    expect(service.schedule().enabled).toBe(false);
    TestBed.tick();
    expect(replaceAll).not.toHaveBeenCalled();
  });
});
