import type { AuthApi } from './auth/auth.service';
import type { FakeCalendar } from './reminders/fake-calendar';
import type { FakeDrive } from './sync/fake-drive';
import type { SyncEngine } from './sync/sync-engine';
import type { LiveSyncState } from './sync/live-sync-state';
import { setDevicePref } from './core/device-prefs';
import { READER_GUIDE_PREF } from './reader/reader-guide-storage';
import { NOTES_TIP_PREF } from './notes/notes-view';
import { REVIEW_TIP_PREF } from './review/review-view';

/** Handles that the e2e tests drive from outside the app. Only wired when FAKE_DRIVE is true. */
export interface E2eHandles {
  __iqraSync: SyncEngine;
  __iqraDrive: FakeDrive;
  /** Synthetic browser scenarios can activate live reader UI while using the fake Drive. */
  __iqraLiveSync: LiveSyncState;
  /** The fake auth service: tests lapse the session with `markExpired()` to see the Reconnect bar. */
  __iqraAuth: AuthApi;
  /** Set by the lazy reminder service when it first runs. */
  __iqraCalendar: FakeCalendar;
}

export function exposeE2eHandles(handles: Partial<E2eHandles>): void {
  // Most browser scenarios start with onboarding already completed.
  if (handles.__iqraAuth) {
    setDevicePref(READER_GUIDE_PREF, true);
    setDevicePref(NOTES_TIP_PREF, true);
    setDevicePref(REVIEW_TIP_PREF, true);
  }
  Object.assign(window, handles);
}
