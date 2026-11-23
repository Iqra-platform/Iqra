import { signal } from '@angular/core';
import { devicePrefKey, getDevicePref, setDevicePref } from '../core/device-prefs';

export type Feature = 'listen' | 'note' | 'highlight' | 'area_highlight' | 'review' | 'practice' | 'translate' | 'edit' | 'stats';
export type Operation = 'sign_in' | 'sync' | 'import' | 'book_open' | 'download' | 'translate' | 'listen' | 'practice' | 'note' | 'highlight' | 'area_highlight' | 'review' | 'edit' | 'stats';
export type Reason = 'failed' | 'offline' | 'timeout' | 'permission' | 'rate_limited' | 'storage_full' | 'unsupported';
export type EventName = 'iqra_app_open' | 'iqra_activity' | 'iqra_feature' | 'iqra_attempt' | 'iqra_failure' | 'iqra_practice_done';
export type Parameters = Record<string, string | number>;
export type EventSink = (name: EventName, values: Parameters) => void;

const CONSENT_PREF = 'usage-analytics';
export const ANALYTICS_CONSENT_KEY = devicePrefKey(CONSENT_PREF);
const consent = signal(getDevicePref<unknown>(CONSENT_PREF, false) === true);
export const analyticsConsent = consent.asReadonly();
let sink: EventSink | null = null;

export function setAnalyticsConsent(allowed: boolean): void {
  setDevicePref(CONSENT_PREF, allowed);
  applyAnalyticsConsent(allowed);
}

export function applyAnalyticsConsent(allowed: boolean): void {
  if (!allowed) sink = null;
  consent.set(allowed);
}

export function setEventSink(next: EventSink | null): void {
  sink = next;
}

function track(name: EventName, values: Parameters): void {
  if (consent()) sink?.(name, values);
}

export function appOpened(kind: 'launch' | 'resume'): void {
  track('iqra_app_open', { open_kind: kind });
}

export function foregroundActivity(seconds: number, minutes: number): void {
  track('iqra_activity', {
    foreground_seconds: seconds,
    session_minute: 'm' + String(Math.min(minutes, 99999)).padStart(5, '0'),
  });
}

export function featureUsed(feature: Feature, action?: 'open' | 'save'): void {
  track('iqra_feature', action ? { feature, action } : { feature });
}

export function operationStarted(operation: Operation): void {
  track('iqra_attempt', { operation });
}

export function operationFailed(operation: Operation, reason: Reason = 'failed'): void {
  track('iqra_failure', { operation, reason });
}

export function practiceCompleted(): void {
  track('iqra_practice_done', {});
}

export function networkReason(error: unknown): Reason {
  if (!navigator.onLine) return 'offline';
  const failure = error as { name?: string; status?: number; rateLimited?: boolean } | null;
  if (failure?.status === 429 || failure?.rateLimited === true) return 'rate_limited';
  if (failure?.name === 'DriveTimeoutError' || failure?.name === 'TimeoutError' || failure?.name === 'AbortError') return 'timeout';
  if (failure?.name === 'DriveAuthError' || failure?.status === 401 || failure?.status === 403) return 'permission';
  if (failure?.name === 'DriveQuotaError' || failure?.name === 'QuotaExceededError') return 'storage_full';
  return 'failed';
}
