import { InjectionToken } from '@angular/core';

export type PhoneReminderKind = 'reading' | 'review';
export const REVIEW_NOTIFICATION_OFFSET = 100;

export interface PhoneNotification {
  /** Each reminder kind has its own range of notification ids. */
  id: number;
  at: Date;
  title: string;
  body: string;
}

/** The device's local notifications (Android). The plugin code loads on first use, so the web build never carries it. */
export interface Notifier {
  /** True when notifications are allowed. With `ask`, shows the Android permission prompt when needed (Android 13 and later). */
  permission(ask: boolean): Promise<boolean>;
  /** Replaces pending notifications for one reminder kind. */
  replaceAll(items: PhoneNotification[], kind?: PhoneReminderKind): Promise<void>;
  cancelAll(kind?: PhoneReminderKind): Promise<void>;
  onReviewOpened?(open: () => void): Promise<void>;
}

export const NOTIFIER = new InjectionToken<Notifier>('phone-notifier', {
  providedIn: 'root',
  factory: () => ({
    permission: async (ask) => (await import('./local-notifier')).localNotifier.permission(ask),
    replaceAll: async (items, kind) => (await import('./local-notifier')).localNotifier.replaceAll(items, kind),
    cancelAll: async (kind) => (await import('./local-notifier')).localNotifier.cancelAll(kind),
    onReviewOpened: async (open) => (await import('./local-notifier')).localNotifier.onReviewOpened?.(open),
  }),
});

/** One notification per reminder slot, in time order. `content` gives the title and text for a slot. */
export function buildPhoneNotifications(slots: Date[], content: (slot: Date) => { title: string; body: string }, kind: PhoneReminderKind = 'reading'): PhoneNotification[] {
  const offset = kind === 'review' ? REVIEW_NOTIFICATION_OFFSET : 0;
  return [...slots]
    .sort((a, b) => a.getTime() - b.getTime())
    .map((at, i) => ({ id: offset + i + 1, at, ...content(at) }));
}
