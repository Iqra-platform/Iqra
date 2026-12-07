import { Injector, inject } from '@angular/core';
import { DB } from '../core/db';
import { getDevicePref } from '../core/device-prefs';
import { isNativeApp } from '../core/platform';

/** Fills the reminder window when the app opens. Call in an injection context. Loads the service only when reminders are on. */
export const fillRemindersOnOpen = async (): Promise<void> => {
  const i = inject(Injector);
  if (isNativeApp() || getDevicePref<{ calendar?: boolean } | undefined>('reviewReminder', undefined)?.calendar) {
    void import('./review-reminder.service').then(({ ReviewReminderService }) => i.get(ReviewReminderService))
      .catch((error: unknown) => console.warn('Could not start review reminders', error));
  }
  try {
    const reminders = (await i.get(DB).settings.get('settings'))?.reminders;
    if (reminders?.enabled || reminders?.phone) await i.get((await import('./reminder.service')).ReminderService).fill();
  } catch {
    // Retried the next time the app opens.
  }
};
