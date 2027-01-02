import { signal } from '@angular/core';

export const GUEST_MODE_KEY = 'iqra.guestMode';

function readStoredGuest(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(GUEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

const guestSignal = signal<boolean>(readStoredGuest());

/**
 * Reactive check for Local-First Guest Mode.
 * Also re-checks localStorage when true so unit tests calling `localStorage.clear()` never leak state.
 */
export function isGuestMode(): boolean {
  const active = guestSignal();
  if (active && !readStoredGuest()) {
    guestSignal.set(false);
    return false;
  }
  return active || readStoredGuest();
}

export function enterGuestMode(): void {
  try {
    localStorage.setItem(GUEST_MODE_KEY, '1');
  } catch {
    // Storage can be blocked; keep guest mode active for this session.
  }
  guestSignal.set(true);
}

export function exitGuestMode(): void {
  try {
    localStorage.removeItem(GUEST_MODE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
  guestSignal.set(false);
}
