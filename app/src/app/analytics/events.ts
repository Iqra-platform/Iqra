import { signal } from '@angular/core';
import { devicePrefKey, getDevicePref, setDevicePref } from '../core/device-prefs';

export type ActivationStep = 'sign_in' | 'drive_connected' | 'first_book_added' | 'first_book_opened' | 'first_annotation';
export type BookFormat = 'pdf' | 'epub';
export type BookSource = 'local' | 'drive' | 'sample';
export type ReadingMilestone = '25' | '50' | '100';
export type Feature =
  | 'highlight'
  | 'area_highlight'
  | 'note'
  | 'translate'
  | 'listen'
  | 'review'
  | 'practice'
  | 'edit'
  | 'stats'
  | 'search'
  | 'backup_export';
export type Operation = 'sign_in' | 'sync_manual' | 'sync_auto' | 'import' | 'book_open' | 'download' | 'translate' | 'listen';
export type Reason = 'failed' | 'offline' | 'timeout' | 'permission' | 'rate_limited' | 'storage_full' | 'unsupported';
export type CommunityAction = 'tab_open' | 'circle_create' | 'circle_join' | 'share_quote' | 'club_post' | 'reaction';
export type EventName = 'iqra_session' | 'iqra_activation' | 'iqra_reading' | 'iqra_feature' | 'iqra_operation' | 'iqra_community';
export type Parameters = Record<string, string | number>;
export type EventSink = (name: EventName, values: Parameters) => void;

const CONSENT_PREF = 'usage-analytics';
export const ANALYTICS_CONSENT_KEY = devicePrefKey(CONSENT_PREF);
const consent = signal(getDevicePref<unknown>(CONSENT_PREF, true) === true);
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

export function sessionOpened(kind: 'launch' | 'resume'): void {
  track('iqra_session', { action: kind });
}

export function sessionEnded(durationSec: number): void {
  const seconds = Math.min(86_400, Math.round(durationSec));
  if (!Number.isFinite(seconds) || seconds < 3) return;
  track('iqra_session', { action: 'end', duration_sec: seconds });
}

export function activationStep(step: ActivationStep): void {
  if (!consent() || !sink) return;
  const prefKey = 'act.' + step;
  if (getDevicePref<boolean>(prefKey, false)) return;
  setDevicePref(prefKey, true);
  track('iqra_activation', { step });
}

export function bookAdded(format: BookFormat, source: BookSource): void {
  track('iqra_reading', { action: 'book_added', format, source });
  activationStep('first_book_added');
}

export function bookOpened(format: BookFormat): void {
  track('iqra_reading', { action: 'book_opened', format });
  activationStep('first_book_opened');
}

export function readingMilestone(format: BookFormat, milestone: ReadingMilestone): void {
  track('iqra_reading', { action: 'milestone', format, milestone });
}

export function featureUsed(feature: Feature, action?: 'open' | 'save' | 'complete'): void {
  track('iqra_feature', action ? { feature, action } : { feature });
  if (feature === 'highlight' || feature === 'area_highlight' || feature === 'note') {
    activationStep('first_annotation');
  }
}

export function operationSucceeded(operation: Operation): void {
  track('iqra_operation', { operation, outcome: 'ok' });
}

export function operationFailed(operation: Operation, reason: Reason = 'failed'): void {
  track('iqra_operation', { operation, outcome: 'fail', reason });
}

export function communityAction(action: CommunityAction): void {
  track('iqra_community', { action });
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
