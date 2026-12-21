import { createEnvironmentInjector, EnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { devicePrefKey, getDevicePref, setDevicePref } from '../core/device-prefs';
import { DEVICE_ID } from '../core/ids';
import type { Annotation, Position } from '../core/models';
import { Repo } from '../core/repo';
import { DEV_GATEWAY_SESSION } from '../debug/dev-gateway-session.token';
import { readingPilotPreference, type ReadingPilotCursor, type ReadingPilotOperation, type ReadingPilotRecord } from './reading-pilot-model';
import { ReadingPilotService } from './reading-pilot.service';
import { SyncEngine } from './sync-engine';
import { GatewayDrive } from './gateway-drive';
import { DRIVE_ADAPTER } from './drive-adapter';
import { UploadQueue } from '../books/upload-queue';
import { COMMUNICATION_SESSION, type CommunicationSession } from '../communication/communication';
import { ReadingPilotHttpError } from '../debug/dev-gateway-session';
import { shardFor } from './shards';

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
  let failRead: boolean;
  let acknowledgeShards: boolean;
  let pageSize: number;
  let expireCursor: boolean;
  let gatewayEmail: string;
  let switchOnRead: boolean;

  function device(deviceId: string, shardSession?: CommunicationSession) {
    const db = new IqraDb('reading-pilot-' + deviceId);
    const gateway = {
      email: () => gatewayEmail,
      readingPilotReference: () => reader,
      async appendReading({ opId, ...operation }: ReadingPilotOperation) {
        sent.push(opId);
        if (!records.has(opId)) records.set(opId, { ...operation, writerId: deviceId });
        if (loseAck) { loseAck = false; throw new Error('Lost acknowledgement'); }
      },
      async readReadingPage(cursor?: ReadingPilotCursor) {
        if (failRead) throw new Error('Synthetic network failure');
        if (expireCursor && cursor) { expireCursor = false; throw new ReadingPilotHttpError(410, 'Expired cursor'); }
        const start = Number(cursor?.value ?? 0);
        const entries = [...records.values()].slice(start, start + pageSize);
        const hasMore = start + entries.length < records.size;
        if (switchOnRead) gatewayEmail = 'other@example.test';
        return { entries, cursor: { kind: cursor?.kind === 'changes' || !hasMore ? 'changes' as const : 'snapshot' as const,
          value: String(start + entries.length) }, hasMore, revision: records.size };
      },
    };
    const syncNow = vi.fn(async () => {
      // The real engine reads the dirty states after the pilot exclusion is cleared. Record this
      // ordering in the fixture; the migration itself never clears dirty bits before acknowledgement.
      expect(getDevicePref(readingPilotPreference, null)).toBeNull();
      const dirty = (await db.syncState.toArray()).filter(state => state.dirty);
      if (acknowledgeShards) for (const state of dirty) {
        await db.syncState.put({ ...state, dirty: false, remoteId: state.shard, remoteModified: '1' });
      }
    });
    const injector = createEnvironmentInjector([
      { provide: DB, useValue: db },
      { provide: AuthApi, useValue: { state: signal('signed-in'), profile: signal({ email }) } },
      { provide: CLOCK, useValue: { now: () => now } },
      { provide: DEVICE_ID, useValue: deviceId },
      { provide: DEV_GATEWAY_SESSION, useValue: gateway },
      ...(shardSession ? [
        { provide: COMMUNICATION_SESSION, useValue: shardSession },
        { provide: DRIVE_ADAPTER, useValue: new GatewayDrive(shardSession) },
        UploadQueue,
        SyncEngine,
      ] : [{ provide: SyncEngine, useValue: { syncNow } }]),
      ReadingPilotService,
      Repo,
    ], TestBed.inject(EnvironmentInjector));
    devices.push({ injector, db });
    return { db, repo: injector.get(Repo), pilot: injector.get(ReadingPilotService), syncNow, engine: injector.get(SyncEngine) };
  }

  beforeEach(() => {
    now = 1000;
    online = true;
    loseAck = false;
    failRead = false;
    acknowledgeShards = true;
    pageSize = Infinity;
    expireCursor = false;
    gatewayEmail = email;
    switchOnRead = false;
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

  it('imports the remaining journal and local edits before switching to standard shard sync', async () => {
    const a = device('a');
    records.set('remote-note', { kind: 'annotation', bookId, recordId: 'remote-note', writerId: 'other', modifiedAt: 500, deleted: false,
      payload: { type: 'note', body: 'Remote note', tags: [], createdAt: 500 } });
    records.set('remote-place', { kind: 'position', bookId, recordId: bookId, writerId: 'other', modifiedAt: 500, deleted: false,
      payload: { format: 'pdf', page: 9, offset: 0, zoom: 1, view: 'page' } });
    await a.repo.put<Annotation>('annotations', { id: 'local-note', bookId, type: 'note', body: 'Unsynced local edit', tags: [], createdAt: now });
    await a.pilot.syncNow(); // Capture pending edits with no time elapsed to dispatch them.
    expect((await a.db.readingPilot.get([reader, bookId]))?.pending).toHaveLength(1);
    await a.pilot.migrateToShards();
    expect(getDevicePref(readingPilotPreference, null)).toBeNull();
    expect(await a.db.annotations.get('local-note')).toMatchObject({ body: 'Unsynced local edit' });
    expect(await a.db.annotations.get('remote-note')).toMatchObject({ body: 'Remote note' });
    expect(await a.db.positions.get(bookId + ':other')).toMatchObject({ page: 9 });
    expect(await a.db.readingPilot.get([reader, bookId])).toMatchObject({ migration: { imported: true } });
    const positionShard = shardFor('positions', { id: bookId + ':other', bookId } as never);
    expect(await a.db.syncState.get(positionShard)).toMatchObject({ dirty: false, remoteId: positionShard });
    expect(a.syncNow).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(0);
  });

  it('does not disable the pilot on a failed journal fetch and resumes the durable migration later', async () => {
    const a = device('a');
    await a.repo.put<Annotation>('annotations', { id: 'local', bookId, type: 'note', body: 'Local', tags: [], createdAt: now });
    failRead = true;
    await expect(a.pilot.migrateToShards()).rejects.toThrow('Synthetic network failure');
    expect(getDevicePref(readingPilotPreference, null)).toMatchObject({ reader, bookId });
    expect(await a.db.readingPilot.get([reader, bookId])).toMatchObject({ migration: { imported: false } });
    expect(a.syncNow).not.toHaveBeenCalled();
    failRead = false;
    acknowledgeShards = false;
    await a.pilot.migrateToShards();
    expect(getDevicePref(readingPilotPreference, null)).toBeNull();
    expect(await a.db.syncState.get(`book-${bookId}.json`)).toMatchObject({ dirty: true });
    expect(await a.db.annotations.get('local')).toMatchObject({ body: 'Local' });
    expect(a.pilot.status()).toContain('waiting to confirm');
  });
  it('recovers a pending operation from the durable pilot outbox before migration', async () => {
    const a = device('a');
    await a.db.readingPilot.put({ scope: [reader, bookId], seen: {}, published: {}, pending: [{
      dueAt: now, dispatched: false, rejected: true,
      record: { opId: 'pending', kind: 'annotation', bookId, recordId: 'pending-note', modifiedAt: now, deleted: false,
        payload: { type: 'note', body: 'Recovered from outbox', tags: [], createdAt: now } },
    }] });
    await a.pilot.migrateToShards();
    expect(await a.db.annotations.get('pending-note')).toMatchObject({ body: 'Recovered from outbox', updatedAt: now, deviceId: 'a' });
    expect((await a.db.readingPilot.get([reader, bookId]))?.pending).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });
  it('persists the snapshot cursor, recovers expiry and drains all pages before disabling the pilot', async () => {
    pageSize = 1;
    const a = device('a');
    for (let index = 0; index < 5; index++) records.set(`op-${index}`, {
      kind: 'annotation', bookId, recordId: `note-${index}`, writerId: 'remote', modifiedAt: 500 + index, deleted: false,
      payload: { type: 'note', body: `Note ${index}`, tags: [], createdAt: 500 + index },
    });
    await a.pilot.migrateToShards();
    expect(getDevicePref(readingPilotPreference, null)).toMatchObject({ reader });
    expect(await a.db.readingPilot.get([reader, bookId])).toMatchObject({ migration: { cursor: { kind: 'snapshot', value: '4' }, imported: false } });
    expect(a.syncNow).not.toHaveBeenCalled();
    expireCursor = true;
    await a.pilot.migrateToShards();
    expect(getDevicePref(readingPilotPreference, null)).toMatchObject({ reader });
    await a.pilot.migrateToShards();
    expect(await a.db.annotations.count()).toBe(5);
    expect(getDevicePref(readingPilotPreference, null)).toBeNull();
    expect(a.syncNow).toHaveBeenCalledTimes(1);
  });

  it('rejects journal records if the account changes during the migration fetch', async () => {
    const a = device('a');
    records.set('remote', { kind: 'annotation', bookId, recordId: 'remote', writerId: 'other', modifiedAt: 500, deleted: false,
      payload: { type: 'note', body: 'Synthetic', tags: [], createdAt: 500 } });
    switchOnRead = true;
    await expect(a.pilot.migrateToShards()).rejects.toThrow('pilot account changed');
    expect(await a.db.annotations.count()).toBe(0);
    expect(await a.db.syncState.count()).toBe(0);
    expect(getDevicePref(readingPilotPreference, null)).toMatchObject({ reader });
  });

  it('moves journal records into actual Gateway CAS shards and pulls them on another device', async () => {
    const stored = new Map<string, { rev: number; text: string }>();
    let revision = 0;
    const session: CommunicationSession = {
      accountId: () => 'synthetic-account',
      async request(path, init) {
        if (path === '/v1/sync/state') return Response.json({ revision, shards: Object.fromEntries(
          [...stored].map(([name, value]) => [name, { rev: value.rev, size: value.text.length }]),
        ) });
        function write(name: string, baseRev: number, text: string) {
          const current = stored.get(name)?.rev ?? 0;
          if (baseRev !== current) return { name, status: 409, rev: current };
          stored.set(name, { rev: current + 1, text });
          revision++;
          return { name, status: 200, rev: current + 1 };
        }
        if (path === '/v1/sync/batch') {
          const body = JSON.parse(String(init?.body)) as { writes: { name: string; baseRev: number; content: object }[] };
          const results = body.writes.map(item => write(item.name, item.baseRev, JSON.stringify(item.content)));
          return Response.json({ results, revision });
        }
        const name = decodeURIComponent(path.slice('/v1/sync/shards/'.length));
        if (init?.method === 'PUT') {
          const result = write(name, Number(new Headers(init.headers).get('If-Match')?.replaceAll('"', '')), String(init.body));
          return Response.json({ rev: result.rev, revision }, { status: result.status });
        }
        const value = stored.get(name);
        return value ? new Response(value.text, { headers: { ETag: `"${value.rev}"` } }) : new Response(null, { status: 404 });
      },
    };
    const a = device('a', session);
    records.set('place', { kind: 'position', bookId, recordId: bookId, writerId: 'other', modifiedAt: 500, deleted: false,
      payload: { format: 'pdf', page: 13, offset: 0, zoom: 1, view: 'page' } });
    records.set('annotation', { kind: 'annotation', bookId, recordId: 'note', writerId: 'other', modifiedAt: 600, deleted: false,
      payload: { type: 'note', body: 'Retained note', tags: [], createdAt: 600 } });
    records.set('deleted', { kind: 'annotation', bookId, recordId: 'deleted', writerId: 'other', modifiedAt: 700, deleted: true });
    await a.pilot.migrateToShards();
    expect(a.pilot.status()).toContain('confirmed');
    expect(stored.get(shardFor('positions', { bookId, id: bookId + ':other' } as never))).toBeDefined();
    const b = device('b', session);
    await b.engine.syncNow();
    expect(await b.db.positions.get(bookId + ':other')).toMatchObject({ page: 13 });
    expect(await b.db.annotations.get('note')).toMatchObject({ body: 'Retained note' });
    expect(await b.db.annotations.get('deleted')).toMatchObject({ deleted: true, updatedAt: 700 });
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
