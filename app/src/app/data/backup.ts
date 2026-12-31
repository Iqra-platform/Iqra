import { mergeTable } from '../sync/merge';
import type { SyncRecord, TableName } from '../core/models';
import { EPUB_ID_PREFIX } from '../books/book-format';

export const BACKUP_VERSION = 1;
const EPUB_BACKUP_VERSION = 2;
const MAX_BACKUP_CHARS = 50 * 1024 * 1024;

export const BACKUP_TABLES: readonly TableName[] = [
  'books', 'categories', 'upNext', 'goals', 'settings', 'annotations', 'positions', 'readMarks', 'sessions', 'review', 'readingImports',
];

export type BackupTables = Partial<Record<TableName, SyncRecord[]>>;

export interface Backup {
  schemaVersion: 1 | 2;
  exportedAt: number;
  tables: BackupTables;
}

export type ParseResult =
  | { ok: true; tables: BackupTables }
  | { ok: false; error: 'not-json' | 'wrong-version' | 'bad-shape' | 'too-large' }
  | { ok: false; error: 'bad-record'; table: TableName; index: number };

/** Every table's records, tombstones included. PDFs and covers are not part of a backup. */
export function buildBackup(tables: BackupTables, now: number): Backup {
  const containsEpub = Object.values(tables).some((records) => records.some(isEpubRecord));
  return { schemaVersion: containsEpub ? EPUB_BACKUP_VERSION : BACKUP_VERSION, exportedAt: now, tables };
}

function isEpubRecord(record: SyncRecord): boolean {
  return String(record['bookId'] ?? record.id).startsWith(EPUB_ID_PREFIX);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

type Check = (v: unknown) => boolean;
const str: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const nonNeg: Check = (v) => num(v) && (v as number) >= 0;
const positiveInt: Check = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const bool: Check = (v) => typeof v === 'boolean';
const list = (item: Check): Check => (v) => Array.isArray(v) && v.every(item);
const oneOf = (...allowed: unknown[]): Check => (v) => allowed.includes(v);
const opt = (check: Check): Check => (v) => v === undefined || check(v);
const shape = (fields: Record<string, Check>): Check => (v) => isObject(v) && Object.entries(fields).every(([k, check]) => check(v[k]));

const rect = shape({ x: num, y: num, w: num, h: num });
const point = shape({ item: num, offset: num });
const textAnchor = shape({ page: num, start: point, end: point, rects: list(rect), quote: str });
const epubOffset: Check = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const epubLocation = shape({ version: oneOf(1), path: (v) => typeof v === 'string' && v.length > 0, offset: epubOffset });
const epubAnchor = (v: unknown): boolean => {
  if (!isObject(v) || !epubLocation(v)) return false;
  if (v['end'] === undefined) return v['quote'] === undefined;
  return epubOffset(v['end']) && (v['end'] as number) > (v['offset'] as number) && str(v['quote']) && str(v['prefix']) && str(v['suffix']);
};
const scope: Check = (v) => {
  if (!isObject(v)) return false;
  if (v['kind'] === 'book') return true;
  if (v['kind'] === 'pages') return num(v['fromPage']) && num(v['toPage']);
  return v['kind'] === 'outline' && str(v['nodeKey']) && str(v['title']) && num(v['fromPage']) && num(v['toPage']);
};
const outlineNode: Check = (v) => isObject(v) && str(v['key']) && str(v['title']) && num(v['page']) && list(outlineNode)(v['children']);
const edgeCrop: Check = (v) => num(v) && (v as number) >= 0 && (v as number) <= 0.35;
const pageCrop: Check = (v) =>
  isObject(v) && edgeCrop(v['top']) && edgeCrop(v['right']) && edgeCrop(v['bottom']) && edgeCrop(v['left'])
  && (v['left'] as number) + (v['right'] as number) <= 0.6 + 1e-6
  && (v['top'] as number) + (v['bottom'] as number) <= 0.6 + 1e-6;
const marginCrop: Check = shape({
  mode: oneOf('off', 'auto', 'manual'),
  all: opt(pageCrop),
  even: opt(pageCrop),
  oddEven: opt(bool),
});

/** The fields the app dereferences, per table (on top of the common id, updatedAt, deviceId, deleted). */
const FIELDS: Partial<Record<TableName, Record<string, Check>>> = {
  books: {
    format: opt(oneOf('pdf', 'epub')),
    title: str, author: str, driveFileId: str, fileName: str, sha256: str, sizeBytes: nonNeg, pageCount: nonNeg, addedAt: num, lastPageReached: nonNeg,
    outline: list(outlineNode), categoryIds: list(str), tags: list(str),
    language: oneOf('en', 'ar', 'other'), direction: oneOf('ltr', 'rtl'), textDirection: opt(oneOf('auto', 'rtl', 'ltr')), status: oneOf('to-read', 'reading', 'paused', 'finished'),
    progressMode: oneOf('last-page', 'marked'), pageMode: oneOf('swipe', 'scroll'), pageCurl: opt(bool),
    marginCrop: opt(marginCrop),
    coverFileId: opt(str), useDefaultCover: opt(bool), lastOpenedAt: opt(num), startedAt: opt(num), finishedAt: opt(num), rating: opt(num), review: opt(str), subject: opt(str), favorite: opt(bool),
  },
  categories: { name: str, order: num },
  upNext: { bookIds: list(str) },
  goals: { categoryId: (v) => v === null || str(v), measure: oneOf('time', 'pages', 'books'), target: nonNeg, period: opt(oneOf('day', 'week', 'month', 'year')), createdAt: opt(num) },
  settings: {
    defaultProgressMode: oneOf('last-page', 'marked'), defaultPageMode: oneOf('swipe', 'scroll'), defaultView: oneOf('page', 'reflow'),
    defaultPageCurl: opt(bool), defaultEpubPageCurl: opt(bool), showReadingSessionSummary: opt(bool),
    oneTapParagraphSelect: opt(bool), deleteReviewWithNote: opt(bool), showReviewDueBadge: opt(bool),
    readerTheme: oneOf('paper', 'sepia', 'night'), appTheme: opt(oneOf('light', 'calm', 'dark', 'system')),
    appLightTheme: opt(oneOf('light', 'calm')),
    appPalette: opt(oneOf('linen', 'modern', 'emerald', 'atelier')),
    weekStartsOn: oneOf(0, 1, 6), cardDirection: oneOf('en-ar', 'ar-en', 'mixed'), introSeen: opt(bool), badgesIntroSeen: opt(bool), badgesCelebrated: opt(list(str)), badgesViewed: opt(list(str)),
    reminders: shape({
      enabled: opt(bool), days: opt(list(oneOf(0, 1, 2, 3, 4, 5, 6))), time: opt(str), quoteSource: opt(oneOf('highlights', 'builtin', 'both')),
      customQuotes: opt(list(str)), calendarId: opt(str),
    }),
  },
  annotations: {
    bookId: str, createdAt: num, tags: list(str),
    type: oneOf('highlight', 'note', 'area', 'side-note', 'summary', 'bookmark'),
    page: opt(num), color: opt(oneOf('yellow', 'green', 'blue', 'pink')), text: opt(textAnchor), epub: opt(epubAnchor), rect: opt(rect), scope: opt(scope), body: opt(str),
    embeddedPdf: opt(bool), embeddedRects: opt(list(rect)), importedQuote: opt(str),
  },
  positions: { bookId: str, page: num, offset: num, zoom: num, view: oneOf('page', 'reflow'), epub: opt(epubLocation) },
  readMarks: { bookId: str, page: num, read: bool },
  review: {
    text: str, translation: str, bookId: str, page: num, context: str, createdAt: num,
    kind: oneOf('word', 'phrase', 'sentence', 'highlight', 'note'), sourceLang: oneOf('en', 'ar'), note: opt(str), question: opt(str), tags: opt(list(str)), annotationId: opt(str), area: opt(rect), reviewDays: opt(list(str)),
    srs: shape({ due: num, intervalDays: nonNeg, ease: num, reps: nonNeg, lapses: nonNeg }),
  },
  sessions: { bookId: str, startedAt: num, endedAt: num, activeMs: nonNeg, pagesRead: list(num) },
  readingImports: {
    source: oneOf('kindle', 'play-books', 'pdf'), sourceBook: str, title: str, author: opt(str),
    kind: oneOf('highlight', 'note', 'bookmark', 'progress'), sourceItem: opt(str),
    quote: opt(str), body: opt(str), color: opt(oneOf('yellow', 'green', 'blue', 'pink')), locator: opt(str),
    sourceDate: opt(num), sourceDateLabel: opt(str), sha256: opt(str), sourcePage: opt(positiveInt), embeddedRects: opt(list(rect)),
    percent: opt((v) => nonNeg(v) && (v as number) <= 100),
    status: opt(oneOf('to-read', 'reading', 'paused', 'finished')), finishedAt: opt(num),
    bookId: opt(str), annotationId: opt(str), resumePage: opt(positiveInt),
  },
};

const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;

/** True when the record has the right JS type in every field the app relies on. Nothing is defaulted or dropped. */
function validRecord(table: TableName, r: unknown): r is SyncRecord {
  if (!isObject(r)) return false;
  if (typeof r['id'] !== 'string' || r['id'] === '' || typeof r['deviceId'] !== 'string') return false;
  // A far-future updatedAt would win every merge and shadow real edits.
  if (!num(r['updatedAt']) || (r['updatedAt'] as number) > Date.now() + MAX_FUTURE_MS) return false;
  if (!opt(bool)(r['deleted'])) return false;
  if (table === 'books' && r['id'].startsWith(EPUB_ID_PREFIX) !== (r['format'] === 'epub')) return false;
  return Object.entries(FIELDS[table] ?? {}).every(([k, check]) => check(r[k]));
}

/**
 * Reads a backup file's text. Nothing is returned unless the whole file checks out, so a bad file
 * can never be half applied. Tables Iqra does not know are ignored.
 */
export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, error: 'too-large' };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not-json' };
  }
  if (!isObject(doc)) return { ok: false, error: 'bad-shape' };
  if (doc['schemaVersion'] !== BACKUP_VERSION && doc['schemaVersion'] !== EPUB_BACKUP_VERSION) return { ok: false, error: 'wrong-version' };
  const raw = doc['tables'];
  if (!isObject(raw)) return { ok: false, error: 'bad-shape' };

  const tables: BackupTables = {};
  for (const name of BACKUP_TABLES) {
    if (!Object.prototype.hasOwnProperty.call(raw, name)) continue;
    const records = raw[name];
    if (!Array.isArray(records)) return { ok: false, error: 'bad-shape' };
    const bad = records.findIndex((r) => !validRecord(name, r));
    if (bad >= 0) return { ok: false, error: 'bad-record', table: name, index: bad };
    tables[name] = records as SyncRecord[];
  }
  return { ok: true, tables };
}

/** The sync merge rule: higher updatedAt wins, a tie goes to the higher deviceId. Records only on one side are kept. */
export function mergeInto(existing: SyncRecord[], incoming: SyncRecord[]): SyncRecord[] {
  return mergeTable(existing, incoming).merged;
}
