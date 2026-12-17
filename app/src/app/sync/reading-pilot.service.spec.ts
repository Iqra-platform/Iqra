import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { devicePrefKey, setDevicePref } from '../core/device-prefs';
import { DEVICE_ID } from '../core/ids';
import type { Annotation, Position } from '../core/models';
import { Repo } from '../core/repo';
import { DEV_GATEWAY_SESSION } from '../debug/dev-gateway-session.token';
import { readingPilotPreference, type ReadingPilotCursor, type ReadingPilotOperation, type ReadingPilotRecord } from './reading-pilot-model';
import { ReadingPilotService } from './reading-pilot.service';

const reader = 'Z'.repeat(22);
const email = 'pilot@example.test';
const bookId = '9876978e-1e7a-49af-be78-1b53dee29a13';

describe('Dev reading pilot', () => {
  const devices: { injector: EnvironmentInjector; db: IqraDb }[] = [];
  const records = new Map<string, ReadingPilotRecord>();
  let now: number;
  let online: boolean;
  let loseAck: boolean;
  let sent: string[];

  function device(deviceId: string) {
    const db = new IqraDb('reading-pilot-' + deviceId);
    const gateway = {
      email: () => email,
      readingPilotReference: () => reader,
      async appendReading({ opId, ...operation }: ReadingPilotOperation) {
        sent.push(opId);
        if (!records.has(opId)) records.set(opId, { ...operation, writerId: deviceId });
        if (loseAck) { loseAck = false; throw new Error('Lost acknowledgement'); }
      },
      async readReadingPage(cursor?: ReadingPilotCursor) {
        const entries = [...records.values()].slice(Number(cursor?.value ?? 0));
        return { entries, cursor: { kind: 'changes', value: String(records.size) }, hasMore: false, revision: records.size };
      },
    };
    const injector = createEnvironmentInjector([
      { provide: DB, useValue: db },
      { provide: AuthApi, useValue: { state: signal('signed-in'), profile: signal({ email }) } },
      { provide: CLOCK, useValue: { now: () => now } },
      { provide: DEVICE_ID, useValue: deviceId },
      { provide: DEV_GATEWAY_SESSION, useValue: gateway },
      ReadingPilotService,
      Repo,
    ], TestBed.inject(EnvironmentInjector));
    devices.push({ injector, db });
    return { db, repo: injector.get(Repo), pilot: injector.get(ReadingPilotService) };
  }

  beforeEach(() => {
    now = 1000;
    online = true;
    loseAck = false;
    sent = [];
    records.clear();
    setDevicePref(readingPilotPreference, { reader, email, bookId, startedAt: now });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    Object.defineProperty(navigator, 'locks', { configurable: true,
      value: { request: async (_name: string, _options: unknown, callback: (lock: object) => Promise<void>) => callback({}) } });
  });

  afterEach(async () => {
    for (const { db } of devices) db.close();
    for (const { injector, db } of devices.splice(0)) {
      injector.destroy();
      await db.delete();
    }
    localStorage.removeItem(devicePrefKey(readingPilotPreference));
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('uses local reader writes, retries a lost acknowledgement and applies the page with a persisted cursor on another device', async () => {
    const a = device('a');
    const b = device('b');
    await a.repo.put<Position>('positions', { id: bookId + ':a', bookId, page: 7, offset: 0.3, zoom: 1, view: 'page' });
    await a.repo.put<Annotation>('annotations', { id: 'note-1', bookId, type: 'note', body: 'Fixture', tags: [], createdAt: now });
    await a.pilot.syncNow();
    expect(sent).toEqual([]);
    now += 1100;
    loseAck = true;
    await a.pilot.syncNow();
    expect(sent).toHaveLength(1);
    expect((await a.db.readingPilot.get([reader, bookId]))?.pending).toHaveLength(2);
    await a.pilot.syncNow();
    expect(sent).toHaveLength(3);
    expect(sent[0]).toBe(sent[1]);
    expect(records.size).toBe(2);
    await b.pilot.syncNow();
    expect(await b.db.positions.get(bookId + ':a')).toMatchObject({ page: 7, offset: 0.3 });
    expect(await b.db.annotations.get('note-1')).toMatchObject({ body: 'Fixture', deviceId: 'a' });
    expect((await b.db.readingPilot.get([reader, bookId]))?.cursor).toEqual({ kind: 'changes', value: '2' });

    now += 11;
    await b.repo.softDelete('annotations', 'note-1');
    now += 1100;
    await b.pilot.syncNow();
    await a.pilot.syncNow();
    expect(await a.db.annotations.get('note-1')).toMatchObject({ deleted: true, deviceId: 'b' });
  });

  it('coalesces consecutive pages and cancels a highlight undone before dispatch', async () => {
    const a = device('a');
    await a.repo.put<Position>('positions', { id: bookId + ':a', bookId, page: 6, offset: 0, zoom: 1, view: 'page' });
    await a.repo.put<Annotation>('annotations', { id: 'highlight', bookId, type: 'highlight', tags: [], createdAt: now });
    await a.pilot.syncNow();
    now += 100;
    await a.repo.update<Position>('positions', bookId + ':a', () => ({ page: 7 }));
    await a.repo.softDelete('annotations', 'highlight');
    now += 1100;
    await a.pilot.syncNow();
    expect([...records.values()]).toEqual([
      expect.objectContaining({ kind: 'position', payload: expect.objectContaining({ page: 7 }) }),
    ]);
  });

  it('recovers a committed offline edit after the database is closed and reopened', async () => {
    const first = device('offline');
    online = false;
    await first.repo.put<Annotation>('annotations', { id: 'offline-note', bookId, type: 'note', body: 'Offline', tags: [], createdAt: now });
    await first.pilot.syncNow();
    expect(sent).toHaveLength(0);
    first.db.close();

    now += 1200;
    online = true;
    const reopened = device('offline');
    await reopened.pilot.syncNow();
    expect([...records.values()]).toEqual([expect.objectContaining({ recordId: 'offline-note', kind: 'annotation' })]);
  });
});
