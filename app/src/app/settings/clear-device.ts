import { InjectionToken } from '@angular/core';
import type { IqraDb } from '../core/db';

/** Keys kept when this device is cleared: the install id stamps records, so it must survive. */
const KEEP = new Set(['iqra.deviceId']);

/**
 * Removes this device's Iqra data: the local database (books, notes, downloaded PDFs, covers) and
 * every `iqra.*` setting except the device id. Never touches Drive. The database is deleted in one
 * step, so a failure leaves it whole.
 */
export type ClearDevice = (db: IqraDb) => Promise<void>;

/** How long a blocked delete may wait for the open connections to close before it counts as another tab. */
export const BLOCKED_GRACE_MS = 3_000;

/**
 * Deletes an IndexedDB database. Resolves when it is gone; rejects when another tab keeps it open.
 * `blocked` also fires while this page's own connection is still closing (a transaction was finishing when it was
 * closed), so it starts a short grace period instead of failing at once: the delete usually completes within it.
 */
export function deleteDatabase(name: string, idb: Pick<IDBFactory, 'deleteDatabase'> = indexedDB): Promise<void> {
  return new Promise((resolve, reject) => {
    let grace: ReturnType<typeof setTimeout> | undefined;
    const req = idb.deleteDatabase(name);
    req.onsuccess = () => {
      clearTimeout(grace);
      resolve();
    };
    req.onerror = () => {
      clearTimeout(grace);
      reject(req.error ?? new Error('Could not delete the database'));
    };
    req.onblocked = () => {
      grace ??= setTimeout(() => reject(new Error('Another tab is using the database')), BLOCKED_GRACE_MS);
    };
  });
}

export async function clearDevice(db: IqraDb): Promise<void> {
  const name = db.name;
  db.close();
  try {
    await deleteDatabase(name);
  } catch (error) {
    await db.open();
    throw error;
  }
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('iqra.') && !KEEP.has(key)) localStorage.removeItem(key);
    }
  } catch {
    // Blocked storage has nothing to clear.
  }
}

export const CLEAR_DEVICE = new InjectionToken<ClearDevice>('clearDevice', { providedIn: 'root', factory: () => clearDevice });

/** Loads a path with a full page load, so every service starts fresh. Tests replace it. */
export const FULL_RELOAD = new InjectionToken<(path: string) => void>('fullReload', {
  providedIn: 'root',
  factory: () => (path) => location.assign(path),
});
