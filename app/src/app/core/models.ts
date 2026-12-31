// Data model from docs/specs/2026-11-14-iqra-design.md §7.

export type ID = string; // crypto.randomUUID()

export interface SyncMeta {
  id: ID;
  updatedAt: number; // ms, device clock, set on every local write
  deviceId: string; // stable per install, stored locally
  deleted?: boolean; // deletion marker; never hard-delete synced records
}

/** A book's primary subject, from the fixed list in books/subject/subjects.ts. */
export type BookSubject =
  | 'religion'
  | 'philosophy'
  | 'history'
  | 'biography'
  | 'literature'
  | 'poetry'
  | 'science'
  | 'technology'
  | 'business'
  | 'self-development'
  | 'psychology'
  | 'society'
  | 'language'
  | 'health'
  | 'arts'
  | 'other';

/** Fractional margins trimmed from each edge of a PDF page (0..0.35 each, opposite edges <= 0.6). */
export interface PageCrop {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Per-book PDF margin cropping preference. */
export interface MarginCrop {
  mode: 'off' | 'auto' | 'manual';
  /** Manual crop for all pages, or odd pages (1, 3, 5…) when `oddEven` is true. */
  all?: PageCrop;
  /** Manual crop for even pages (2, 4, 6…) when `oddEven` is true. */
  even?: PageCrop;
  /** When true in manual mode, odd pages use `all` and even pages use `even`. */
  oddEven?: boolean;
}

export interface Book extends SyncMeta {
  /** Existing books without a format are PDFs. EPUB pageCount counts spine items. */
  format?: 'pdf' | 'epub';
  title: string;
  author: string;
  driveFileId: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  pageCount: number;
  outline: OutlineNode[]; // captured once at upload; [] if the PDF has none
  coverFileId?: string;
  /** Optional reader override to render Iqra's editorial default cover instead of the extracted cover image. */
  useDefaultCover?: boolean;
  language: 'en' | 'ar' | 'other'; // detected at upload from page text; editable
  direction: 'ltr' | 'rtl'; // detected from the language at upload
  /** The reader's own choice; absent or 'auto' follows `direction`. Use effectiveDirection(). */
  textDirection?: 'auto' | 'rtl' | 'ltr';
  addedAt: number;
  lastOpenedAt?: number;
  status: 'to-read' | 'reading' | 'paused' | 'finished';
  startedAt?: number; // first day with >=3 pages read (set automatically)
  finishedAt?: number; // set when status becomes 'finished'
  categoryIds: ID[]; // a book can be in several categories
  tags: string[]; // free labels, lowercase-kebab
  /** Optional primary subject, separate from the reader's own categories. Used by subject badges. */
  subject?: BookSubject;
  favorite?: boolean;
  rating?: number; // integer 1-10
  review?: string;
  progressMode: 'last-page' | 'marked'; // per book [decided]
  pageMode: 'swipe' | 'scroll'; // per book
  pageCurl?: boolean; // optional for older books and backups
  marginCrop?: MarginCrop; // per-book PDF margin cropping preference
  lastPageReached: number; // furthest page opened (for last-page mode)
}

export interface OutlineNode {
  key: string; // index path, e.g. "3.1"
  title: string;
  page: number;
  children: OutlineNode[];
}
// Chapter page range = [node.page, nextNodeAtSameOrHigherLevel.page - 1], or to the book's end.

export interface Position extends SyncMeta {
  // id = `${bookId}:${deviceId}` (one per device)
  bookId: ID;
  page: number;
  offset: number; // 0..1 within the page
  zoom: number;
  view: 'page' | 'reflow';
  epub?: EpubLocation;
}

/** UTF-16 text offset in the sanitized spine item, before layout or annotations. */
export interface EpubLocation {
  version: 1;
  path: string;
  offset: number;
}

export interface EpubTextAnchor extends EpubLocation {
  end: number;
  quote: string;
  prefix: string;
  suffix: string;
}

export interface ReadMark extends SyncMeta {
  // id = `${bookId}:${page}`
  bookId: ID;
  page: number;
  read: boolean;
}

export type Rect = { x: number; y: number; w: number; h: number }; // 0..1, relative to the page at scale 1

export interface TextAnchor {
  page: number;
  start: { item: number; offset: number }; // pdf.js text-content item index + char offset
  end: { item: number; offset: number };
  rects: Rect[]; // computed once at creation; used for drawing
  quote: string; // the selected text, for lists, search and export
}

export type SummaryScope =
  | { kind: 'book' }
  | { kind: 'outline'; nodeKey: string; title: string; fromPage: number; toPage: number }
  | { kind: 'pages'; fromPage: number; toPage: number };

export interface Annotation extends SyncMeta {
  bookId: ID;
  type: 'highlight' | 'note' | 'area' | 'side-note' | 'summary' | 'bookmark';
  // highlight: colored text.  note: underlined text with a note, no color.
  // area: a rectangle on a page.  side-note: attached to a page, never drawn.
  page?: number; // all except summary
  color?: 'yellow' | 'green' | 'blue' | 'pink'; // highlight, area
  text?: TextAnchor; // highlight, note
  epub?: EpubLocation | EpubTextAnchor;
  rect?: Rect; // area
  scope?: SummaryScope; // summary
  body?: string; // note text / summary text
  /** The backing PDF already paints this markup. The record adds it to Iqra's Notes. */
  embeddedPdf?: boolean;
  embeddedRects?: Rect[];
  importedQuote?: string;
  tags: string[];
  createdAt: number;
}

export type ReadingImportSource = 'kindle' | 'play-books' | 'pdf';

export interface ReadingImportEntry {
  source: ReadingImportSource;
  sourceBook: string;
  title: string;
  author?: string;
  kind: 'highlight' | 'note' | 'bookmark' | 'progress';
  sourceItem?: string;
  quote?: string;
  body?: string;
  color?: Annotation['color'];
  locator?: string;
  sourceDate?: number;
  sourceDateLabel?: string;
  /** A numeric page is usable for navigation only with this exact file hash. */
  sha256?: string;
  sourcePage?: number;
  embeddedRects?: Rect[];
  percent?: number;
  status?: Book['status'];
  finishedAt?: number;
}

/** Imported history, saved unlinked items and receipts for linked annotations. */
export interface ReadingImport extends ReadingImportEntry, SyncMeta {
  bookId?: ID;
  annotationId?: ID;
  resumePage?: number;
}

export interface Category extends SyncMeta {
  name: string;
  order: number;
}

export interface UpNext extends SyncMeta {
  id: 'up-next';
  bookIds: ID[]; // ranked read-next list [decided]
}

export interface Goal extends SyncMeta {
  categoryId: ID | null; // null = all books
  /** Minutes read, unique pages read, or books finished. */
  measure: 'time' | 'pages' | 'books';
  target: number; // minutes, pages or books, per `period`
  /** How often the target repeats. Goals saved before periods existed have none and are weekly. Books goals use week, month or year. */
  period?: 'day' | 'week' | 'month' | 'year';
  /** When the goal was set. Older goals have none; badges then count from updatedAt. */
  createdAt?: number;
}

/** Reading reminders (spec 9.12). Every field is optional; the reminder code applies the defaults. */
export interface ReminderSettings {
  /** Google Calendar reminders on. */
  enabled?: boolean;
  /** Phone notifications on (Android app only; other devices ignore it). */
  phone?: boolean;
  days?: (0 | 1 | 2 | 3 | 4 | 5 | 6)[]; // JS getDay(): 0 = Sunday
  time?: string; // 'HH:mm' local
  quoteSource?: 'highlights' | 'builtin' | 'both';
  customQuotes?: string[];
  calendarId?: string;
}

export interface Settings extends SyncMeta {
  id: 'settings';
  defaultProgressMode: Book['progressMode'];
  defaultPageMode: Book['pageMode'];
  defaultPageCurl?: boolean;
  defaultEpubPageCurl?: boolean;
  defaultView: 'page' | 'reflow';
  /** Missing retains the default, which shows an exit summary. */
  showReadingSessionSummary?: boolean;
  /** Optional subtle marker beside paragraphs to select a paragraph in one tap (PDF & EPUB). */
  oneTapParagraphSelect?: boolean;
  /** Missing retains the default (true), which soft-deletes linked Review cards when a highlight or note is deleted. */
  deleteReviewWithNote?: boolean;
  /** Missing retains the default (true), showing the due count badge on the Review tab. */
  showReviewDueBadge?: boolean;
  readerTheme: 'paper' | 'sepia' | 'night';
  /** App appearance mode. 'calm' is retained alongside 'light' so older synced records and backups stay valid. */
  appTheme?: 'light' | 'calm' | 'dark' | 'system';
  /** Legacy light-theme choice retained for older records and backups. */
  appLightTheme?: 'light' | 'calm';
  /** Color palette applied across Light and Dark modes. Missing defaults to 'linen' (Warm Linen). Legacy 'emerald'/'atelier' values map cleanly on load. */
  appPalette?: 'linen' | 'modern' | 'emerald' | 'atelier';
  weekStartsOn: 0 | 1 | 6; // Sun / Mon / Sat; default 6 = Saturday [decided]
  reminders: ReminderSettings;
  cardDirection: 'en-ar' | 'ar-en' | 'mixed'; // phase 2
  /** The first-run intro was shown (or skipped). Syncs, so it is not repeated on another device. */
  introSeen?: boolean;
  /** The badges introduction was shown. Badges earned before it are summarized there instead of celebrated. */
  badgesIntroSeen?: boolean;
  /** Badge ids already celebrated at the end of a reading session. Undefined until the first check sets a baseline. */
  badgesCelebrated?: string[];
  /** Badge ids the reader has seen on the badges page; the others show a New marker. */
  badgesViewed?: string[];
}

export interface ReadingSession extends SyncMeta {
  // written by exactly one device, never edited
  bookId: ID;
  startedAt: number;
  endedAt: number;
  activeMs: number; // excludes idle time
  pagesRead: number[]; // pages that counted as read in this session (see 9.2)
}

export type ReviewKind = 'word' | 'phrase' | 'sentence' | 'highlight' | 'note';
export type ReviewLang = 'en' | 'ar';

/** Spaced-repetition state of a saved item, one schedule per direction is not kept: the item is one card. */
export interface ReviewSrs {
  due: number; // ms
  intervalDays: number;
  ease: number; // SM-2 ease factor, >= 1.3
  reps: number; // consecutive successful reviews
  lapses: number;
}

/** A word, phrase or sentence saved from a book to the language notebook, or a highlight or note added to Review. */
export interface ReviewItem extends SyncMeta {
  text: string; // as selected
  translation: string;
  kind: ReviewKind; // by length
  sourceLang: ReviewLang; // language of `text`
  bookId: ID;
  page: number;
  context: string; // the sentence it was selected in; '' when unknown
  note?: string;
  /** An optional question shown first in practice for a highlight or note; the saved text is the answer. */
  question?: string;
  tags?: string[];
  /** Optional page crop for a saved area highlight. Coordinates are relative to the page. */
  area?: Rect;
  /** The annotation this item was made from. */
  annotationId?: ID;
  srs: ReviewSrs;
  /** Local 'YYYY-MM-DD' days on which the item was graded, each once. Feeds the review badges. */
  reviewDays?: string[];
  createdAt: number;
}

export type TableName =
  | 'books'
  | 'categories'
  | 'upNext'
  | 'goals'
  | 'settings'
  | 'annotations'
  | 'positions'
  | 'readMarks'
  | 'sessions'
  | 'readingImports'
  | 'review';

export type SyncRecord = SyncMeta & Record<string, unknown>;
