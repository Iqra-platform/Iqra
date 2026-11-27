import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '../../core/clock';
import { DB, IqraDb } from '../../core/db';
import { DEVICE_ID } from '../../core/ids';
import type { Book, ReadingImportEntry, SyncRecord } from '../../core/models';
import { PositionService } from '../../reader/position.service';
import { DRIVE_ADAPTER } from '../../sync/drive-adapter';
import { FakeDrive } from '../../sync/fake-drive';
import { SyncEngine } from '../../sync/sync-engine';
import { buildBackup, parseBackup } from '../backup';
import { zipFiles } from '../zip';
import { parseKindleClippings, parseKindleNotebook, readReaderExport } from './formats';
import { groupItems, identifyEntries, ReadingImportService } from './reading-import.service';

const clippings = [
  'A Reading Sample (A. Writer)\r\n- Your Highlight on page 2 | Location 70-74 | Added on Sunday, November 22, 2026 9:11:00 AM\r\n\r\nOne passage\r\n==========',
  'A Reading Sample (A. Writer)\r\n- Your Note at location 70 | Added on Sunday, November 22, 2026 9:13:00 AM\r\n\r\nMy thought\r\n==========',
  'A Reading Sample (A. Writer)\r\n- Your Bookmark at location 77 | Added on Sunday, November 22, 2026 9:15:00 AM\r\n==========',
].join('\r\n');

// This is the Takeout HTML structure from Datalib's public google_takeout fixtures.
const playBooks = [
  '<div class="header"><h1>كتاب نموذجي</h1><div class="author">الكاتب</div></div>',
  '<div class="book-meta-information"><a href="https://play.google.com/store/books/details?id=volume-id">View in Google Play</a></div>',
  '<div class="annotations"><h2>My notes</h2><div class="annotation"><div class="book-text">نص التمييز</div>',
  '<div class="annotation-text">نصيحة<br>للقارئ</div><div class="last-modified-date">Last modified on<br>March 1<br>Pacific Time</div></div></div>',
  '<div class="annotations"><h2>My bookmarks</h2><div class="annotation"><div class="book-text">Next chapter</div></div></div>',
  '<div class="document-positions"><h2>Listening History</h2><div class="document-position"><div class="document-position-text">12:04</div></div></div>',
].join('');

describe('reading export formats', () => {
  it('keeps Kindle text, notes, bookmark locations and dates, and shares IDs with matching notebook rows', async () => {
    const fromClippings = parseKindleClippings('\uFEFF' + clippings);
    expect(fromClippings.skipped).toBe(0);
    expect(fromClippings.entries).toMatchObject([
      { kind: 'highlight', quote: 'One passage', locator: 'Location 70' },
      { kind: 'note', quote: 'One passage', body: 'My thought', locator: 'Location 70', sourceDateLabel: expect.stringContaining('November') },
      { kind: 'bookmark', locator: 'Location 77' },
    ]);
    const fromHtml = parseKindleNotebook([
      '<div class="bookTitle">A Reading Sample</div><div class="authors">By: A. Writer</div>',
      '<div class="noteHeading">Highlight (<span>Blue</span>) - Page 2 · Location 70</div><div class="noteText">One passage</div>',
      '<div class="noteHeading">Note - Location 70</div><div class="noteText">My thought</div>',
      '<div class="noteHeading">Highlight - Page 11</div><div class="noteText">Tap to view highlight</div>',
    ].join(''));
    expect(fromHtml.skipped).toBe(1);
    expect(fromHtml.entries[0].color).toBe('blue');
    expect((await identifyEntries(fromHtml.entries)).map((row) => row.id))
      .toEqual((await identifyEntries(fromClippings.entries)).slice(0, 2).map((row) => row.id));
  });

  it('extracts the Play Books HTML and ignores unrelated files and audiobook activity', async () => {
    const data = new TextEncoder().encode(playBooks);
    const archive = zipFiles([
      { name: 'Takeout/Google Play Books/Example/Example.html', data },
      { name: 'Takeout/Drive/Example/Example.html', data },
    ]);
    const file = new File([new Uint8Array(archive)], 'takeout.zip', { type: 'application/zip' });
    const result = await readReaderExport(file, 'play-books');
    expect(result.skipped).toBe(1);
    expect(result.entries).toMatchObject([
      { kind: 'note', title: 'كتاب نموذجي', sourceBook: 'volume-id', quote: 'نص التمييز', body: 'نصيحة\nللقارئ' },
      { kind: 'bookmark', quote: 'Next chapter' },
    ]);
  });

  it('rejects a damaged ZIP and an unrelated HTML document', async () => {
    await expect(readReaderExport(new File(['not a zip'], 'takeout.zip'), 'play-books')).rejects.toThrow();
    await expect(readReaderExport(new File(['<h1>Document</h1>'], 'book.html'), 'kindle')).rejects.toThrow('format');
  });
});

describe('saving imported data', () => {
  let db: IqraDb;
  let service: ReadingImportService;
  const syncNow = vi.fn().mockResolvedValue(undefined);
  const base: ReadingImportEntry = { source: 'kindle', sourceBook: 'book', title: 'Example', kind: 'note', body: 'My note' };
  const book: Book = {
    id: 'b', title: 'Example', author: 'Writer', driveFileId: '', fileName: 'book.pdf', sizeBytes: 1, sha256: 'exact',
    pageCount: 10, outline: [], language: 'en', direction: 'ltr', addedAt: 100, status: 'to-read', categoryIds: [],
    tags: [], progressMode: 'last-page', pageMode: 'scroll', lastPageReached: 0, updatedAt: 100, deviceId: 'test',
  };

  beforeEach(async () => {
    db = new IqraDb('import-' + crypto.randomUUID());
    TestBed.configureTestingModule({ providers: [
      { provide: DB, useValue: db },
      { provide: DEVICE_ID, useValue: 'test' },
      { provide: CLOCK, useValue: { now: () => 100 } },
      { provide: SyncEngine, useValue: { syncNow } },
      { provide: DRIVE_ADAPTER, useValue: new FakeDrive() },
    ] });
    service = TestBed.inject(ReadingImportService);
    await db.books.put(book);
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await db.delete();
  });

  it('keeps chosen unlinked notes and writes linked highlights atomically, then ignores retries and deletions', async () => {
    const items = await identifyEntries([
      base,
      { ...base, kind: 'highlight', sha256: book.sha256, sourcePage: 3, quote: 'Verified passage' },
    ]);
    const [group] = groupItems(items);
    group.keepUnlinked = true;
    group.verified = await service.verify(items, book);
    const result = await service.save([group], 1);
    expect(result).toMatchObject({ linked: 1, unlinked: 1, skipped: 1, unavailable: 1, duplicates: 0 });
    expect(await db.annotations.get(items[1].id)).toMatchObject({ bookId: book.id, page: 3, importedQuote: 'Verified passage' });
    expect(await db.readingImports.get(items[0].id)).toMatchObject({ body: 'My note' });
    expect((await db.syncState.toArray()).map((state) => state.shard)).toEqual(['book-b.json', 'reading-imports.json']);
    await service.removeSaved(items[0].id);
    expect(await db.readingImports.get(items[0].id)).toMatchObject({ deleted: true, title: '' });
    expect(await service.save([group], 0)).toMatchObject({ duplicates: 2, linked: 0, unlinked: 0 });
    const backup = buildBackup({ readingImports: await db.readingImports.toArray() as unknown as SyncRecord[] }, 100);
    expect(parseBackup(JSON.stringify(backup))).toMatchObject({ ok: true, tables: { readingImports: expect.arrayContaining([
      expect.objectContaining({ id: items[0].id, deleted: true }), expect.objectContaining({ id: items[1].id, annotationId: items[1].id }),
    ]) } });
  });

  it('can link a previously kept note only after validating the selected edition', async () => {
    const [group] = groupItems(await identifyEntries([{ ...base, sha256: book.sha256, sourcePage: 4 }]));
    group.keepUnlinked = true;
    await service.save([group], 0);
    expect((await service.verify(group.items, { ...book, sha256: 'different' })).size).toBe(0);
    group.verified = await service.verify(group.items, book);
    await expect(service.save([group], 0, true)).resolves.toMatchObject({ linked: 1 });
    expect(await db.annotations.get(group.items[0].id)).toMatchObject({ page: 4, type: 'side-note' });
  });

  it('repairs an older embedded highlight in place and preserves edits on re-import', async () => {
    const [group] = groupItems(await identifyEntries([{
      ...base, source: 'pdf', kind: 'highlight', sourceBook: book.sha256, sha256: book.sha256,
      sourceItem: '4:7R', sourcePage: 4, body: 'Original PDF comment', quote: 'Passage from the page',
    }]));
    group.verified = await service.verify(group.items, book);
    await service.save([group], 0);
    const [item] = group.items;
    await db.annotations.update(item.id, { body: 'Edited in Iqra', updatedAt: 101 });
    item.embeddedRects = [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }];
    group.verified = await service.verify(group.items, book);
    await expect(service.save([group], 0)).resolves.toMatchObject({ linked: 1 });
    expect(await db.annotations.count()).toBe(1);
    expect(await db.annotations.get(item.id)).toMatchObject({
      body: 'Edited in Iqra', importedQuote: 'Passage from the page', embeddedRects: item.embeddedRects,
    });
    await expect(service.save([group], 0)).resolves.toMatchObject({ linked: 0, duplicates: 1 });
  });

  it('uses an exact imported resume page as a fallback without creating reading sessions or replacing native progress', async () => {
    const [group] = groupItems(await identifyEntries([{ ...base, kind: 'progress', status: 'reading', percent: 42,
      sha256: book.sha256, sourcePage: 4, sourceDate: 50 }]));
    group.verified = await service.verify(group.items, book);
    await service.save([group], 0);
    const position = TestBed.inject(PositionService);
    expect((await position.restore(book)).place.page).toBe(4);
    expect(await db.sessions.count()).toBe(0);
    await db.positions.add({ id: 'b:test', bookId: 'b', deviceId: 'test', updatedAt: 110, page: 2, offset: 0, zoom: 1, view: 'page' });
    expect((await position.restore(book)).place.page).toBe(2);
  });
});
