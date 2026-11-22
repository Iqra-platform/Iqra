import { initializeApp } from 'firebase/app';
import { initializeAnalytics, isSupported, logEvent, setAnalyticsCollectionEnabled, setConsent, setUserId } from 'firebase/analytics';
import type { AnalyticsTransport } from './analytics.service';

const firebaseConfig = {
  apiKey: 'AIzaSyDLYwEDQ9KWt_J3bV6NziMWkDU5_csC7DI',
  authDomain: 'iqra-5198c.firebaseapp.com',
  projectId: 'iqra-5198c',
  storageBucket: 'iqra-5198c.firebasestorage.app',
  messagingSenderId: '579477628500',
  appId: '1:579477628500:web:a129fa928171f3e2a66fc1',
  measurementId: 'G-CYPLV893LL',
};
const safePage = { page_location: 'https://ibrahimdiab1.github.io/Iqra/', page_referrer: '', page_title: 'Iqra' };

export async function webTransport(allowed: () => boolean): Promise<AnalyticsTransport | null> {
  if (!await isSupported() || !allowed()) return null;
  // Block SDK initialization from emitting until consent and identity have been applied.
  const disableKey = 'ga-disable-' + firebaseConfig.measurementId;
  Object.assign(window, { [disableKey]: true });
  const analytics = initializeAnalytics(initializeApp(firebaseConfig), {
    config: { ...safePage, send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false },
  });
  return {
    async configure(enabled, userId) {
      setConsent({ analytics_storage: enabled ? 'granted' : 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      setUserId(analytics, enabled ? userId : null, { global: false });
      setAnalyticsCollectionEnabled(analytics, enabled);
    },
    record(name, params) { logEvent(analytics, name, { ...params, ...safePage }); },
  };
}
