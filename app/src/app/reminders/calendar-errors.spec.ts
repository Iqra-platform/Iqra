import { describe, expect, it } from 'vitest';
import { CalendarAuthError, CalendarHttpError, CalendarTransientError } from './calendar-api';
import { describeCalendarError } from './calendar-errors';

import { SETTINGS_COPY } from '../settings/settings-copy';

const { apiDisabled: API_OFF, scopeNotGranted: SCOPE, unreachable: NETWORK, apiError: FAILED } = SETTINGS_COPY.reminders;

describe('describeCalendarError', () => {
  it.each(['accessNotConfigured', 'SERVICE_DISABLED'])('403 %s says the Calendar API is not enabled, with the reason kept', (reason) => {
    const p = describeCalendarError(new CalendarTransientError('x', 403, reason));
    expect(p.message).toBe(API_OFF);
    expect(p).toMatchObject({ status: 403, reason });
  });

  it('an auth error with insufficientPermissions says the scope was not granted', () => {
    const p = describeCalendarError(new CalendarAuthError('refused', 403, 'insufficientPermissions'));
    expect(p.message).toBe(SCOPE);
    expect(p.reason).toBe('insufficientPermissions');
  });

  it('any other auth error (revoked, no token) says the same about permission', () => {
    expect(describeCalendarError(new CalendarAuthError()).message).toBe(SCOPE);
    expect(describeCalendarError(new CalendarAuthError('x', 403, 'forbidden')).message).toBe(SCOPE);
  });

  it('a 401 (an expired or revoked token) asks to sign in again rather than hinting at the consent screen', () => {
    const p = describeCalendarError(new CalendarAuthError('x', 401, 'authError'));
    expect(p.message).toBe('Google Calendar needs you to sign in again. Try turning reminders on once more.');
    expect(p).toMatchObject({ status: 401, reason: 'authError' });
  });

  it('an api-disabled reason wins even on an auth error', () => {
    expect(describeCalendarError(new CalendarAuthError('x', 403, 'accessNotConfigured')).message).toBe(API_OFF);
  });

  it('a network TypeError, a timeout and an abort say Google could not be reached', () => {
    expect(describeCalendarError(new TypeError('Failed to fetch')).message).toBe(NETWORK);
    expect(describeCalendarError(new DOMException('signal timed out', 'TimeoutError')).message).toBe(NETWORK);
    expect(describeCalendarError(new DOMException('aborted', 'AbortError')).message).toBe(NETWORK);
  });

  it('anything else gives a friendly message and keeps the status and reason for the log', () => {
    const p = describeCalendarError(new CalendarTransientError('boom', 500, 'backendError'));
    expect(p.message).toBe(FAILED);
    expect(p).toMatchObject({ status: 500, reason: 'backendError' });
    expect(p.message).not.toBe(NETWORK);
    expect(describeCalendarError(new CalendarHttpError('x', 404, '')).message).toBe(FAILED);
    expect(describeCalendarError(new Error('odd')).message).toBe(FAILED);
    expect(describeCalendarError('weird').message).toBe(FAILED);
  });
});
