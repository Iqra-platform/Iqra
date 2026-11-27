import { cleanTitle, loadPdfjs, pdfjsAssetOptions } from '../../books/import/pdf-meta';
import { sha256Hex } from '../../books/import/hash';
import type { ReadingImportEntry, Rect } from '../../core/models';
import { MAX_EXPORT_BYTES, ReadingImportError, type ParsedReadingImport } from './formats';

type PdfPage = Awaited<ReturnType<import('pdfjs-dist').PDFDocumentProxy['getPage']>>;
type PdfText = Awaited<ReturnType<PdfPage['getTextContent']>>;

type PdfRect = [number, number, number, number];

function highlightBounds(quads: ArrayLike<number> | null | undefined, rect: number[] | undefined): PdfRect[] {
  const bounds: PdfRect[] = [];
  if (quads && quads.length % 8 === 0) {
    for (let i = 0; i < quads.length; i += 8) {
      const xs = [quads[i], quads[i + 2], quads[i + 4], quads[i + 6]];
      const ys = [quads[i + 1], quads[i + 3], quads[i + 5], quads[i + 7]];
      if ([...xs, ...ys].every(Number.isFinite)) bounds.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    }
  }
  if (bounds.length || rect?.length !== 4 || !rect.every(Number.isFinite)) return bounds;
  const [x1, y1, x2, y2] = rect;
  return [[Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]];
}

function viewportRects(bounds: PdfRect[], viewport: ReturnType<PdfPage['getViewport']>): Rect[] {
  const clip = (n: number) => Math.min(1, Math.max(0, n));
  return bounds.map(([left, bottom, right, top]) => {
    const [x1, y1] = viewport.convertToViewportPoint(left, bottom);
    const [x2, y2] = viewport.convertToViewportPoint(right, top);
    const x = clip(Math.min(x1, x2) / viewport.width);
    const y = clip(Math.min(y1, y2) / viewport.height);
    return { x, y, w: clip(Math.max(x1, x2) / viewport.width) - x, h: clip(Math.max(y1, y2) / viewport.height) - y };
  }).filter(({ w, h }) => w > 0 && h > 0);
}

function coveredText(bounds: PdfRect[], text: PdfText, measure: CanvasRenderingContext2D | null): string | undefined {
  const spans: string[] = [];
  for (const item of text.items) {
    if (!('str' in item) || !item.str.trim() || item.width <= 0 || item.height <= 0) continue;
    const [xx, xy, yx, yy, x, y] = item.transform;
    const scale = Math.hypot(xx, xy);
    if (!scale || item.dir === 'ttb') continue;
    const startX = x + yx / 3;
    const startY = y + yy / 3;
    const endX = startX + xx / scale * item.width;
    const endY = startY + xy / scale * item.width;
    const candidates = bounds.filter(([left, bottom, right, top]) =>
      Math.max(startX, endX) >= left && Math.min(startX, endX) <= right &&
      Math.max(startY, endY) >= bottom && Math.min(startY, endY) <= top);
    if (!candidates.length) continue;
    const glyphs = Array.from(item.str);
    if (measure) measure.font = '16px ' + (text.styles[item.fontName]?.fontFamily || 'sans-serif');
    const widths = glyphs.map((glyph) => measure?.measureText(glyph).width ?? 1);
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (!total) continue;
    let offset = 0;
    let hit = '';
    for (const [i, glyph] of glyphs.entries()) {
      const middle = (offset + widths[i] / 2) / total;
      offset += widths[i];
      const fraction = item.dir === 'rtl' ? 1 - middle : middle;
      const cx = startX + (endX - startX) * fraction;
      const cy = startY + (endY - startY) * fraction;
      if (candidates.some(([left, bottom, right, top]) => cx >= left && cx <= right && cy >= bottom && cy <= top)) {
        hit += glyph;
      } else if (hit && !hit.endsWith(' ')) {
        hit += ' ';
      }
    }
    if (hit.trim()) spans.push(hit.trim());
  }
  return spans.join(' ').trim() || undefined;
}

interface PdfMarkup {
  id?: string;
  subtype?: string;
  inReplyTo?: string;
  contentsObj?: { str?: string };
  quadPoints?: ArrayLike<number>;
  rect?: number[];
  creationDate?: string;
  modificationDate?: string;
}

const comment = (annotation: PdfMarkup) => annotation.contentsObj?.str?.trim();
const isNote = (annotation: PdfMarkup) => annotation.subtype === 'Text' || annotation.subtype === 'FreeText';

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
    const measure = document.createElement('canvas').getContext('2d');
    let skipped = 0;
    for (let page = 1; page <= doc.numPages; page++) {
      const proxy = await doc.getPage(page);
      try {
        const annotations: PdfMarkup[] = await proxy.getAnnotations({ intent: 'display' });
        const text = annotations.some((annotation) => annotation.subtype === 'Highlight') ? await proxy.getTextContent() : undefined;
        const viewport = proxy.getViewport({ scale: 1 });
        const highlights = new Set(annotations.filter((annotation) => annotation.subtype === 'Highlight').map(({ id }) => id));
        const attached = new Map<string, string[]>();
        for (const annotation of annotations) {
          if (!isNote(annotation) || !annotation.inReplyTo || !highlights.has(annotation.inReplyTo)) continue;
          const body = comment(annotation);
          if (body) attached.set(annotation.inReplyTo, [...(attached.get(annotation.inReplyTo) ?? []), body]);
        }
        for (const [index, annot] of annotations.entries()) {
          if (annot.subtype === 'Link' || annot.subtype === 'Widget' || annot.subtype === 'Popup') continue;
          if (isNote(annot) && annot.inReplyTo && highlights.has(annot.inReplyTo)) continue;
          const kind = annot.subtype === 'Highlight' ? 'highlight'
            : isNote(annot) ? 'note' : undefined;
          const body = [...new Set([comment(annot), ...(attached.get(annot.id ?? '') ?? [])].filter(Boolean))].join('\n\n') || undefined;
          if (!kind || (kind === 'note' && !body)) {
            skipped++;
            continue;
          }
          const bounds = kind === 'highlight' ? highlightBounds(annot.quadPoints, annot.rect) : [];
          const rects = viewportRects(bounds, viewport);
          const sourceDate = pdfjs.PDFDateString.toDateObject(annot.creationDate || annot.modificationDate || '')?.getTime();
          entries.push({ source: 'pdf', sourceBook: sha256, sha256, title, author, kind,
            sourceItem: page + ':' + (annot.id ?? index), sourcePage: page, body, sourceDate,
            quote: text && bounds.length ? coveredText(bounds, text, measure) : undefined,
            embeddedRects: rects.length ? rects : undefined });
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
