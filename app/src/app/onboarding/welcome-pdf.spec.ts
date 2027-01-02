import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IqraDb } from '../core/db';
import { newId } from '../core/ids';
import { getDevicePref } from '../core/device-prefs';
import { WELCOME_PDF_SEEDED_KEY, seedWelcomePdfIfNeeded, welcomePdfName, welcomePdfPath } from './welcome-pdf';

describe('seedWelcomePdfIfNeeded', () => {
  let db: IqraDb;

  beforeEach(() => {
    localStorage.clear();
    db = new IqraDb(`iqra-test-${newId()}`);
  });

  afterEach(async () => {
    await db.delete();
  });

  it('builds localized PDF paths and filenames', () => {
    expect(welcomePdfPath('ar')).toBe('welcome/iqra-welcome-ar.pdf');
    expect(welcomePdfPath('en')).toBe('welcome/iqra-welcome-en.pdf');
    expect(welcomePdfName('ar')).toContain('.pdf');
    expect(welcomePdfName('en')).toContain('.pdf');
  });

  it('seeds once silently when the library is empty and marks welcomePdfSeeded', async () => {
    const importer = { importFiles: vi.fn().mockResolvedValue({ added: ['sample-1'], skipped: [] }) };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' })));

    expect(await seedWelcomePdfIfNeeded(db, importer, false, fetcher)).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(importer.importFiles).toHaveBeenCalledWith(
      [expect.objectContaining({ type: 'application/pdf' })],
      'sample',
      { silent: true },
    );
    expect(getDevicePref(WELCOME_PDF_SEEDED_KEY, false)).toBe(true);

    // Calling again never re-seeds.
    expect(await seedWelcomePdfIfNeeded(db, importer, false, fetcher)).toBe(false);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('skips seeding when any book row exists (including soft-deleted tombstones)', async () => {
    await db.books.put({
      id: 'gone', deviceId: 'dev', updatedAt: 1, deleted: true,
      title: 'Deleted', author: '', driveFileId: '', fileName: 'd.pdf', sizeBytes: 1,
      sha256: 'x', pageCount: 1, outline: [], language: 'en', direction: 'ltr',
      addedAt: 1, status: 'to-read', categoryIds: [], tags: [],
      progressMode: 'last-page', pageMode: 'swipe', lastPageReached: 0,
    });
    const importer = { importFiles: vi.fn() };
    const fetcher = vi.fn<typeof fetch>();

    expect(await seedWelcomePdfIfNeeded(db, importer, false, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    expect(importer.importFiles).not.toHaveBeenCalled();
  });

  it('skips seeding when suppressed and clears the seeded flag if fetch fails', async () => {
    const importer = { importFiles: vi.fn() };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 500 }));

    expect(await seedWelcomePdfIfNeeded(db, importer, true, fetcher)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();

    expect(await seedWelcomePdfIfNeeded(db, importer, false, fetcher)).toBe(false);
    expect(getDevicePref(WELCOME_PDF_SEEDED_KEY, false)).toBe(false);
  });
});
