import { translate } from '../core/app-language';
import { LocalNotifications } from '@capacitor/local-notifications';
import { REVIEW_NOTIFICATION_OFFSET, type Notifier } from './phone-notifications';

const isReview = (id: number) => id > REVIEW_NOTIFICATION_OFFSET && id < REVIEW_NOTIFICATION_OFFSET + 100;

export const localNotifier: Notifier = {
  async permission(ask) {
    let status = await LocalNotifications.checkPermissions();
    if (status.display === 'prompt' || status.display === 'prompt-with-rationale') {
      if (!ask) return false;
      status = await LocalNotifications.requestPermissions();
    }
    return status.display === 'granted';
  },

  async replaceAll(items, kind = 'reading') {
    await this.cancelAll(kind);
    if (!items.length) return;
    // Android 8 and later need a channel; creating it again is harmless.
    const channelId = kind + '-reminders';
    const name = kind === 'review' ? translate('Review reminders', 'تذكيرات المراجعة') : translate('Reading reminders', 'تذكيرات القراءة');
    await LocalNotifications.createChannel({ id: channelId, name, importance: 3, visibility: 1 });
    await LocalNotifications.schedule({
      notifications: items.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        channelId,
        schedule: { at: n.at, allowWhileIdle: true },
        smallIcon: 'ic_stat_iqra',
      })),
    });
  },

  async cancelAll(kind = 'reading') {
    const { notifications } = await LocalNotifications.getPending();
    const matching = notifications.filter(({ id }) => kind === 'review' ? isReview(id) : id > 0 && id < REVIEW_NOTIFICATION_OFFSET);
    if (matching.length) await LocalNotifications.cancel({ notifications: matching.map(({ id }) => ({ id })) });
  },

  async onReviewOpened(open) {
    await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      if (isReview(notification.id)) open();
    });
  },
};
