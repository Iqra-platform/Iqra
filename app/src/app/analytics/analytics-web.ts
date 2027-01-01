import { initializeApp } from 'firebase/app';
import { initializeAnalytics, isSupported, logEvent, setAnalyticsCollectionEnabled, setConsent, setUserId } from 'firebase/analytics';
import { DEBUG_TOOLS } from '../debug/debug-flag';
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
const safePage = { page_location: new URL('/', location.origin).href, page_referrer: '', page_title: 'Iqra' };

/**
 * Ensures production GA4 only receives events from real production builds and hosts.
 * Localhost, PR/Dev previews (*.workers.dev, *.pages.dev), debug builds, and automated browsers stay silent.
 */
export function isProductionAnalyticsHost(hostname: string, debugTools: boolean, webdriver: boolean): boolean {
  if (debugTools || webdriver) return false;
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return false;
  if (host.endsWith('.local') || host.endsWith('.workers.dev') || host.endsWith('.pages.dev')) return false;
  return true;
}

export async function webTransport(allowed: () => boolean): Promise<AnalyticsTransport | null> {
  if (!isProductionAnalyticsHost(location.hostname, DEBUG_TOOLS, Boolean(navigator.webdriver))) return null;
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
