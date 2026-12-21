import { SyncRecord, TableName } from '../core/models';
import { EPUB_ID_PREFIX } from '../books/book-format';

export const SCHEMA_VERSION = 1 as const;

/** The JSON document stored in one Drive file. */
export interface ShardDoc {
  schemaVersion: 1;
  tables: Partial<Record<TableName, SyncRecord[]>>;
}

/** The Drive file name a record lives in. */
export function shardFor(table: TableName, rec: SyncRecord): string {
  const epub = String(rec['bookId'] ?? rec.id).startsWith(EPUB_ID_PREFIX);
  switch (table) {
    case 'readingImports':
      return 'reading-imports.json';
    case 'books':
      return epub ? 'epub-library.json' : 'library.json';
    case 'categories':
    case 'upNext':
    case 'goals':
    case 'settings':
      return 'library.json';
    case 'positions':
      return epub ? 'epub-positions.json' : 'positions.json';
    case 'annotations':
    case 'readMarks':
      return `${epub ? 'epub-' : ''}book-${String(rec['bookId'])}.json`;
    case 'sessions': {
      const d = new Date(rec['startedAt'] as number);
      const month = String(d.getUTCMonth() + 1).padStart(2, '0');
      return `${epub ? 'epub-' : ''}sessions-${d.getUTCFullYear()}-${month}.json`;
    }
    case 'review':
      return epub ? 'epub-review.json' : 'review.json';
  }
}
