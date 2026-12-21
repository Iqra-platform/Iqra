import { diag } from '../debug/diag-log';
import { InjectionToken, signal } from '@angular/core';
import Dexie, { type Table } from 'dexie';
import type {
  Annotation,
  Book,
  Category,
  Goal,
  ID,
  Position,
  ReadMark,
  ReadingImport,
  ReadingSession,
  Settings,
  ReviewItem,
  UpNext,
} from './models';

/** A book file kept on this device only. */
export interface BookFile {
  bookId: ID;
  blob: Blob;
  sizeBytes: number;
  savedAt: number;
}

/** A device-side cache of a cover JPEG. */
export interface CoverFile {
  bookId: ID;
  blob: Blob;
}

/** Per-shard sync bookkeeping, owned by the sync engine. */
export interface SyncState {
  shard: string;
  remoteId?: string;
  remoteModified?: string;
  /** Optional on legacy rows. Incremented whenever a shard becomes dirty. */
  dirtyVersion?: number;
  /** Whether the merged remote shard contains records which need the original document preserved. */
  requiresMergeRead?: boolean;
  /** Set after checking a legacy book shard for positions during S3 migration. */
  legacyPositionsChecked?: boolean;
  dirty: boolean;
  error?: string;
}

/** A cached translation, keyed by direction and text. Local only. */
export interface TranslationCacheEntry {
  key: string;
  translation: string;
  at: number;
}

/** An upload that has not finished yet. */
export interface PendingUpload {
  id: ID;
  bookId: ID;
  kind: 'pdf' | 'epub' | 'cover';
  attempts: number;
}

/** A Drive file to delete once it is safe to do so. */
export interface PendingDriveDelete {
  fileId: string;
  notBefore: number;
}

/** The local IndexedDB database. Synced stores mirror models.ts. */
export class IqraDb extends Dexie {
  declare books: Table<Book, ID>;
  declare categories: Table<Category, ID>;
  declare upNext: Table<UpNext, ID>;
  declare goals: Table<Goal, ID>;
  declare settings: Table<Settings, ID>;
  declare annotations: Table<Annotation, ID>;
  declare positions: Table<Position, ID>;
  declare readMarks: Table<ReadMark, ID>;
  declare readingImports: Table<ReadingImport, ID>;
  declare sessions: Table<ReadingSession, ID>;
  declare review: Table<ReviewItem, ID>;
  declare bookFiles: Table<BookFile, ID>;
  declare covers: Table<CoverFile, ID>;
  declare syncState: Table<SyncState, string>;
  declare pendingUploads: Table<PendingUpload, ID>;
  declare pendingDriveDeletes: Table<PendingDriveDelete, string>;
  declare translationCache: Table<TranslationCacheEntry, string>;
  /** Dormant version-six pilot store, retained for existing profiles and rollback. */
  declare readingPilot: Table<{ scope: [string, string]; [key: string]: unknown }, [string, string]>;

  /** True while an upgrade of this database is waiting for another tab (an old version of the app) to let go. */
  private readonly blockedSignal = signal(false);
  readonly blocked = this.blockedSignal.asReadonly();

  /**
   * Another tab opened a newer version of the database: this connection must close or that upgrade waits forever, and the
   * new tab (or this one, after a deploy) then shows no data. Close and reload to pick up the new code.
   * `hooks.reload` is replaced in tests.
   */
  constructor(name = 'iqra', hooks: { reload?: () => void } = {}) {
    super(name);
    const reload = hooks.reload ?? (() => location.reload());
    this.on('versionchange', () => {
      diag('db', 'versionchange: closing and reloading');
      this.close();
      reload();
      return false;
    });
    this.on('blocked', () => {
      diag('db', 'upgrade blocked by another tab');
      this.blockedSignal.set(true);
    });
    this.on('ready', () => {
      diag('db', 'open', { version: this.verno });
      this.blockedSignal.set(false);
    });
    this.version(1).stores({
      books: 'id, updatedAt, sha256, status, lastOpenedAt, addedAt',
      categories: 'id',
      upNext: 'id',
      goals: 'id',
      settings: 'id',
      annotations: 'id, bookId, updatedAt',
      positions: 'id, bookId',
      readMarks: 'id, bookId',
      sessions: 'id, bookId, startedAt',
      words: 'id',
      pdfFiles: 'bookId',
      covers: 'bookId',
      syncState: 'shard',
      pendingUploads: 'id, bookId',
      pendingDriveDeletes: 'fileId',
    });
    // The language notebook replaces the unused `words` store; translations are cached locally.
    this.version(2).stores({
      words: null,
      review: 'id, bookId, updatedAt',
      translationCache: 'key',
    });
    this.version(3).stores({ bookFiles: 'bookId' }).upgrade(async (tx) => {
      const legacy = tx.table<BookFile, ID>('pdfFiles');
      const books = tx.table<BookFile, ID>('bookFiles');
      for (const id of await legacy.toCollection().primaryKeys()) {
        const file = await legacy.get(id);
        if (file) await books.put(file);
        await legacy.delete(id);
      }
    });
    this.version(4).stores({ pdfFiles: null });
    this.version(5).stores({ readingImports: 'id, bookId, sourceBook' });
    this.version(6).stores({ readingPilot: 'scope' });
  }
}

/** The app database. Tests provide a fresh IqraDb with a unique name. */
export const DB = new InjectionToken<IqraDb>('db', {
  providedIn: 'root',
  factory: () => new IqraDb(),
});
