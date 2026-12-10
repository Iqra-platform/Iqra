import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IqraDb } from '../core/db';
import { newId } from '../core/ids';
import { BLOCKED_GRACE_MS, clearDevice, deleteDatabase } from './clear-device';

describe('clearDevice', () => {
  beforeEach(() => localStorage.clear());

  it('deletes the database and iqra.* keys but keeps the device id and other sites keys', async () => {
    const name = `iqra-test-${newId()}`;
    const db = new IqraDb(name);
    await db.books.put({ id: 'b' } as never);
    localStorage.setItem('iqra.deviceId', 'dev-1');
    localStorage.setItem('iqra.library', '{}');
    localStorage.setItem('iqra.device.syncOnMobile', 'false');
    localStorage.setItem('other', 'keep');
    await clearDevice(db);
    expect(db.isOpen()).toBe(false);
    expect(await (await import('dexie')).default.exists(name)).toBe(false);
    expect(localStorage.getItem('iqra.deviceId')).toBe('dev-1');
    expect(localStorage.getItem('other')).toBe('keep');
    expect(localStorage.getItem('iqra.library')).toBeNull();
    expect(localStorage.getItem('iqra.device.syncOnMobile')).toBeNull();
  });

  describe('a blocked delete', () => {
    afterEach(() => vi.useRealTimers());

    /** A fake IndexedDB whose delete request the test drives. */
    function fakeIdb() {
      const req = {} as IDBOpenDBRequest;
      return { req, idb: { deleteDatabase: () => req } };
    }

    it('still succeeds when the connection finishes closing within the grace period', async () => {
      vi.useFakeTimers();
      const { req, idb } = fakeIdb();
      const done = deleteDatabase('x', idb);
      req.onblocked!({} as IDBVersionChangeEvent);
      await vi.advanceTimersByTimeAsync(BLOCKED_GRACE_MS - 1);
      req.onsuccess!({} as Event);
      await expect(done).resolves.toBeUndefined();
    });

    it('fails as another tab when it stays blocked', async () => {
      vi.useFakeTimers();
      const { req, idb } = fakeIdb();
      const done = deleteDatabase('x', idb);
      const failed = expect(done).rejects.toThrow('Another tab is using the database');
      req.onblocked!({} as IDBVersionChangeEvent);
      await vi.advanceTimersByTimeAsync(BLOCKED_GRACE_MS);
      await failed;
    });
  });
});
