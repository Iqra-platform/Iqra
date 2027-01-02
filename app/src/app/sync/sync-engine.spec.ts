import { COPY } from '../ui/copy';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { EMPTY } from 'rxjs';
import { COMMUNICATION_SESSION, type CommunicationSession } from '../communication/communication';
import { PositionService } from '../reader/position.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApi } from '../auth/auth.service';
import { FakeAuthService } from '../auth/fake-auth.service';
import { CLOCK } from '../core/clock';
import { DB, IqraDb } from '../core/db';
import { DEVICE_ID } from '../core/ids';
import type { Annotation, Book, Category, Goal, ID, Position, ReadingImport, ReadMark, ReadingSession, ReviewItem, Settings } from '../core/models';
import { Repo } from '../core/repo';
import { UploadQueue } from '../books/upload-queue';
import { DRIVE_ADAPTER, DriveAuthError, type DriveAdapter } from './drive-adapter';
import { GatewayDrive } from './gateway-drive';
import { SyncScheduler } from './sync-scheduler';
import { FakeDrive } from './fake-drive';
import { SyncEngine } from './sync-engine';
import { devicePrefKey } from '../core/device-prefs';
import { RemoteConfig } from '../core/remote-config';
import type { ShardDoc } from './shards';

interface Device {
  db: IqraDb;
  clock: { t: number };
  auth: FakeAuthService;
  repo: Repo;
  engine: SyncEngine;
  injector: EnvironmentInjector;
}

const devices: Device[] = [];

/** One simulated device: its own database, clock, device id and sync engine, sharing one Drive. */
function makeDevice(name: string, deviceId: string, drive: DriveAdapter, session?: CommunicationSession): Device {
  const db = new IqraDb(name);
  const clock = { t: 1000 };
  const auth = new FakeAuthService();
  const injector = createEnvironmentInjector(
    [
      { provide: DB, useValue: db },
      { provide: CLOCK, useValue: { now: () => clock.t } },
      { provide: DEVICE_ID, useValue: deviceId },
      { provide: DRIVE_ADAPTER, useValue: drive },
      { provide: AuthApi, useValue: auth },
      Repo,
      UploadQueue,
      SyncEngine,
      PositionService,
      SyncScheduler,
      { provide: Router, useValue: { events: EMPTY } },
      ...(session ? [{ provide: COMMUNICATION_SESSION, useValue: session }] : []),
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const device: Device = { db, clock, auth, repo: injector.get(Repo), engine: injector.get(SyncEngine), injector };
  device.engine.start();
  devices.push(device);
  return device;
}

function bookDraft(id: ID, overrides: Partial<Book> = {}): Omit<Book, 'updatedAt' | 'deviceId'> {
  return {
    id,
    title: 'Sample',
    author: 'Author',
    driveFileId: `drive-${id}`,
    fileName: 'sample.pdf',
    sizeBytes: 1,
    sha256: `sha-${id}`,
    pageCount: 3,
    outline: [],
    language: 'en',
    direction: 'ltr',
    addedAt: 1,
    status: 'to-read',
    categoryIds: [],
    tags: [],
    progressMode: 'last-page',
    pageMode: 'swipe',
    lastPageReached: 0,
    ...overrides,
  };
}

/** Reads one shard file from the fake Drive, as another device would see it. */
async function remoteShard(drive: FakeDrive, name: string): Promise<ShardDoc> {
  const file = (await drive.listAppData()).find((f) => f.name === name);
  if (!file) throw new Error(`${name} is not on Drive`);
  return JSON.parse(await drive.readText(file.id)) as ShardDoc;
}

/** Makes the next write to Drive fail with a DriveAuthError, after the pull has already succeeded. */
function failNextWrite(drive: FakeDrive, error: Error): void {
  const write = drive.writeAppDataJson.bind(drive);
  vi.spyOn(drive, 'writeAppDataJson').mockImplementationOnce((name, json, fileId) => {
    drive.failNext(error);
    return write(name, json, fileId);
  });
}

/** Synthetic revisioned Gateway shared by independent simulated devices. */
function makeGatewayFixture() {
  const shards = new Map<string, { rev: number; text: string }>();
  let revision = 0;
  const requests: { method: string; name: string; baseRev?: number; status?: number }[] = [];
  const hooks: { beforeWrite?: (name: string) => Promise<void>; failWrite?: (name: string) => number | undefined; failRead?: (name: string) => boolean } = {};
  async function write(name: string, baseRev: number, text: string) {
    await hooks.beforeWrite?.(name);
    const current = shards.get(name);
    const status = hooks.failWrite?.(name) ?? (baseRev !== (current?.rev ?? 0) ? 409 : 200);
    requests.push({ method: 'WRITE', name, baseRev, status });
    if (status === 409) return { name, status, rev: current?.rev ?? 0 };
    if (status !== 200) return { name, status };
    const rev = (current?.rev ?? 0) + 1;
    shards.set(name, { rev, text });
    revision++;
    return { name, status, rev };
  }
  const session: CommunicationSession = {
    accountId: () => 'synthetic-reader',
    request: async (path, init) => {
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      if (path === '/v1/sync/state') {
        const unchanged = headers.get('If-None-Match') === `"${revision}"`;
        requests.push({ method, name: 'state', status: unchanged ? 304 : 200 });
        if (unchanged) return new Response(null, { status: 304 });
        return Response.json({ revision, shards: Object.fromEntries(
          [...shards].map(([name, shard]) => [name, { rev: shard.rev, size: shard.text.length }]),
        ) });
      }
      if (path === '/v1/sync/batch' && method === 'POST') {
        requests.push({ method, name: 'batch' });
        const { writes } = JSON.parse(String(init?.body)) as { writes: { name: string; baseRev: number; content: ShardDoc }[] };
        const results = [];
        for (const entry of writes) results.push(await write(entry.name, entry.baseRev, JSON.stringify(entry.content)));
        return Response.json({ results, revision });
      }
      if (!path.startsWith('/v1/sync/shards/')) throw new Error(`Unexpected request: ${path}`);
      const name = decodeURIComponent(path.slice('/v1/sync/shards/'.length));
      const current = shards.get(name);
      if (method === 'GET') {
        requests.push({ method, name });
        if (hooks.failRead?.(name)) return new Response(null, { status: 503 });
        return current ? new Response(current.text, { headers: { ETag: `"${current.rev}"` } }) : new Response(null, { status: 404 });
      }
      if (method === 'PUT') {
        const baseRev = Number(headers.get('If-Match')?.replaceAll('"', ''));
        const result = await write(name, baseRev, String(init?.body));
        return Response.json({ rev: result.rev, revision }, { status: result.status });
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    },
  };
  return { session, requests, shards, hooks };
}
describe('SyncEngine', () => {
  let drive: FakeDrive;
  let a: Device;
  let b: Device;

  beforeEach(async () => {
    // Pass budgets and a remote config are kept per device; each test starts from the bundled defaults.
    for (const key of ['syncAutoPasses', 'remoteConfig']) localStorage.removeItem(devicePrefKey(key));
    drive = new FakeDrive();
    a = makeDevice('iqra-a', 'device-a', drive);
    b = makeDevice('iqra-b', 'device-b', drive);
    await a.auth.signIn();
    await b.auth.signIn();
  });

  afterEach(async () => {
    vi.useRealTimers();
    for (const device of devices.splice(0)) {
      device.injector.destroy();
      await device.db.delete();
    }
    vi.restoreAllMocks();
  });

  it('carries a book from device A to device B with its updatedAt', async () => {
    a.clock.t = 10;
    await a.repo.put<Book>('books', bookDraft('b1'));

    await a.engine.syncNow();
    expect(a.engine.status()).toBe('synced');
    expect((await drive.listAppData()).map((f) => f.name)).toContain('library.json');

    await b.engine.syncNow();
    const onB = await b.db.books.get('b1');
    expect(onB?.title).toBe('Sample');
    expect(onB?.updatedAt).toBe(10);
  });

  it('syncs kept imports in their own shard and retains deletion receipts for future imports', async () => {
    await a.repo.put<ReadingImport>('readingImports', {
      id: 'import-test', source: 'kindle', sourceBook: 'source-book', title: 'Unlinked title', kind: 'note', body: 'Kept note',
    });
    await a.engine.syncNow();
    expect((await remoteShard(drive, 'reading-imports.json')).tables.readingImports?.[0]?.['body']).toBe('Kept note');
    await b.engine.syncNow();
    expect(await b.db.readingImports.get('import-test')).toMatchObject({ title: 'Unlinked title' });
    b.clock.t = 2000;
    await b.repo.put<ReadingImport>('readingImports', {
      id: 'import-test', source: 'kindle', sourceBook: '', title: '', kind: 'note', deleted: true,
    });
    await b.engine.syncNow();
    a.clock.t = 200 * 864e5;
    await a.engine.syncNow();
    expect(await a.db.readingImports.get('import-test')).toMatchObject({ deleted: true, title: '' });
    expect((await remoteShard(drive, 'reading-imports.json')).tables.readingImports).toMatchObject([{ deleted: true }]);
  });

  it('syncs EPUB data between new clients while a PDF-only client edits its library', async () => {
    const epub = 'epub-book';
    const anchor = { version: 1 as const, path: 'OPS/chapter.xhtml', offset: 24 };
    await a.repo.put<Book>('books', bookDraft(epub, { format: 'epub', fileName: 'book.epub', lastPageReached: 1.5 }));
    await a.repo.put<Book>('books', bookDraft('pdf-book'));
    await a.repo.put<Position>('positions', { id: `${epub}:device-a`, bookId: epub, page: 2, offset: .5, view: 'reflow', zoom: 1, epub: anchor });
    await a.repo.put<Annotation>('annotations', { id: 'note', type: 'note', bookId: epub, page: 2, body: 'A note', createdAt: 1, tags: [], epub: { ...anchor, end: 31, quote: 'passage', prefix: '', suffix: '' } });
    await a.repo.put<ReadingSession>('sessions', { id: 'time', bookId: epub, startedAt: 1, endedAt: 6001, activeMs: 6000, pagesRead: [] });
    await a.engine.syncNow();

    const list = drive.listAppData.bind(drive);
    // v1.8.0 ignores every name outside this pattern.
    const oldNames = /^(library|review|book-.+|sessions-\d{4}-\d{2})\.json$/;
    const olderClient = vi.spyOn(drive, 'listAppData').mockImplementation(async () => (await list()).filter((file) => oldNames.test(file.name)));
    await b.engine.syncNow();
    expect((await b.db.books.toArray()).map((book) => book.id)).toEqual(['pdf-book']);
    b.clock.t = 2000;
    await b.repo.update<Book>('books', 'pdf-book', () => ({ title: 'Renamed PDF' }));
    await b.engine.syncNow();
    olderClient.mockRestore();

    const newDevice = makeDevice('iqra-epub-new', 'device-c', drive);
    await newDevice.auth.signIn();
    await newDevice.engine.syncNow();
    expect(await newDevice.db.books.get('pdf-book')).toMatchObject({ title: 'Renamed PDF' });
    expect(await newDevice.db.books.get(epub)).toMatchObject({ format: 'epub', lastPageReached: 1.5 });
    expect(await newDevice.db.positions.get(`${epub}:device-a`)).toMatchObject({ epub: anchor });
    expect(await newDevice.db.annotations.get('note')).toMatchObject({ body: 'A note', epub: { quote: 'passage' } });
    expect(await newDevice.db.sessions.get('time')).toMatchObject({ activeMs: 6000, pagesRead: [] });
  });

  it('syncs the language notebook as review.json, the newer edit wins and a delete stays deleted', async () => {
    const item = (over: Partial<ReviewItem> = {}) => ({
      id: 'r1', text: 'book', translation: 'كتاب', kind: 'word' as const, sourceLang: 'en' as const, bookId: 'b1', page: 2, context: '',
      srs: { due: 1, intervalDays: 0, ease: 2.5, reps: 0, lapses: 0 }, createdAt: 1, ...over,
    });
    a.clock.t = 10;
    await a.repo.put<ReviewItem>('review', item());
    await a.engine.syncNow();
    expect((await drive.listAppData()).map((f) => f.name)).toContain('review.json');
    await b.engine.syncNow();
    expect((await b.db.review.get('r1'))?.translation).toBe('كتاب');

    b.clock.t = 20;
    await b.repo.put<ReviewItem>('review', item({ translation: 'الكتاب' }));
    await b.engine.syncNow();
    a.clock.t = 30;
    await a.engine.syncNow();
    expect((await a.db.review.get('r1'))?.translation).toBe('الكتاب');

    a.clock.t = 40;
    await a.repo.softDelete('review', 'r1');
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect((await b.db.review.get('r1'))?.deleted).toBe(true);
  });

  it('keeps B\'s title when A and B edit the same book in turn', async () => {
    a.clock.t = 1;
    await a.repo.put<Book>('books', bookDraft('b1', { title: 'Original' }));
    await a.engine.syncNow();
    await b.engine.syncNow();

    a.clock.t = 10;
    await a.repo.put<Book>('books', { ...(await a.db.books.get('b1'))!, title: 'From A' });
    await a.engine.syncNow();

    b.clock.t = 20;
    await b.repo.put<Book>('books', { ...(await b.db.books.get('b1'))!, title: 'From B' });
    await b.engine.syncNow();

    await a.engine.syncNow();
    expect((await a.db.books.get('b1'))?.title).toBe('From B');
    expect((await b.db.books.get('b1'))?.title).toBe('From B');
  });

  it('annotations converge: both devices keep both, the newer edit wins, a soft-delete stays deleted', async () => {
    a.clock.t = 1;
    await a.repo.put<Book>('books', bookDraft('b1'));
    await a.engine.syncNow();
    await b.engine.syncNow();

    const note = (id: string, body: string): Omit<Annotation, 'updatedAt' | 'deviceId'> => ({
      id, bookId: 'b1', type: 'note', page: 1, body, tags: [], createdAt: 5,
    });
    const live = async (device: Device) =>
      (await device.db.annotations.where('bookId').equals('b1').toArray()).filter((n) => !n.deleted);

    // Each device adds a different annotation to the same book while the other is not looking.
    a.clock.t = 10;
    await a.repo.put<Annotation>('annotations', note('an-a', 'from A'));
    b.clock.t = 11;
    await b.repo.put<Annotation>('annotations', note('an-b', 'from B'));
    await syncRounds(2);
    for (const device of [a, b]) expect((await live(device)).map((n) => n.id).sort()).toEqual(['an-a', 'an-b']);

    // Both edit an-a; the edit with the newer updatedAt wins on both, whichever device syncs first.
    a.clock.t = 1000;
    await a.repo.put<Annotation>('annotations', { ...(await a.db.annotations.get('an-a'))!, body: 'A edit (older)' });
    b.clock.t = 2000;
    await b.repo.put<Annotation>('annotations', { ...(await b.db.annotations.get('an-a'))!, body: 'B edit (newer)' });
    await syncRounds(2);
    for (const device of [a, b]) expect((await device.db.annotations.get('an-a'))?.body).toBe('B edit (newer)');

    // A soft-deleted annotation stays deleted on both, and never reappears from the other device's old copy.
    a.clock.t = 3000;
    await a.repo.softDelete('annotations', 'an-b');
    await syncRounds(3);
    for (const device of [a, b]) {
      expect((await live(device)).map((n) => n.id)).toEqual(['an-a']);
      expect((await device.db.annotations.get('an-b'))?.deleted).toBe(true);
    }
  });

  it('progress records converge: both devices keep both sessions, the newer goal and the newer read mark win', async () => {
    a.clock.t = 1;
    await a.repo.put<Book>('books', bookDraft('b1'));
    await syncRounds(2);

    // Two sessions written offline, one per device, never overwrite each other.
    const session = (id: string, startedAt: number): Omit<ReadingSession, 'updatedAt' | 'deviceId'> => ({
      id, bookId: 'b1', startedAt, endedAt: startedAt + 60_000, activeMs: 60_000, pagesRead: [1, 2],
    });
    a.clock.t = 10;
    await a.repo.put<ReadingSession>('sessions', session('s-a', 5));
    b.clock.t = 11;
    await b.repo.put<ReadingSession>('sessions', session('s-b', 6));
    await syncRounds(2);
    for (const device of [a, b]) {
      expect((await device.db.sessions.toArray()).map((s) => s.id).sort()).toEqual(['s-a', 's-b']);
    }

    // A goal edited on both converges to the newer edit.
    a.clock.t = 20;
    await a.repo.put<Goal>('goals', { id: 'g1', categoryId: null, measure: 'pages', target: 50 });
    await syncRounds(2);
    a.clock.t = 1000;
    await a.repo.put<Goal>('goals', { ...(await a.db.goals.get('g1'))!, target: 60 });
    b.clock.t = 2000;
    await b.repo.put<Goal>('goals', { ...(await b.db.goals.get('g1'))!, target: 70 });
    await syncRounds(2);
    for (const device of [a, b]) expect((await device.db.goals.get('g1'))?.target).toBe(70);

    // A read mark toggled on both converges by the newest updatedAt.
    const mark = (read: boolean): Omit<ReadMark, 'updatedAt' | 'deviceId'> => ({ id: 'b1:4', bookId: 'b1', page: 4, read });
    a.clock.t = 3000;
    await a.repo.put<ReadMark>('readMarks', mark(true));
    await syncRounds(2);
    a.clock.t = 4000;
    await a.repo.put<ReadMark>('readMarks', mark(false));
    b.clock.t = 5000;
    await b.repo.put<ReadMark>('readMarks', mark(true));
    await syncRounds(2);
    for (const device of [a, b]) expect((await device.db.readMarks.get('b1:4'))?.read).toBe(true);
  });

  it('pauses on a DriveAuthError during push, keeps dirty, and pushes after reconnecting', async () => {
    await a.repo.put<Book>('books', bookDraft('b1'));
    const markExpired = vi.spyOn(a.auth, 'markExpired');
    failNextWrite(drive, new DriveAuthError());

    await a.engine.syncNow();

    expect(a.engine.status()).toBe('paused');
    expect(markExpired).toHaveBeenCalled();
    expect((await a.db.syncState.get('library.json'))?.dirty).toBe(true);

    await a.auth.reconnect();
    await a.engine.syncNow();

    expect((await a.db.syncState.get('library.json'))?.dirty).toBe(false);
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.books?.map((r) => r.id)).toEqual(['b1']);
  });

  it('marks an unreadable library.json as an error, never writes it, and still syncs other shards', async () => {
    await drive.writeAppDataJson('library.json', '{not json');
    await a.repo.put<Book>('books', bookDraft('b1'));
    await a.repo.put<Annotation>('annotations', { id: 'an1', bookId: 'x', type: 'bookmark', tags: [], createdAt: 1 });

    await expect(a.engine.syncNow()).resolves.toBeUndefined();

    expect(a.engine.status()).toBe('error');
    expect(a.engine.lastError()).toContain('library.json');
    const libraryFile = (await drive.listAppData()).find((f) => f.name === 'library.json')!;
    expect(await drive.readText(libraryFile.id)).toBe('{not json');
    const bookShard = await remoteShard(drive, 'book-x.json');
    expect(bookShard.tables.annotations?.map((r) => r.id)).toEqual(['an1']);
  });

  it('keeps one live copy of a duplicate book and queues the dropped PDF for deletion', async () => {
    a.clock.t = 1;
    await a.repo.put<Book>('books', bookDraft('ba', { sha256: 'h', addedAt: 1, driveFileId: 'drive-a' }));
    b.clock.t = 2;
    await b.repo.put<Book>('books', bookDraft('bb', { sha256: 'h', addedAt: 2, driveFileId: 'drive-b' }));

    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.engine.syncNow();

    const live = (await a.db.books.toArray()).filter((book) => !book.deleted);
    expect(live.map((book) => ({ id: book.id, addedAt: book.addedAt }))).toEqual([{ id: 'ba', addedAt: 1 }]);
    // B's own duplicate pass decided the drop, so B queues the PDF. A only pulled the tombstone.
    expect((await b.db.pendingDriveDeletes.toArray()).map((p) => p.fileId)).toContain('drive-b');
    expect(await a.db.pendingDriveDeletes.toArray()).toEqual([]);
  });

  /** Imports a book offline: the record, its PDF blob and the pending upload, as ImportService does. */
  async function importOffline(device: Device, id: ID, annotationId: string): Promise<void> {
    await device.repo.put<Book>('books', bookDraft(id, { sha256: 'same', addedAt: 1, driveFileId: '' }));
    await device.db.bookFiles.put({ bookId: id, blob: new Blob([`pdf-${id}`]), sizeBytes: 1, savedAt: 1 });
    await device.db.pendingUploads.put({ id: `up-${id}`, bookId: id, kind: 'pdf', attempts: 0 });
    await device.repo.put<Annotation>('annotations', { id: annotationId, bookId: id, type: 'bookmark', tags: [], createdAt: 1 });
  }

  /** Blobs read back from fake-indexeddb are not real Blobs; FakeDrive needs a real one. Returns the upload spy. */
  function trackUploads() {
    const pdf = drive.uploadBook.bind(drive);
    const cover = drive.writeAppDataBlob.bind(drive);
    vi.spyOn(drive, 'writeAppDataBlob').mockImplementation((name, _blob, id) => cover(name, new Blob(['cover']), id));
    return vi.spyOn(drive, 'uploadBook').mockImplementation((_blob, ...rest) => pdf(new Blob(['pdf']), ...rest));
  }

  /** Syncs both devices in turn, with each clock moving on so later writes are later. */
  async function syncRounds(rounds: number): Promise<void> {
    for (let i = 0; i < rounds; i++) {
      for (const device of [a, b]) {
        device.clock.t += 100;
        await device.engine.syncNow();
      }
    }
  }

  async function liveBooks(device: Device): Promise<Book[]> {
    return (await device.db.books.toArray()).filter((book) => !book.deleted);
  }

  it('N1a: two devices import the same PDF and both upload; one book, its file and notes survive', async () => {
    trackUploads();
    await importOffline(a, 'ba', 'an-a');
    await importOffline(b, 'bb', 'an-b');
    await a.injector.get(UploadQueue).run();
    await b.injector.get(UploadQueue).run();
    expect((await a.db.books.get('ba'))?.driveFileId).not.toBe('');
    expect((await b.db.books.get('bb'))?.driveFileId).not.toBe('');

    await syncRounds(4);

    for (const device of [a, b]) {
      const live = await liveBooks(device);
      expect(live.map((book) => book.id)).toEqual(['ba']);
      await expect(drive.downloadBlob(live[0].driveFileId)).resolves.toBeInstanceOf(Blob);
      const notes = await device.db.annotations.where('bookId').equals('ba').toArray();
      expect(notes.filter((n) => !n.deleted).map((n) => n.id).sort()).toEqual(['an-a', 'an-b']);
    }
  });

  it('N1b: the kept book takes over the dropped book\'s file ids; the file is kept and not uploaded twice', async () => {
    const upload = trackUploads();
    await importOffline(a, 'ba', 'an-a');
    await importOffline(b, 'bb', 'an-b');
    await b.db.covers.put({ bookId: 'bb', blob: new Blob(['cover']) });
    await b.db.pendingUploads.put({ id: 'up-cover-bb', bookId: 'bb', kind: 'cover', attempts: 0 });
    await b.injector.get(UploadQueue).run();
    const uploaded = await b.db.books.get('bb');
    expect(uploaded?.driveFileId).not.toBe('');
    expect(uploaded?.coverFileId).toBeTruthy();
    await b.engine.syncNow();

    // A has not uploaded. Its duplicate pass keeps ba and takes over bb's ids.
    await a.engine.syncNow();
    const kept = await a.db.books.get('ba');
    expect(kept?.driveFileId).toBe(uploaded?.driveFileId);
    expect(kept?.coverFileId).toBe(uploaded?.coverFileId);
    expect(await a.db.pendingDriveDeletes.toArray()).toEqual([]);

    // The pending PDF upload on A is dropped, since ba now has a file.
    upload.mockClear();
    await a.injector.get(UploadQueue).run();
    expect(upload).not.toHaveBeenCalled();
    expect(await a.db.pendingUploads.where('bookId').equals('ba').count()).toBe(0);

    await syncRounds(3);
    for (const device of [a, b]) {
      const live = await liveBooks(device);
      expect(live.map((book) => book.id)).toEqual(['ba']);
      await expect(drive.downloadBlob(live[0].driveFileId)).resolves.toBeInstanceOf(Blob);
    }
  });

  it('N1c: with neither uploaded, one book remains and it uploads once', async () => {
    const upload = trackUploads();
    await importOffline(a, 'ba', 'an-a');
    await importOffline(b, 'bb', 'an-b');
    await syncRounds(3);
    expect((await liveBooks(a)).map((book) => book.id)).toEqual(['ba']);
    expect((await liveBooks(b)).map((book) => book.id)).toEqual(['ba']);

    await a.injector.get(UploadQueue).run();
    await b.injector.get(UploadQueue).run();
    await syncRounds(3);

    expect(upload).toHaveBeenCalledTimes(1);
    const live = await liveBooks(b);
    expect(live[0].driveFileId).not.toBe('');
    await expect(drive.downloadBlob(live[0].driveFileId)).resolves.toBeInstanceOf(Blob);
  });

  it('does not queue a Drive delete when a device pulls a tombstoned book', async () => {
    await a.repo.put<Book>('books', bookDraft('b1', { driveFileId: 'drive-b1' }));
    await a.engine.syncNow();
    await a.repo.softDelete('books', 'b1');
    await a.engine.syncNow();

    await b.engine.syncNow();

    expect((await b.db.books.get('b1'))?.deleted).toBe(true);
    expect(await b.db.pendingDriveDeletes.toArray()).toEqual([]);
  });

  it('merges two Drive files with the same shard name and leaves one', async () => {
    await drive.writeAppDataJson('library.json', JSON.stringify({ schemaVersion: 1, tables: { books: [{ ...bookDraft('b1'), updatedAt: 5, deviceId: 'x' }] } }));
    await drive.writeAppDataJson('library.json', JSON.stringify({ schemaVersion: 1, tables: { books: [{ ...bookDraft('b2'), updatedAt: 6, deviceId: 'y' }] } }));

    await a.engine.syncNow();

    expect(a.engine.status()).toBe('synced');
    expect((await a.db.books.toArray()).map((book) => book.id).sort()).toEqual(['b1', 'b2']);
    const libraries = (await drive.listAppData()).filter((f) => f.name === 'library.json');
    expect(libraries).toHaveLength(1);
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.books?.map((r) => r.id).sort()).toEqual(['b1', 'b2']);
  });

  it('is offline with no adapter calls when navigator.onLine is false', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const listAppData = vi.spyOn(drive, 'listAppData');
    const readText = vi.spyOn(drive, 'readText');
    const writeAppDataJson = vi.spyOn(drive, 'writeAppDataJson');
    const deleteFile = vi.spyOn(drive, 'deleteFile');

    await a.repo.put<Book>('books', bookDraft('b1'));
    await a.engine.syncNow();

    expect(a.engine.status()).toBe('offline');
    expect(listAppData).not.toHaveBeenCalled();
    expect(readText).not.toHaveBeenCalled();
    expect(writeAppDataJson).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('recreates a shard file that was deleted from Drive and reports synced', async () => {
    await a.repo.put<Book>('books', bookDraft('b1', { title: 'Before' }));
    await a.engine.syncNow();
    const file = (await drive.listAppData()).find((f) => f.name === 'library.json')!;
    await drive.deleteFile(file.id);

    await a.repo.put<Book>('books', { ...(await a.db.books.get('b1'))!, title: 'After' });
    await a.engine.syncNow();

    expect(a.engine.status()).toBe('synced');
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.books?.[0]).toMatchObject({ id: 'b1', title: 'After' });
  });

  it('abandons a run that stalls for five minutes and syncs again on the next call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(drive, 'listAppData').mockReturnValueOnce(new Promise(() => {}));

    const stalled = a.engine.syncNow();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await stalled;

    expect(a.engine.status()).toBe('error');
    expect(a.engine.lastError()).toBe(COPY.sync.timedOut);

    await a.engine.syncNow();
    expect(a.engine.status()).toBe('synced');
  });

  it('abandons a stalled run after two minutes, long before a phone would give up on the tab', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(drive, 'listAppData').mockReturnValueOnce(new Promise(() => {}));

    const stalled = a.engine.syncNow();
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    await stalled;

    expect(a.engine.lastError()).toBe(COPY.sync.timedOut);
    await a.engine.syncNow();
    expect(a.engine.status()).toBe('synced');
  });

  it('resume() does not wait forever for a silent token renewal that never answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await a.auth.signIn();
    vi.spyOn(a.auth, 'trySilent').mockReturnValue(new Promise(() => {}));
    vi.spyOn(a.auth, 'token').mockReturnValueOnce(null);

    const resumed = a.engine.resume();
    await vi.advanceTimersByTimeAsync(30_000);
    await resumed;

    expect(a.engine.status()).toBe('synced');
  });

  /** Moves the device's clock and the fake timers together, as time passes in the app. */
  async function wait(device: Device, ms: number): Promise<void> {
    device.clock.t += ms;
    await vi.advanceTimersByTimeAsync(ms);
  }

  const settingsRec = (theme: Settings['readerTheme']): Omit<Settings, 'updatedAt' | 'deviceId'> => ({
    id: 'settings',
    defaultProgressMode: 'last-page',
    defaultPageMode: 'swipe',
    defaultView: 'page',
    readerTheme: theme,
    weekStartsOn: 6,
    reminders: {},
    cardDirection: 'mixed',
  });

  it('stays pending and syncs again when a change lands during a run', async () => {
    await a.repo.put<Book>('books', bookDraft('b1'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const write = drive.writeAppDataJson.bind(drive);
    let injected = false;
    vi.spyOn(drive, 'writeAppDataJson').mockImplementation(async (name, json, fileId) => {
      // The write has already been merged, so this record misses the file the run uploads.
      if (!injected) {
        injected = true;
        await a.repo.put<Book>('books', bookDraft('b2'));
      }
      return write(name, json, fileId);
    });

    await a.engine.syncNow();
    expect(a.engine.status()).toBe('pending');

    // b2 is a book added just now: the library's urgent 2 s debounce applies.
    await wait(a, 3000);
    await vi.waitFor(() => expect(a.engine.status()).toBe('synced'));
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.books?.map((r) => r.id).sort()).toEqual(['b1', 'b2']);
  });

  it('a settings change starts a pass by itself after its 5 s debounce, and only then', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const listAppData = vi.spyOn(drive, 'listAppData');
    await a.repo.put<Settings>('settings', settingsRec('night'));
    await wait(a, 4900);
    expect(listAppData).not.toHaveBeenCalled();
    expect(a.engine.status()).toBe('pending');
    await wait(a, 200);
    await vi.waitFor(() => expect(a.engine.status()).toBe('synced'));
    expect(listAppData).toHaveBeenCalled();
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.settings?.map((r) => r.id)).toEqual(['settings']);
  });

  it('a burst of settings changes is one pass: the debounce restarts on each change', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const listAppData = vi.spyOn(drive, 'listAppData');
    for (const theme of ['night', 'paper', 'sepia'] as const) {
      await a.repo.put<Settings>('settings', settingsRec(theme));
      await wait(a, 3000);
    }
    expect(listAppData).not.toHaveBeenCalled();
    await wait(a, 2100);
    await vi.waitFor(() => expect(a.engine.status()).toBe('synced'));
    expect(listAppData).toHaveBeenCalledTimes(1);
  });

  it('steady annotating still uploads at the 2-minute max wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writes = vi.spyOn(drive, 'writeAppDataJson');
    // A new annotation every 20 s: the 30 s debounce alone would never fire.
    for (let i = 0; i < 5; i++) {
      await a.repo.put<Annotation>('annotations', { id: `an${i}`, bookId: 'x', type: 'note', body: `n${i}`, tags: [], createdAt: i });
      await wait(a, 20_000);
    }
    expect(writes).not.toHaveBeenCalled();
    await a.repo.put<Annotation>('annotations', { id: 'an5', bookId: 'x', type: 'note', body: 'n5', tags: [], createdAt: 5 });
    await wait(a, 21_000);
    await vi.waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
  });

  it('page turns alone wait for a flush or the 2-minute max wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const listAppData = vi.spyOn(drive, 'listAppData');
    for (let page = 1; page <= 4; page++) {
      await a.repo.put<Position>('positions', { id: 'x:device-a', bookId: 'x', page, offset: 0, view: 'page', zoom: 1 });
      await wait(a, 25_000);
    }
    expect(listAppData).not.toHaveBeenCalled();
    await a.engine.flushPending();
    expect(listAppData).toHaveBeenCalledTimes(1);
    expect((await remoteShard(drive, 'positions.json')).tables.positions?.[0]?.['page']).toBe(4);
  });

  it('a poll does not push shards that are not due yet; a flush pushes everything', async () => {
    const writes = vi.spyOn(drive, 'writeAppDataJson');
    await a.repo.put<Annotation>('annotations', { id: 'an1', bookId: 'x', type: 'note', body: 'n', tags: [], createdAt: 1 });
    await a.engine.syncNow({ flush: false });
    expect(writes).not.toHaveBeenCalled();
    expect(a.engine.status()).toBe('pending');
    await a.engine.syncNow({ flush: true });
    expect(writes).toHaveBeenCalledTimes(1);
    expect(a.engine.status()).toBe('synced');
  });

  it('flushPending with nothing waiting makes no Drive request', async () => {
    const listAppData = vi.spyOn(drive, 'listAppData');
    await a.engine.flushPending();
    expect(listAppData).not.toHaveBeenCalled();
  });

  it('the remote kill switch holds sync while local saving continues, and resumes when lifted', async () => {
    const config = TestBed.inject(RemoteConfig);
    config.apply({ schema: 1, version: 'off', values: { 'sync.enabled': false } });
    const listAppData = vi.spyOn(drive, 'listAppData');
    await a.repo.put<Book>('books', bookDraft('b1'));
    await a.engine.syncNow();
    expect(a.engine.status()).toBe('held');
    expect(listAppData).not.toHaveBeenCalled();
    expect(await a.db.books.get('b1')).toBeDefined();

    config.apply({ schema: 1, version: 'on', values: {} });
    await a.engine.syncNow();
    expect(a.engine.status()).toBe('synced');
    expect((await remoteShard(drive, 'library.json')).tables.books?.map((r) => r.id)).toEqual(['b1']);
  });

  it('automatic passes stop at the hourly budget; a flush still runs', async () => {
    TestBed.inject(RemoteConfig).apply({ schema: 1, version: 'tight', values: { 'sync.auto.passesPerHour': 5 } });
    const listAppData = vi.spyOn(drive, 'listAppData');
    for (let i = 0; i < 7; i++) await a.engine.syncNow({ flush: false });
    expect(listAppData).toHaveBeenCalledTimes(5);
    await a.engine.syncNow({ flush: true });
    expect(listAppData).toHaveBeenCalledTimes(6);
  });

  it('a simulated 30-minute session keeps annotation and position shard writes bounded', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const config = a.injector.get(RemoteConfig);
    const baseNum = config.num.bind(config);
    vi.spyOn(config, 'num').mockImplementation((key) =>
      key === 'sync.class.readingState.maxWaitSec' ? 900
        : key === 'sync.class.annotations.debounceSec' ? 120
          : key === 'sync.class.annotations.maxWaitSec' ? 600
            : key === 'sync.poll.visibleSec' ? 300 : baseNum(key),
    );
    const writes = vi.spyOn(drive, 'writeAppDataJson');
    const listings = vi.spyOn(drive, 'listAppData');
    // A page turn every 30 s for 30 minutes; three bursts of 5 annotations (minutes 3, 12 and 22). Before the policy,
    // every page turn after a 5 s pause made a pass: about 60 listings and 60 writes.
    const bursts = new Set([180, 720, 1320]);
    for (let second = 0; second < 1800; second += 30) {
      await a.repo.put<Position>('positions', { id: 'x:device-a', bookId: 'x', page: second / 30 + 1, offset: 0, view: 'page', zoom: 1 });
      if (bursts.has(second)) {
        for (let i = 0; i < 5; i++) {
          await a.repo.put<Annotation>('annotations', { id: `an${second}-${i}`, bookId: 'x', type: 'highlight', tags: [], createdAt: second });
        }
      }
      await wait(a, 30_000);
    }
    // Leaving the reader writes the session and flushes.
    await a.repo.put<ReadingSession>('sessions', { id: 's1', bookId: 'x', startedAt: 1000, endedAt: 1_801_000, activeMs: 1_800_000, pagesRead: [] });
    await a.engine.syncNow();
    // One write after each burst's 2-minute debounce, then the book and sessions shards at the flush.
    expect(writes.mock.calls.length).toBeLessThanOrEqual(7);
    expect(listings.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it('meets the Sync v2 efficiency targets using real page turns through the Gateway', async () => {
    const { session, requests, shards } = makeGatewayFixture();
    const reader = makeDevice('iqra-gateway-benchmark', 'reader-device', new GatewayDrive(session), session);
    await reader.auth.signIn();
    reader.clock.t = 1_700_000_000_000;
    const book = await reader.repo.put<Book>('books', bookDraft('benchmark', {
      addedAt: reader.clock.t, pageCount: 100,
    }));
    await reader.engine.syncNow(); // Import is intentionally excluded from reading-session counts.
    requests.length = 0;

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const config = reader.injector.get(RemoteConfig);
    const baseNum = config.num.bind(config);
    vi.spyOn(config, 'num').mockImplementation((key) =>
      key === 'sync.class.readingState.maxWaitSec' ? 900
        : key === 'sync.class.annotations.debounceSec' ? 120
          : key === 'sync.class.annotations.maxWaitSec' ? 600
            : key === 'sync.poll.visibleSec' ? 300 : baseNum(key),
    );
    const positions = reader.injector.get(PositionService);
    const scheduler = reader.injector.get(SyncScheduler);
    const passes = vi.spyOn(reader.engine, 'syncNow');
    scheduler.start();
    await vi.waitFor(() => expect(passes).toHaveBeenCalled());
    await Promise.all(passes.mock.results.map((result) => result.value));

    async function elapse(ms: number): Promise<void> {
      const previous = passes.mock.results.length;
      await wait(reader, ms);
      await Promise.all(passes.mock.results.slice(previous).map((result) => result.value));
    }

    const bursts = new Set([6, 24, 44]); // minutes 3, 12 and 22
    for (let turn = 0; turn < 60; turn++) {
      const page = turn + 1;
      positions.schedule(book, { page, offset: 0, zoom: 1, view: 'page' });
      await elapse(800);
      await positions.flush();
      if (bursts.has(turn)) {
        for (let i = 0; i < 5; i++) {
          await reader.repo.put<Annotation>('annotations', {
            id: `highlight-${turn}-${i}`, bookId: book.id, page, type: 'highlight', tags: [], createdAt: reader.clock.t,
          });
        }
      }
      await elapse(29_200);
      if (turn < 30) expect(requests.filter((r) => r.method === 'WRITE' && r.name === 'library.json')).toHaveLength(0);
    }
    const midSessionLibraryWrites = requests.filter((r) => r.method === 'WRITE' && r.status === 200 && r.name === 'library.json').length;
    const startedAt = reader.clock.t - 1_800_000;
    const saved = reader.repo.put<ReadingSession>('sessions', {
      id: 'benchmark-session', bookId: book.id, startedAt, endedAt: reader.clock.t, activeMs: 1_800_000, pagesRead: [],
    });
    const previous = passes.mock.results.length;
    scheduler.afterReader(saved);
    await saved;
    await vi.waitFor(() => expect(passes.mock.results.length).toBeGreaterThan(previous));
    await Promise.all(passes.mock.results.slice(previous).map((result) => result.value));

    const metrics = {
      midSessionLibraryWrites,
      totalShardWrites: requests.filter((r) => r.method === 'WRITE' && r.status === 200).length,
      preWriteShardReads: requests.filter((r) => r.method === 'GET' && r.name !== 'state').length,
    };
    console.info('Unified Sync v2 S1 benchmark', metrics);
    expect(metrics.midSessionLibraryWrites).toBeLessThanOrEqual(1);
    expect(requests.filter((r) => r.method === 'WRITE' && r.status === 200 && r.name === 'library.json')).toHaveLength(2);
    expect(metrics.totalShardWrites).toBeLessThanOrEqual(8);
    expect(metrics.preWriteShardReads).toBe(0);
    expect(requests.some((r) => r.method === 'GET' && r.name === 'state' && r.status === 304)).toBe(true);
    expect(requests.some((r) => r.method === 'POST' && r.name === 'batch')).toBe(true);
    expect(reader.engine.status()).toBe('synced');
    expect(await reader.db.books.get(book.id)).toMatchObject({ lastPageReached: 60 });
    expect(JSON.parse(shards.get('library.json')!.text).tables.books[0]).toMatchObject({ lastPageReached: 60 });
    expect(await reader.db.annotations.count()).toBe(15);
    expect(JSON.parse(shards.get('positions.json')!.text).tables.positions[0]).toMatchObject({ page: 60 });
    expect(JSON.parse(shards.get('book-benchmark.json')!.text).tables.annotations).toHaveLength(15);
  });
  it('merges a concurrent Gateway revision and retries once without losing either device edit', async () => {
    const fixture = makeGatewayFixture();
    const makeReader = (id: string) => makeDevice(`iqra-cas-${id}`, id, new GatewayDrive(fixture.session), fixture.session);
    const left = makeReader('left');
    const right = makeReader('right');
    await left.auth.signIn();
    await right.auth.signIn();
    await left.repo.put<Book>('books', bookDraft('shared'));
    await left.engine.syncNow();
    await right.engine.syncNow();
    await left.repo.put<Book>('books', bookDraft('left'));
    await right.repo.put<Book>('books', bookDraft('right'));
    fixture.requests.length = 0;
    fixture.hooks.beforeWrite = async () => {
      fixture.hooks.beforeWrite = undefined;
      await right.engine.syncNow();
    };
    await left.engine.syncNow();
    expect(left.engine.status()).toBe('synced');
    expect(fixture.requests.filter((r) => r.status === 409)).toHaveLength(1);
    const writes = fixture.requests.filter((r) => r.method === 'WRITE');
    expect(writes.map((r) => [r.baseRev, r.status])).toEqual([[1, 200], [1, 409], [2, 200]]);
    await right.engine.syncNow();
    expect((await left.db.books.toArray()).map((rec) => rec.id).sort()).toEqual(['left', 'right', 'shared']);
    expect((await right.db.books.toArray()).map((rec) => rec.id).sort()).toEqual(['left', 'right', 'shared']);
  });

  it('acknowledges successful batch siblings, retries a conflict, and retains a limited shard', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-cas-batch', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    await reader.repo.put<Book>('books', bookDraft('book'));
    await reader.repo.put<Annotation>('annotations', { id: 'initial', bookId: 'book', page: 1, type: 'note', body: 'Initial', tags: [], createdAt: 1 });
    await reader.engine.syncNow();
    reader.clock.t += 100;
    await reader.repo.update<Book>('books', 'book', () => ({ title: 'New title' }));
    await reader.repo.put<Annotation>('annotations', { id: 'local', bookId: 'book', page: 2, type: 'note', body: 'Local', tags: [], createdAt: 2 });
    await reader.repo.put<ReadingSession>('sessions', { id: 'session', bookId: 'book', startedAt: 1, endedAt: 1000, activeMs: 999, pagesRead: [] });
    const other = makeDevice('iqra-cas-other', 'other', new GatewayDrive(fixture.session), fixture.session);
    await other.auth.signIn();
    await other.engine.syncNow();
    await other.repo.put<Annotation>('annotations', { id: 'remote', bookId: 'book', page: 3, type: 'note', body: 'Remote', tags: [], createdAt: 3 });
    fixture.hooks.beforeWrite = async (name) => {
      if (name !== 'book-book.json') return;
      fixture.hooks.beforeWrite = undefined;
      await other.engine.syncNow();
    };
    fixture.hooks.failWrite = (name) => name.startsWith('sessions-') ? 429 : undefined;
    fixture.requests.length = 0;
    await reader.engine.syncNow();
    expect(fixture.requests.some((r) => r.method === 'POST' && r.name === 'batch')).toBe(true);
    expect(fixture.requests.filter((r) => r.status === 409)).toHaveLength(1);
    expect(reader.engine.status()).toBe('error');
    expect(await reader.db.syncState.get('library.json')).toMatchObject({ dirty: false });
    expect(await reader.db.syncState.get('book-book.json')).toMatchObject({ dirty: false });
    expect(await reader.db.syncState.get('sessions-1970-01.json')).toMatchObject({ dirty: true });
    expect(JSON.parse(fixture.shards.get('book-book.json')!.text).tables.annotations.map((r: Annotation) => r.id).sort()).toEqual(['initial', 'local', 'remote']);
    fixture.hooks.failWrite = undefined;
    fixture.requests.length = 0;
    await reader.engine.syncNow();
    expect(reader.engine.status()).toBe('synced');
    expect(fixture.requests.filter((r) => r.method === 'WRITE').map((r) => r.name)).toEqual(['sessions-1970-01.json']);
  });

  it('keeps a Gateway shard dirty after a failed pull and does not overwrite unmerged remote records', async () => {
    const fixture = makeGatewayFixture();
    const left = makeDevice('iqra-cas-failed-left', 'left', new GatewayDrive(fixture.session), fixture.session);
    const right = makeDevice('iqra-cas-failed-right', 'right', new GatewayDrive(fixture.session), fixture.session);
    await left.auth.signIn();
    await right.auth.signIn();
    await left.repo.put<Book>('books', bookDraft('initial'));
    await left.engine.syncNow();
    await right.engine.syncNow();
    await left.repo.put<Book>('books', bookDraft('local'));
    await right.repo.put<Book>('books', bookDraft('remote'));
    await right.engine.syncNow();
    fixture.hooks.failRead = () => true;
    fixture.requests.length = 0;
    await left.engine.syncNow();
    expect(fixture.requests.filter((r) => r.method === 'WRITE')).toHaveLength(0);
    expect(await left.db.syncState.get('library.json')).toMatchObject({ dirty: true });
    fixture.hooks.failRead = undefined;
    await left.engine.syncNow();
    expect((await left.db.books.toArray()).map((rec) => rec.id).sort()).toEqual(['initial', 'local', 'remote']);
    expect(left.engine.status()).toBe('synced');
  });

  it('migrates legacy positions from both book formats, retaining a newer destination record', async () => {
    const fixture = makeGatewayFixture();
    const fresh = makeDevice('iqra-position-migration', 'fresh', new GatewayDrive(fixture.session), fixture.session);
    await fresh.auth.signIn();
    const pdf = { id: 'pdf:old', bookId: 'pdf', page: 4, offset: 0, zoom: 1, view: 'page', updatedAt: 10, deviceId: 'old' };
    const epub = { ...pdf, id: 'epub-book:old', bookId: 'epub-book', page: 8 };
    for (const [name, positions] of [['book-pdf.json', [pdf]], ['epub-book-epub-book.json', [epub]], ['positions.json', [{ ...pdf, page: 6, updatedAt: 20 }]]] as const) {
      await fixture.session.request(`/v1/sync/shards/${name}`, { method: 'PUT', headers: { 'If-Match': '"0"' }, body: JSON.stringify({ schemaVersion: 1, tables: { positions } }) });
    }
    await fresh.engine.syncNow();
    expect(await fresh.db.positions.get(pdf.id)).toMatchObject({ page: 6 });
    expect(await fresh.db.positions.get(epub.id)).toMatchObject({ page: 8 });
    expect(JSON.parse(fixture.shards.get('epub-positions.json')!.text).tables.positions).toMatchObject([{ page: 8 }]);
    await fresh.repo.put<Annotation>('annotations', { id: 'note', bookId: 'pdf', page: 6, type: 'note', tags: [], body: 'Note', createdAt: 1 });
    await fresh.engine.syncNow();
    expect(JSON.parse(fixture.shards.get('book-pdf.json')!.text).tables.positions).toBeUndefined();
    const second = makeDevice('iqra-position-migrated-second', 'second', new GatewayDrive(fixture.session), fixture.session);
    await second.auth.signIn();
    await second.engine.syncNow();
    expect(await second.db.positions.get('pdf:old')).toMatchObject({ page: 6 });
    expect(await second.db.positions.get('epub-book:old')).toMatchObject({ page: 8 });
  });

  it('upgrades an existing device whose legacy book revision is already acknowledged', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-position-old-profile', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    const old = { id: 'pdf:reader', bookId: 'pdf', page: 4, offset: 0, zoom: 1, view: 'page' as const, updatedAt: 10, deviceId: 'reader' };
    await fixture.session.request('/v1/sync/shards/book-pdf.json', { method: 'PUT', headers: { 'If-Match': '"0"' }, body: JSON.stringify({ schemaVersion: 1, tables: { positions: [old] } }) });
    await reader.db.positions.put({ ...old, page: 12, updatedAt: 20 });
    await reader.db.syncState.put({ shard: 'book-pdf.json', remoteId: 'book-pdf.json', remoteModified: '1', dirty: true, requiresMergeRead: false });
    await reader.engine.syncNow();
    expect(JSON.parse(fixture.shards.get('positions.json')!.text).tables.positions).toMatchObject([{ page: 12 }]);
    expect(await reader.db.positions.get(old.id)).toMatchObject({ page: 12 });
    expect(await reader.db.syncState.get('positions.json')).toMatchObject({ dirty: false });
    expect(JSON.parse(fixture.shards.get('book-pdf.json')!.text).tables.positions).toBeUndefined();
  });
  it('retains the old remote position if migration of the destination fails', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-position-failure', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    const position = { id: 'pdf:old', bookId: 'pdf', page: 4, offset: 0, zoom: 1, view: 'page', updatedAt: 10, deviceId: 'old' };
    await fixture.session.request('/v1/sync/shards/book-pdf.json', { method: 'PUT', headers: { 'If-Match': '"0"' }, body: JSON.stringify({ schemaVersion: 1, tables: { positions: [position] } }) });
    await reader.repo.put<Annotation>('annotations', { id: 'note', bookId: 'pdf', page: 4, type: 'note', tags: [], body: 'Note', createdAt: 1 });
    fixture.hooks.failWrite = (name) => name === 'positions.json' ? 429 : undefined;
    await reader.engine.syncNow();
    expect(JSON.parse(fixture.shards.get('book-pdf.json')!.text).tables.positions).toMatchObject([{ page: 4 }]);
    expect(await reader.db.syncState.get('positions.json')).toMatchObject({ dirty: true });
    fixture.hooks.failWrite = undefined;
    await reader.engine.syncNow();
    expect(JSON.parse(fixture.shards.get('positions.json')!.text).tables.positions).toMatchObject([{ page: 4 }]);
    await reader.repo.update<Annotation>('annotations', 'note', () => ({ body: 'Updated' }));
    await reader.engine.syncNow();
    expect(JSON.parse(fixture.shards.get('book-pdf.json')!.text).tables.positions).toBeUndefined();
  });
  it('stops pulling remaining shards immediately when the server returns a transient 503/429 error', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-pull-abort', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    for (const name of ['book-a.json', 'book-b.json', 'book-c.json', 'book-d.json']) {
      await fixture.session.request(`/v1/sync/shards/${name}`, {
        method: 'PUT',
        headers: { 'If-Match': '"0"' },
        body: JSON.stringify({ schemaVersion: 1, tables: {} }),
      });
    }
    fixture.hooks.failRead = () => true;
    fixture.requests.length = 0;
    await reader.engine.syncNow();
    expect(fixture.requests.filter((r) => r.method === 'GET' && r.name !== 'state')).toHaveLength(1);
    expect(reader.engine.status()).toBe('error');
  });

  it('stops after a second conflict and keeps the dirty shard for the next pass', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-cas-retry', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    await reader.repo.put<Book>('books', bookDraft('first'));
    await reader.engine.syncNow();
    await reader.repo.put<Book>('books', bookDraft('second'));
    fixture.hooks.failWrite = () => 409;
    fixture.requests.length = 0;
    await reader.engine.syncNow();
    expect(fixture.requests.filter((r) => r.method === 'WRITE')).toHaveLength(2);
    expect(fixture.requests.filter((r) => r.method === 'GET' && r.name === 'library.json')).toHaveLength(1);
    expect(await reader.db.syncState.get('library.json')).toMatchObject({ dirty: true });
    fixture.hooks.failWrite = undefined;
    await reader.engine.syncNow();
    expect(reader.engine.status()).toBe('synced');
    expect(JSON.parse(fixture.shards.get('library.json')!.text).tables.books.map((r: Book) => r.id).sort()).toEqual(['first', 'second']);
  });

  it('reads old sync bookkeeping once and preserves a legacy record stored under another shard name', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-cas-legacy', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    const legacy: Annotation = { id: 'moved-note', bookId: 'new-book', page: 1, type: 'note', body: 'Retained', tags: [], createdAt: 1, updatedAt: 1, deviceId: 'old-device' };
    await fixture.session.request('/v1/sync/shards/book-old-book.json', {
      method: 'PUT', headers: { 'If-Match': '"0"' }, body: JSON.stringify({ schemaVersion: 1, tables: { annotations: [legacy] } }),
    });
    await reader.db.annotations.put(legacy);
    await reader.db.syncState.put({ shard: 'book-old-book.json', remoteId: 'book-old-book.json', remoteModified: '1', dirty: false });
    await reader.repo.put<Annotation>('annotations', { id: 'new-note', bookId: 'old-book', page: 2, type: 'note', body: 'New', tags: [], createdAt: 2 });
    await reader.engine.syncNow();
    expect(await reader.db.syncState.get('book-old-book.json')).toMatchObject({ requiresMergeRead: true, dirty: false });
    expect(JSON.parse(fixture.shards.get('book-old-book.json')!.text).tables.annotations.map((r: Annotation) => r.id).sort()).toEqual(['moved-note', 'new-note']);
  });
  it('preserves Gateway writes that arrive while a previous CAS snapshot is being uploaded', async () => {
    const fixture = makeGatewayFixture();
    const reader = makeDevice('iqra-cas-inflight', 'reader', new GatewayDrive(fixture.session), fixture.session);
    await reader.auth.signIn();
    await reader.repo.put<Book>('books', bookDraft('first'));
    fixture.hooks.beforeWrite = async () => {
      fixture.hooks.beforeWrite = undefined;
      await reader.repo.put<Book>('books', bookDraft('second'));
      expect(await reader.db.syncState.get('library.json')).toMatchObject({ dirty: true });
    };
    await reader.engine.syncNow();
    expect(await reader.db.syncState.get('library.json')).toMatchObject({ dirty: true });
    await reader.engine.syncNow();
    expect(await reader.db.syncState.get('library.json')).toMatchObject({ dirty: false });
    expect(JSON.parse(fixture.shards.get('library.json')!.text).tables.books.map((r: Book) => r.id).sort()).toEqual(['first', 'second']);
  });

  it('transitions to paused when a Gateway session disconnects mid-pass on consent_required', async () => {
    let account: string | null = 'synthetic-reader';
    const session: CommunicationSession = {
      accountId: () => account,
      request: async (path, init) => {
        if (path === '/v1/sync/state') return Response.json({ revision: 0, shards: {} });
        if (path === '/v1/sync/shards/library.json' && init?.method === 'PUT') {
          account = null;
          return Response.json({ error: 'consent_required' }, { status: 403 });
        }
        throw new Error(`Unexpected request: ${path}`);
      },
    };
    const reader = makeDevice('iqra-cas-consent', 'reader', new GatewayDrive(session), session);
    await reader.auth.signIn();
    await reader.repo.put<Book>('books', bookDraft('first'));
    await reader.engine.syncNow();
    expect(reader.engine.status()).toBe('paused');
  });

  it('defers automatic book progress but keeps deliberate library edits on their existing timer', async () => {
    const book = await a.repo.put<Book>('books', bookDraft('progress', { pageCount: 100, addedAt: -120_000 }));
    await a.engine.syncNow();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writes = vi.spyOn(drive, 'writeAppDataJson');
    const positions = a.injector.get(PositionService);
    await positions.markOpened(book);
    positions.schedule(book, { page: 5, offset: 0, zoom: 1, view: 'page' });
    await positions.flush();
    await wait(a, 11_000);
    expect(writes).not.toHaveBeenCalled();
    expect(await a.db.books.get(book.id)).toMatchObject({ lastPageReached: 5 });
    await a.repo.update<Book>('books', book.id, () => ({ title: 'Changed' }));
    await wait(a, 10_000);
    await vi.waitFor(() => expect(writes).toHaveBeenCalledWith('library.json', expect.any(String), expect.any(String)));
  });
  it('lastPassChanged is true when a pass pushed or pulled, false when nothing moved', async () => {
    await a.repo.put<Book>('books', bookDraft('b1'));
    await a.engine.syncNow();
    expect(a.engine.lastPassChanged).toBe(true);
    await a.engine.syncNow();
    expect(a.engine.lastPassChanged).toBe(false);
    await b.engine.syncNow();
    expect(b.engine.lastPassChanged).toBe(true);
  });

  it('the engine itself no longer listens for visibility, connection or a timer (the scheduler does)', async () => {
    const listAppData = vi.spyOn(drive, 'listAppData');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 20));
    expect(listAppData).not.toHaveBeenCalled();
  });

  it('shares one run between concurrent syncNow calls', async () => {
    const listAppData = vi.spyOn(drive, 'listAppData');

    await Promise.all([a.engine.syncNow(), a.engine.syncNow()]);

    expect(listAppData).toHaveBeenCalledTimes(1);
  });

  it('ignores cover blobs in appData and reports synced', async () => {
    await a.repo.put<Book>('books', bookDraft('b1'));
    await drive.writeAppDataBlob('cover-b1.jpg', new Blob(['jpeg'], { type: 'image/jpeg' }));
    const readText = vi.spyOn(drive, 'readText');

    await a.engine.syncNow();

    expect(a.engine.status()).toBe('synced');
    expect(a.engine.lastError()).toBeNull();
    const coverId = (await drive.listAppData()).find((f) => f.name === 'cover-b1.jpg')!.id;
    expect(readText).not.toHaveBeenCalledWith(coverId);
    expect(await a.db.syncState.get('cover-b1.jpg')).toBeUndefined();
  });

  it('marks the shard dirty for a write made inside a Dexie transaction, and pushes it', async () => {
    await a.db.transaction('rw', a.db.categories, async () => {
      await a.repo.put<Category>('categories', { id: 'c1', name: 'Fiqh', order: 0 });
    });
    await vi.waitFor(async () => expect((await a.db.syncState.get('library.json'))?.dirty).toBe(true));
    expect(a.engine.status()).not.toBe('error');

    await a.engine.syncNow();

    expect(a.engine.status()).toBe('synced');
    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.categories?.map((r) => r.id)).toEqual(['c1']);
  });

  it('settings edited on two devices converge to the newer one, reminders included', async () => {
    const base: Omit<Settings, 'updatedAt' | 'deviceId'> = {
      id: 'settings',
      defaultProgressMode: 'last-page',
      defaultPageMode: 'swipe',
      defaultView: 'page',
      readerTheme: 'paper',
      weekStartsOn: 6,
      reminders: { enabled: true, time: '21:00', days: [1, 3] },
      cardDirection: 'mixed',
    };
    a.clock.t = 2000;
    await a.repo.put<Settings>('settings', base);
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect((await b.db.settings.get('settings'))?.reminders.time).toBe('21:00');

    // B edits later, A edits earlier than B but without having seen B's edit.
    b.clock.t = 4000;
    await b.repo.put<Settings>('settings', { ...base, reminders: { enabled: true, time: '06:15', days: [0], calendarId: 'cal-1' }, weekStartsOn: 1 });
    a.clock.t = 3000;
    await a.repo.put<Settings>('settings', { ...base, reminders: { enabled: false } });

    await b.engine.syncNow();
    await a.engine.syncNow();
    await b.engine.syncNow();

    for (const device of [a, b]) {
      const s = await device.db.settings.get('settings');
      expect(s?.reminders).toEqual({ enabled: true, time: '06:15', days: [0], calendarId: 'cal-1' });
      expect(s?.weekStartsOn).toBe(1);
    }
  });

  it('a restored older settings record never replaces a newer synced one', async () => {
    const base: Omit<Settings, 'updatedAt' | 'deviceId'> = {
      id: 'settings',
      defaultProgressMode: 'last-page',
      defaultPageMode: 'swipe',
      defaultView: 'page',
      readerTheme: 'paper',
      weekStartsOn: 6,
      reminders: { enabled: true, time: '21:00' },
      cardDirection: 'mixed',
    };
    a.clock.t = 5000;
    await a.repo.put<Settings>('settings', base);
    await a.engine.syncNow();

    // An old record that reaches device B as-is (a stale backup would) and is marked dirty, so B pushes it.
    await b.engine.syncNow();
    const stale: Settings = { ...base, reminders: { enabled: false }, updatedAt: 100, deviceId: 'device-b' };
    await b.db.settings.put(stale);
    await b.db.syncState.put({ shard: 'library.json', dirty: true });
    await b.engine.syncNow();
    await a.engine.syncNow();

    expect((await a.db.settings.get('settings'))?.reminders).toEqual({ enabled: true, time: '21:00' });
    expect((await b.db.settings.get('settings'))?.reminders).toEqual({ enabled: true, time: '21:00' });
  });

  it('uses the catalog and import transactions without losing the dirty flag', async () => {
    const { CatalogService } = await import('../books/catalog.service');
    const catalog = runInInjectionContext(a.injector, () => new CatalogService());
    await catalog.addCategory('Hadith');
    await catalog.toggleUpNext('b1', true);
    await vi.waitFor(async () => expect((await a.db.syncState.get('library.json'))?.dirty).toBe(true));

    await a.engine.syncNow();

    const remote = await remoteShard(drive, 'library.json');
    expect(remote.tables.categories?.map((r) => (r as { name?: string }).name)).toEqual(['Hadith']);
    expect((remote.tables.upNext?.[0] as { bookIds?: string[] }).bookIds).toEqual(['b1']);
  });

  it('runs the upload queue even when a shard is unreadable', async () => {
    await drive.writeAppDataJson('library.json', JSON.stringify({ schemaVersion: 99, tables: {} }));
    const run = vi.spyOn(a.injector.get(UploadQueue), 'run').mockResolvedValue();

    await a.engine.syncNow();

    expect(a.engine.status()).toBe('error');
    expect(run).toHaveBeenCalled();
  });

  it('sweeps local files of deleted books older than 15 s and keeps younger ones', async () => {
    await a.repo.put<Book>('books', bookDraft('old'));
    await a.repo.put<Book>('books', bookDraft('young'));
    for (const id of ['old', 'young']) {
      await a.db.bookFiles.put({ bookId: id, blob: new Blob(['x']), sizeBytes: 1, savedAt: 1 });
      await a.db.covers.put({ bookId: id, blob: new Blob(['x']) });
    }
    a.clock.t = 1000;
    await a.repo.softDelete('books', 'old');
    a.clock.t = 20_000;
    await a.repo.softDelete('books', 'young');
    a.clock.t = 21_000;

    await a.engine.syncNow();

    expect(await a.db.bookFiles.get('old')).toBeUndefined();
    expect(await a.db.covers.get('old')).toBeUndefined();
    expect(await a.db.bookFiles.get('young')).toBeDefined();
  });

  it('resume tries a silent renewal when expired, then syncs', async () => {
    a.auth.markExpired();
    const trySilent = vi.spyOn(a.auth, 'trySilent');

    await a.engine.resume();

    expect(trySilent).toHaveBeenCalled();
    expect(a.engine.status()).toBe('synced');
  });

  it('resume renews silently once when the token expired lazily while the state still reads signed-in', async () => {
    const lazy = vi.spyOn(a.auth, 'token').mockReturnValueOnce(null);
    const trySilent = vi.spyOn(a.auth, 'trySilent');

    await a.engine.resume();

    expect(lazy).toHaveBeenCalled();
    expect(trySilent).toHaveBeenCalledTimes(1);
  });

  it('resume does not try a silent renewal when signed out or when the token is still valid', async () => {
    const trySilent = vi.spyOn(a.auth, 'trySilent');
    await a.engine.resume();
    a.auth.signOut();
    await a.engine.resume();
    expect(trySilent).not.toHaveBeenCalled();
  });
});
