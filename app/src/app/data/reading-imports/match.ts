import { buildAnchor, locateQuote, occurrenceOf } from '../../annotations/anchor';
import type { Annotation, Book, ReadingImportEntry } from '../../core/models';
import { buildChapter, ChapterText } from '../../epub/chapter';
import { EpubPublication } from '../../epub/publication';
import { PdfSession } from '../../reader/pdf-session';
import { normalizeWithMap } from '../../reader/text';
import { importedText } from './formats';

export interface VerifiedImportLink {
  book: Book;
  annotation?: Pick<Annotation, 'type' | 'page' | 'text' | 'epub' | 'embeddedPdf' | 'embeddedRects' | 'importedQuote'>;
  resumePage?: number;
}

export function suggestBook(entry: ReadingImportEntry, books: Book[]): Book | undefined {
  const exact = entry.sha256 && books.find((book) => book.sha256 === entry.sha256);
  if (exact) return exact;
  const title = normalizeWithMap(entry.title).text;
  const author = normalizeWithMap(entry.author ?? '').text;
  const candidates = books.filter((book) => normalizeWithMap(book.title).text === title
    && (!author || !book.author || normalizeWithMap(book.author).text === author));
  return candidates.length === 1 ? candidates[0] : undefined;
}

function exactFileLink(entry: ReadingImportEntry, book: Book): VerifiedImportLink | undefined {
  if (!entry.sha256 || entry.sha256 !== book.sha256 || !entry.sourcePage || entry.sourcePage > book.pageCount) return undefined;
  const page = entry.sourcePage;
  if (entry.kind === 'progress') return { book, resumePage: page };
  const type = entry.kind === 'note' ? 'side-note' : entry.kind;
  return { book, annotation: { type, page, embeddedPdf: entry.source === 'pdf', embeddedRects: entry.embeddedRects, importedQuote: entry.quote } };
}

function quoteType(entry: ReadingImportEntry): 'highlight' | 'note' | 'bookmark' {
  return entry.kind === 'note' || entry.kind === 'bookmark' ? entry.kind : 'highlight';
}

type PendingQuote = { id: string; row: ReadingImportEntry; quote: string };
const LETTER_OR_NUMBER = /[\p{L}\p{N}\p{M}]/u;

function quoteHits(page: ReturnType<typeof normalizeWithMap>, quote: string, length: number) {
  const hits: { start: number; end: number }[] = [];
  for (let at = page.text.indexOf(quote); at >= 0; at = page.text.indexOf(quote, at + 1)) {
    const end = at + quote.length;
    const touchesBefore = LETTER_OR_NUMBER.test(quote[0]) && LETTER_OR_NUMBER.test(page.text[at - 1] ?? '');
    const touchesAfter = LETTER_OR_NUMBER.test(quote.at(-1) ?? '') && LETTER_OR_NUMBER.test(page.text[end] ?? '');
    if (touchesBefore || touchesAfter) continue;
    hits.push({ start: page.map[at], end: page.map[end] ?? length });
    if (hits.length === 2) break;
  }
  return hits;
}

/** Match only unique passages across the full edition. Page labels in other readers are not Iqra pages. */
export async function verifyLinks(
  rows: readonly (ReadingImportEntry & { id: string })[], book: Book, blob?: Blob, signal?: AbortSignal,
): Promise<Map<string, VerifiedImportLink>> {
  const result = new Map<string, VerifiedImportLink>();
  const quotes: PendingQuote[] = [];
  for (const row of rows) {
    const exact = exactFileLink(row, book);
    if (exact) result.set(row.id, exact);
    else if (row.kind === 'progress' && (row.percent !== undefined || row.status || row.finishedAt || row.locator)) result.set(row.id, { book });
    else if (row.quote && row.quote.length <= 8_000 && row.kind !== 'progress') {
      const quote = normalizeWithMap(importedText(row.quote)).text;
      if (quote) quotes.push({ id: row.id, row, quote });
    }
  }
  if (!blob || !quotes.length) return result;
  const matches = book.format === 'epub' ? await matchEpub(quotes, blob, signal) : await matchPdf(quotes, book, blob, signal);
  for (const [id, annotation] of matches) result.set(id, { book, annotation });
  return result;
}

type VerifiedAnnotation = NonNullable<VerifiedImportLink['annotation']>;

async function matchPdf(quotes: PendingQuote[], book: Book, blob: Blob, signal?: AbortSignal) {
  const session = await PdfSession.open({ kind: 'local', blob });
  const matches = new Map<string, VerifiedAnnotation>();
  const ambiguous = new Set<string>();
  try {
    session.setDirectionChoice(book.textDirection === 'rtl' || book.textDirection === 'ltr' ? book.textDirection : undefined);
    for (let page = 1; page <= session.numPages; page++) {
      signal?.throwIfAborted();
      const text = await session.pageText(page);
      const normalized = normalizeWithMap(text);
      for (const { id, row, quote } of quotes) {
        if (ambiguous.has(id)) continue;
        const hits = quoteHits(normalized, quote, text.length);
        if (hits.length === 0) continue;
        if (hits.length > 1 || matches.has(id)) {
          matches.delete(id);
          ambiguous.add(id);
          continue;
        }
        const pageQuote = text.slice(hits[0].start, hits[0].end);
        const items = await session.textItems(page);
        const range = occurrenceOf(items, pageQuote, { item: 0, offset: 0 });
        // A text match inside a larger word or an extraction with multiple interpretations is ambiguous.
        if (!range?.wordStart || !range.wordEnd || locateQuote(items, pageQuote, 1)) {
          ambiguous.add(id);
          continue;
        }
        const type = quoteType(row);
        matches.set(id, type === 'bookmark' ? { page, type }
          : { page, type, text: buildAnchor(items, page, range.start, range.end, await session.pageSize(page)) });
      }
    }
    return matches;
  } finally {
    session.destroy();
  }
}

async function matchEpub(quotes: PendingQuote[], blob: Blob, signal?: AbortSignal) {
  const publication = await EpubPublication.open(blob);
  const matches = new Map<string, VerifiedAnnotation>();
  const ambiguous = new Set<string>();
  try {
    for (const [index, { path }] of publication.spine.entries()) {
      signal?.throwIfAborted();
      const chapter = new ChapterText(buildChapter(await publication.section(path, signal), path, publication.language).main);
      const normalized = normalizeWithMap(chapter.text);
      for (const { id, row, quote } of quotes) {
        if (ambiguous.has(id)) continue;
        const hits = quoteHits(normalized, quote, chapter.text.length);
        if (hits.length === 0) continue;
        if (hits.length > 1 || matches.has(id)) {
          matches.delete(id);
          ambiguous.add(id);
          continue;
        }
        const { start, end } = hits[0];
        const type = quoteType(row);
        const epub = type === 'bookmark' ? { version: 1 as const, path, offset: start }
          : chapter.selection(path, chapter.range(start, end));
        if (epub) matches.set(id, { type, page: index + 1, epub });
      }
    }
    return matches;
  } finally {
    await publication.close();
  }
}
