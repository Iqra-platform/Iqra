import type { ReadingImportEntry } from '../../core/models';

export interface ParsedReadingImport {
  entries: ReadingImportEntry[];
  skipped: number;
}

export const MAX_EXPORT_BYTES = 50 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const MAX_RECORDS = 10_000;

export class ReadingImportError extends Error {
  constructor(readonly reason: 'format' | 'size') {
    super(reason);
  }
}

export function importedText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function htmlRoot(html: string): DocumentFragment {
  const template = document.createElement('template');
  // The import reads text and attributes from inert template contents. No nodes enter the app.
  template.innerHTML = html;
  for (const node of template.content.querySelectorAll('script, style, noscript, template')) node.remove();
  for (const br of template.content.querySelectorAll('br')) br.replaceWith('\n');
  return template.content;
}

function textOf(node: ParentNode, selector: string): string {
  return node.querySelector(selector)?.textContent?.trim() ?? '';
}

export function sourceTimestamp(label: string): number | undefined {
  // A local time without an offset must not change depending on the importing device's time zone.
  if (!/^\d{4}-\d{2}-\d{2}(?:$|T.*(?:Z|[+-]\d{2}:?\d{2})$)/i.test(label)) return undefined;
  const time = Date.parse(label);
  return Number.isFinite(time) ? time : undefined;
}

export function sourceBookKey(title: string, author?: string): string {
  return JSON.stringify([importedText(title).normalize('NFC').toLowerCase(), importedText(author ?? '').normalize('NFC').toLowerCase()]);
}

function kindleLocator(label: string): string | undefined {
  const clean = label.replace(/[,\u066c](?=\d{3}\b)/g, '');
  const location = clean.match(/(?:location|posición|position|posizione|lokation|posição|locatie|الموقع)\s*[:#]?\s*([\d٠-٩]+)(?:\s*[-–]\s*[\d٠-٩]+)?/i);
  const page = clean.match(/(?:page|página|seite|pagina|صفحة)\s*[:#]?\s*([\d٠-٩]+)/i);
  const latin = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
  return location ? 'Location ' + latin(location[1]) : page ? 'Page ' + latin(page[1]) : undefined;
}

function kindleKind(label: string): ReadingImportEntry['kind'] | undefined {
  if (/\b(highlight|subrayado|markierung|surlignement|evidenziazione|destaque|markering)\b|تمييز|تظليل/i.test(label)) return 'highlight';
  if (/\b(bookmark|marcador|lesezeichen|signet|segnalibro|bladwijzer)\b|إشارة مرجعية/i.test(label)) return 'bookmark';
  if (/\b(note|nota|notiz|notitie)\b|ملاحظة/i.test(label)) return 'note';
  return undefined;
}

function kindleEntry(title: string, author: string, heading: string, content: string): ReadingImportEntry | undefined {
  const kind = kindleKind(heading);
  const locator = kindleLocator(heading);
  if (!kind || (kind === 'bookmark' ? !locator : !content)) return undefined;
  const shade = heading.match(/\b(yellow|green|blue|pink)\b/i)?.[1].toLowerCase() as ReadingImportEntry['color'];
  return {
    source: 'kindle', sourceBook: sourceBookKey(title, author), title, author: author || undefined, kind, locator,
    quote: kind === 'highlight' ? content : undefined,
    body: kind === 'note' ? content : undefined,
    color: kind === 'highlight' ? shade : undefined,
  };
}

function fillKindleNoteQuotes(entries: ReadingImportEntry[]): void {
  const quotes = new Map<string, Set<string>>();
  const key = (entry: ReadingImportEntry) => JSON.stringify([entry.sourceBook, entry.locator]);
  for (const entry of entries) {
    if (entry.kind !== 'highlight' || !entry.locator || !entry.quote) continue;
    const id = key(entry);
    const candidates = quotes.get(id) ?? new Set<string>();
    candidates.add(entry.quote);
    quotes.set(id, candidates);
  }
  for (const entry of entries) {
    if (entry.kind !== 'note' || !entry.locator) continue;
    const candidates = quotes.get(key(entry));
    if (candidates?.size === 1) entry.quote = candidates.values().next().value;
  }
}

export function parseKindleClippings(text: string): ParsedReadingImport {
  const entries: ReadingImportEntry[] = [];
  let skipped = 0;
  for (const block of text.replace(/^\uFEFF/, '').split(/^==========\s*$/m)) {
    if (!block.trim()) continue;
    const [name, heading = '', ...lines] = block.trim().split(/\r?\n/u);
    const titleMatch = name.trim().match(/^(.*)\s+\(([^()]*)\)$/u);
    const title = titleMatch?.[1]?.trim() || name.trim();
    const author = titleMatch?.[2]?.trim() ?? '';
    const entry = heading.startsWith('- ') && kindleEntry(title, author, heading.split('|')[0] + ' ' + (heading.split('|')[1] ?? ''), lines.join('\n').trim());
    if (!entry) {
      skipped++;
      continue;
    }
    const dateLabel = heading.split('|').at(-1)?.match(/(?:Added on|Añadido el|Hinzugefügt am|Ajouté le|تمت الإضافة في)\s+(.+)/i)?.[1]?.trim();
    entries.push({ ...entry, sourceDateLabel: dateLabel, sourceDate: dateLabel ? sourceTimestamp(dateLabel) : undefined });
  }
  fillKindleNoteQuotes(entries);
  return { entries, skipped };
}

export function parseKindleNotebook(html: string): ParsedReadingImport {
  const root = htmlRoot(html);
  const title = textOf(root, '.bookTitle');
  if (!title) return { entries: [], skipped: 0 };
  const author = textOf(root, '.authors').replace(/^By\s*:\s*/i, '');
  const entries: ReadingImportEntry[] = [];
  let skipped = 0;
  for (const heading of root.querySelectorAll('.noteHeading')) {
    const sibling = heading.nextElementSibling;
    const content = sibling?.matches('.noteText') ? sibling.textContent?.trim() ?? '' : '';
    const label = heading.textContent?.trim() ?? '';
    // Keep a publisher's placeholder out of the user's collection.
    const quote = /^(?:tap to view highlight|highlight unavailable)$/i.test(content) ? '' : content;
    const entry = kindleEntry(title, author, label, quote);
    if (entry) entries.push(entry);
    else skipped++;
  }
  fillKindleNoteQuotes(entries);
  return { entries, skipped };
}

function playBooksId(root: DocumentFragment): string | undefined {
  for (const link of root.querySelectorAll('.book-meta-information a[href]')) {
    try {
      const url = new URL(link.getAttribute('href') ?? '');
      if (url.hostname === 'play.google.com' && url.pathname === '/store/books/details') return url.searchParams.get('id') ?? undefined;
      if (url.hostname === 'books.google.com' && url.pathname === '/books') return url.searchParams.get('id') ?? undefined;
    } catch { /* an invalid link supplies no edition identifier */ }
  }
  return undefined;
}

export function parsePlayBooksHtml(html: string): ParsedReadingImport {
  const root = htmlRoot(html);
  const title = textOf(root, '.header h1');
  if (!title || !root.querySelector('.annotations, .document-positions')) return { entries: [], skipped: 0 };
  const author = textOf(root, '.header .author');
  const sourceBook = playBooksId(root) ?? sourceBookKey(title, author);
  const entries: ReadingImportEntry[] = [];
  let skipped = 0;
  for (const node of root.querySelectorAll('.annotation, .document-position')) {
    const group = node.closest('.annotations, .document-positions');
    const heading = textOf(group ?? root, 'h2');
    const quote = textOf(node, '.book-text');
    const body = textOf(node, '.annotation-text');
    const locator = textOf(node, '.document-position-text, .page-number');
    const sourceDateLabel = textOf(node, '.last-modified-date') || undefined;
    const rawDate = node.querySelector('time[datetime]')?.getAttribute('datetime') ?? '';
    const base = { source: 'play-books' as const, sourceBook, title, author: author || undefined,
      sourceDate: sourceTimestamp(rawDate), sourceDateLabel };
    if (node.matches('.document-position')) {
      // Listening History is not ebook progress. Keep an explicitly labeled reading position as source history.
      if (locator && /^(?:my )?reading (?:position|history)$/i.test(heading)) entries.push({ ...base, kind: 'progress', locator });
      else skipped++;
    } else if (/\bbookmarks?\b|إشارات مرجعية|إشارة مرجعية/i.test(heading)) {
      entries.push({ ...base, kind: 'bookmark', quote: quote || undefined, locator: locator || undefined });
    } else if (body || quote) {
      entries.push({ ...base, kind: body ? 'note' : 'highlight', quote: quote || undefined, body: body || undefined, locator: locator || undefined });
    } else {
      skipped++;
    }
  }
  return { entries, skipped };
}

async function readTakeout(file: File): Promise<ParsedReadingImport> {
  const { ZipReader, BlobReader } = await import('@zip.js/zip.js');
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false, checkCrc32: true });
  const parsed: ParsedReadingImport = { entries: [], skipped: 0 };
  let files = 0;
  let expanded = 0;
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (++files > MAX_RECORDS) throw new ReadingImportError('size');
      if (entry.directory || !/(?:^|\/)Google Play Books\/[^/]+\/[^/]+\.html?$/iu.test(entry.filename)) continue;
      if (entry.encrypted) throw new ReadingImportError('format');
      expanded += entry.uncompressedSize;
      if (entry.uncompressedSize > MAX_DOCUMENT_BYTES || expanded > MAX_EXPORT_BYTES) throw new ReadingImportError('size');
      const data = new Uint8Array(entry.uncompressedSize);
      let offset = 0;
      await entry.getData(new WritableStream<Uint8Array>({
        write(chunk) {
          if (offset + chunk.length > data.length) throw new ReadingImportError('size');
          data.set(chunk, offset);
          offset += chunk.length;
        },
      }));
      if (offset !== data.length) throw new ReadingImportError('format');
      const part = parsePlayBooksHtml(new TextDecoder('utf-8', { fatal: true }).decode(data));
      if (parsed.entries.length + part.entries.length > MAX_RECORDS) throw new ReadingImportError('size');
      parsed.entries.push(...part.entries);
      parsed.skipped += part.skipped + Number(part.entries.length === 0 && part.skipped === 0);
    }
  } finally {
    await zip.close();
  }
  return parsed;
}

export async function readReaderExport(file: File, source: 'kindle' | 'play-books'): Promise<ParsedReadingImport> {
  const zip = source === 'play-books' && /\.zip$/i.test(file.name);
  const limit = zip || /\.txt$/i.test(file.name) ? MAX_EXPORT_BYTES : MAX_DOCUMENT_BYTES;
  if (file.size > limit) throw new ReadingImportError('size');
  let result: ParsedReadingImport;
  if (zip) {
    result = await readTakeout(file);
  } else {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    result = source === 'play-books' ? parsePlayBooksHtml(text)
      : /\.txt$/i.test(file.name) ? parseKindleClippings(text) : parseKindleNotebook(text);
  }
  if (result.entries.length > MAX_RECORDS) throw new ReadingImportError('size');
  if (result.entries.length === 0 && result.skipped === 0) throw new ReadingImportError('format');
  return result;
}
