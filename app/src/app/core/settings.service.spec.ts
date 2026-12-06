import { TestBed } from '@angular/core/testing';
import { CLOCK } from './clock';
import { DB, IqraDb } from './db';
import type { Book, Position, ReadMark, Annotation } from './models';
import { Repo } from './repo';
import { newId } from './ids';
import { DEFAULT_SETTINGS, SettingsService } from './settings.service';

describe('SettingsService', () => {
  let db: IqraDb;
  let service: SettingsService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: DB, useFactory: () => new IqraDb(`iqra-test-${newId()}`) },
        { provide: CLOCK, useValue: { now: () => 1000 } },
      ],
    });
    db = TestBed.inject(DB);
    service = TestBed.inject(SettingsService);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await db.delete();
  });

  it('serves the defaults with id settings until a record exists', async () => {
    expect(service.settings()).toMatchObject({
      ...DEFAULT_SETTINGS,
      id: 'settings',
    });
    expect(await db.settings.get('settings')).toBeUndefined();
  });

  it('has the owner defaults: week starts Saturday, scroll mode, page view, last page, paper', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ weekStartsOn: 6, defaultPageMode: 'scroll', defaultView: 'page', defaultProgressMode: 'last-page', readerTheme: 'paper' });
  });

  it('starts new readers on the Calm theme, which System also uses by day', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ appTheme: 'calm', appLightTheme: 'calm' });
  });

  it('keeps an existing record without a theme on its stored value instead of the new default', async () => {
    const { appTheme: _a, appLightTheme: _l, ...old } = { ...DEFAULT_SETTINGS, id: 'settings' as const, updatedAt: 1, deviceId: 'd' };
    await db.settings.put(old);
    await vi.waitFor(() => expect(service.settings().updatedAt).toBe(1));
    expect(service.settings().appTheme).toBeUndefined();
    expect(service.settings().appLightTheme).toBeUndefined();
  });

  it('defaults the reader theme to night when the system prefers dark', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const dark = TestBed.runInInjectionContext(() => new SettingsService());
    expect(dark.settings().readerTheme).toBe('night');
  });

  it('update persists the patch and the signal follows', async () => {
    await service.update({ readerTheme: 'night' });

    const stored = await db.settings.get('settings');
    expect(stored).toMatchObject({ id: 'settings', readerTheme: 'night', defaultView: 'page' });
    await vi.waitFor(() => expect(service.settings().readerTheme).toBe('night'));
  });

  it('update keeps earlier patches when called twice in a row', async () => {
    await service.update({ readerTheme: 'sepia' });
    await service.update({ defaultView: 'reflow' });

    const stored = await db.settings.get('settings');
    expect(stored).toMatchObject({ readerTheme: 'sepia', defaultView: 'reflow' });
  });
  it('keeps independent settings updates issued at the same time', async () => {
    await Promise.all([service.update({ defaultEpubPageCurl: true }), service.update({ readerTheme: 'sepia' })]);
    expect(await db.settings.get('settings')).toMatchObject({ defaultEpubPageCurl: true, readerTheme: 'sepia' });
  });

  it('applies per-format reading defaults atomically without touching reading data', async () => {
    const meta = { updatedAt: 10, deviceId: 'seed' };
    const base: Book = {
      ...meta, id: 'pdf', title: 'Sample', author: '', driveFileId: '', fileName: 'sample.pdf', sizeBytes: 1,
      sha256: 'example', pageCount: 20, outline: [], language: 'ar', direction: 'rtl', textDirection: 'ltr',
      addedAt: 1, status: 'paused', categoryIds: [], tags: [], progressMode: 'last-page', pageMode: 'scroll', lastPageReached: 8,
    };
    const epub: Book = { ...base, id: 'epub', format: 'epub', fileName: 'sample.epub' };
    const deleted = { ...base, id: 'deleted', deleted: true };
    const position: Position = { ...meta, id: 'position', bookId: epub.id, page: 2, offset: .5, zoom: 1, view: 'reflow',
      epub: { version: 1, path: 'chapter2.xhtml', offset: 410 } };
    const mark: ReadMark = { ...meta, id: 'mark', bookId: base.id, page: 4, read: true };
    const note: Annotation = { ...meta, id: 'note', bookId: base.id, page: 4, type: 'note', body: 'Saved note', tags: [], createdAt: 2 };
    await db.books.bulkPut([base, epub, deleted]);
    await db.positions.put(position);
    await db.readMarks.put(mark);
    await db.annotations.put(note);
    await service.update({ defaultPageMode: 'swipe', defaultPageCurl: true, defaultEpubPageCurl: true, defaultProgressMode: 'marked' });
    const changes: string[] = [];
    const subscription = TestBed.inject(Repo).changes$.subscribe((e) => changes.push(e.rec.id));

    expect(await service.applyReadingDefaults()).toBe(2);
    expect(await db.books.get('pdf')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'marked',
      lastPageReached: 8, textDirection: 'ltr', status: 'paused' });
    expect(await db.books.get('epub')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'last-page' });
    expect(await db.books.get('deleted')).toEqual(deleted);
    expect(await db.positions.get(position.id)).toEqual(position);
    expect(await db.readMarks.get(mark.id)).toEqual(mark);
    expect(await db.annotations.get(note.id)).toEqual(note);
    expect(changes.sort()).toEqual(['epub', 'pdf']);
    expect(await service.applyReadingDefaults()).toBe(0);
    expect(changes).toHaveLength(2);
    subscription.unsubscribe();
  });

});
