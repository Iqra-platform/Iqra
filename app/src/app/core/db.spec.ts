import { IqraDb } from './db';
import { newId } from './ids';
import Dexie from 'dexie';

describe('IqraDb connection health', () => {
  const dbs: IqraDb[] = [];
  const make = (reload = vi.fn()) => {
    const db = new IqraDb(`iqra-test-${newId()}`, { reload });
    dbs.push(db);
    return { db, reload };
  };
  afterEach(async () => {
    for (const db of dbs.splice(0)) await db.delete().catch(() => undefined);
  });

  it('closes its connection and reloads the page when another tab needs to upgrade the database', async () => {
    const { db, reload } = make();
    await db.open();
    db.on('versionchange').fire({ oldVersion: 1, newVersion: 2 } as IDBVersionChangeEvent);
    expect(db.isOpen()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reports that opening is blocked by another tab, and clears it once it opens', async () => {
    const { db } = make();
    expect(db.blocked()).toBe(false);
    db.on('blocked').fire({} as Event);
    expect(db.blocked()).toBe(true);
    await db.open();
    expect(db.blocked()).toBe(false);
  });

  it('upgrades existing downloaded PDFs and keeps their pending uploads', async () => {
    const { db } = make();
    const old = new Dexie(db.name);
    old.version(2).stores({ pdfFiles: 'bookId', pendingUploads: 'id, bookId' });
    try {
      await old.table('pdfFiles').put({ bookId: 'saved', blob: new Blob(['PDF']), sizeBytes: 3, savedAt: 10 });
      await old.table('pendingUploads').put({ id: 'upload', bookId: 'saved', kind: 'pdf', attempts: 2 });
    } finally {
      old.close();
    }
    await db.open();
    expect(await db.bookFiles.get('saved')).toMatchObject({ sizeBytes: 3, savedAt: 10 });
    expect(await db.pendingUploads.get('upload')).toMatchObject({ bookId: 'saved', kind: 'pdf', attempts: 2 });
    expect(db.tables.map((table) => table.name)).not.toContain('pdfFiles');
  });

  it.each([5, 6])('can reopen a version-%s profile with its book files, edits and dormant pilot outbox', async (version) => {
    const { db } = make();
    const old = new Dexie(db.name);
    // The v5/v6 installed schema, before pilot retirement.
    old.version(5).stores({
      books: 'id, updatedAt, sha256, status, lastOpenedAt, addedAt', categories: 'id', upNext: 'id', goals: 'id', settings: 'id',
      annotations: 'id, bookId, updatedAt', positions: 'id, bookId', readMarks: 'id, bookId', sessions: 'id, bookId, startedAt',
      covers: 'bookId', syncState: 'shard', pendingUploads: 'id, bookId', pendingDriveDeletes: 'fileId',
      review: 'id, bookId, updatedAt', translationCache: 'key', bookFiles: 'bookId', readingImports: 'id, bookId, sourceBook',
    });
    if (version === 6) old.version(6).stores({ readingPilot: 'scope' });
    try {
      await old.table('bookFiles').put({ bookId: 'saved', blob: new Blob(['PDF']), sizeBytes: 3, savedAt: 10 });
      await old.table('positions').put({ id: 'saved:fixture', bookId: 'saved', page: 5, updatedAt: 10 });
      await old.table('syncState').put({ shard: 'positions.json', dirty: true });
      if (version === 6) await old.table('readingPilot').put({ scope: ['reader', 'saved'], pending: [{ opId: 'fixture' }], migration: { imported: true } });
    } finally { old.close(); }
    await db.open();
    expect(await db.bookFiles.get('saved')).toMatchObject({ sizeBytes: 3 });
    expect(await db.positions.get('saved:fixture')).toMatchObject({ page: 5 });
    expect(await db.syncState.get('positions.json')).toMatchObject({ dirty: true });
    if (version === 6) expect(await db.readingPilot.get(['reader', 'saved'])).toMatchObject({ pending: [{ opId: 'fixture' }] });
    else expect(await db.readingPilot.count()).toBe(0);
  });
});