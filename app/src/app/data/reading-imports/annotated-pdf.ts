import { cleanTitle, loadPdfjs, pdfjsAssetOptions } from '../../books/import/pdf-meta';
import { sha256Hex } from '../../books/import/hash';
import type { ReadingImportEntry } from '../../core/models';
import { MAX_EXPORT_BYTES, ReadingImportError, type ParsedReadingImport } from './formats';

type PdfPage = Awaited<ReturnType<import('pdfjs-dist').PDFDocumentProxy['getPage']>>;
type PdfText = Awaited<ReturnType<PdfPage['getTextContent']>>;

function coveredText(quads: ArrayLike<number> | undefined, text: PdfText): string | undefined {
  if (!quads?.length || quads.length % 8 !== 0) return undefined;
  const spans: string[] = [];
  for (const item of text.items) {
    if (!('str' in item) || !item.str.trim() || item.width <= 0 || item.height <= 0) continue;
    const [xx, xy, yx, yy, x, y] = item.transform;
    // A rotated or vertical writing run needs the original quad to interpret it correctly.
    if (Math.abs(xy) > 0.01 || Math.abs(yx) > 0.01 || xx <= 0 || yy <= 0) continue;
    let covered = false;
    for (let offset = 0; offset < quads.length; offset += 8) {
      const xs = [quads[offset], quads[offset + 2], quads[offset + 4], quads[offset + 6]];
      const ys = [quads[offset + 1], quads[offset + 3], quads[offset + 5], quads[offset + 7]];
      const center = y + item.height / 3;
      if (x >= Math.min(...xs) - 1 && x + item.width <= Math.max(...xs) + 1
        && center >= Math.min(...ys) && center <= Math.max(...ys)) {
        covered = true;
        break;
      }
    }
    if (covered) spans.push(item.str);
  }
  return spans.join(' ').trim() || undefined;
}

/** Import highlights and comments embedded in the PDF itself. Flattened markup has no records to read. */
export async function readAnnotatedPdf(file: File): Promise<ParsedReadingImport> {
  if (file.size > MAX_EXPORT_BYTES) throw new ReadingImportError('size');
  const [pdfjs, sha256, data] = await Promise.all([loadPdfjs(), sha256Hex(file), file.arrayBuffer()]);
  const task = pdfjs.getDocument({ data, ...pdfjsAssetOptions() });
  try {
    const doc = await task.promise;
    const meta = await doc.getMetadata();
    const info = meta.info as { Title?: string; Author?: string };
    const title = cleanTitle(info.Title, file.name) || file.name;
    const author = info.Author?.trim() || undefined;
    const entries: ReadingImportEntry[] = [];
    let skipped = 0;
    for (let page = 1; page <= doc.numPages; page++) {
      const proxy = await doc.getPage(page);
      try {
        const annotations = await proxy.getAnnotations({ intent: 'display' });
        const text = annotations.some((annotation) => annotation.subtype === 'Highlight') ? await proxy.getTextContent() : undefined;
        for (const [index, annot] of annotations.entries()) {
          if (annot.subtype === 'Link' || annot.subtype === 'Widget' || annot.subtype === 'Popup') continue;
          const kind = annot.subtype === 'Highlight' ? 'highlight'
            : annot.subtype === 'Text' || annot.subtype === 'FreeText' ? 'note' : undefined;
          const body = typeof annot.contentsObj?.str === 'string' ? annot.contentsObj.str.trim() || undefined : undefined;
          if (!kind || (kind === 'note' && !body)) {
            skipped++;
            continue;
          }
          const sourceDate = pdfjs.PDFDateString.toDateObject(annot.creationDate || annot.modificationDate)?.getTime();
          entries.push({ source: 'pdf', sourceBook: sha256, sha256, title, author, kind,
            sourceItem: page + ':' + (annot.id ?? index), sourcePage: page, body, sourceDate,
            quote: text && kind === 'highlight' ? coveredText(annot.quadPoints, text) : undefined });
          if (entries.length > 10_000) throw new ReadingImportError('size');
        }
      } finally {
        proxy.cleanup();
      }
    }
    return { entries, skipped };
  } finally {
    await task.destroy();
  }
}
