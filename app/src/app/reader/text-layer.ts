import type { TextItem } from './text';
import type { MeasureText } from '../annotations/anchor';
import type { Rect } from '../core/models';

/** Merges adjacent or overlapping rectangles on the same visual line into smooth ribbons without bridging column gutters. */
export function mergeLineRects(rects: Rect[]): Rect[] {
  if (rects.length <= 1) return rects;
  const lines: Rect[][] = [];
  const sameLine = (a: Rect, b: Rect) => {
    const overlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (overlap >= 0.5 * Math.min(a.h, b.h)) return true;
    const midA = a.y + a.h / 2;
    const midB = b.y + b.h / 2;
    return Math.abs(midA - midB) <= 0.45 * Math.max(a.h, b.h);
  };
  for (const r of rects) {
    const line = lines.find((group) => group.some((g) => sameLine(g, r)));
    if (line) line.push(r);
    else lines.push([r]);
  }
  const merged: Rect[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let cur = { ...line[0] };
    for (let i = 1; i < line.length; i++) {
      const next = line[i];
      const gap = next.x - (cur.x + cur.w);
      if (gap <= Math.max(cur.h, next.h) * 1.2) {
        const left = Math.min(cur.x, next.x);
        const top = Math.min(cur.y, next.y);
        const right = Math.max(cur.x + cur.w, next.x + next.w);
        const bottom = Math.max(cur.y + cur.h, next.y + next.h);
        cur = { x: left, y: top, w: right - left, h: bottom - top };
      } else {
        merged.push(cur);
        cur = { ...next };
      }
    }
    merged.push(cur);
  }
  merged.sort((a, b) => a.y - b.y || a.x - b.x);
  return merged;
}

/**
 * Calibrates upright text-layer spans whose rendered font metrics overshoot or undershoot the PDF item's true width
 * (common with substituted Arabic fonts), using a two-pass read-then-write loop to trigger at most one layout pass.
 */
export function calibrateTextLayerSpans(
  container: HTMLElement,
  items: readonly TextItem[],
  pageWidthPt: number,
  cssWidthPx: number,
  rotation = 0,
): void {
  if (rotation !== 0 || pageWidthPt <= 0 || cssWidthPx <= 0 || container.getBoundingClientRect().width <= 0) return;
  const writes: { span: HTMLElement; scaleX: number }[] = [];
  for (const span of container.querySelectorAll<HTMLElement>('span[data-item]')) {
    const idx = Number(span.dataset['item']);
    const item = items[idx];
    if (!item || item.width <= 0) continue;
    const t = item.transform;
    if (Math.abs(t[1]) >= 1e-3 || Math.abs(t[2]) >= 1e-3) continue;
    const actualPx = span.getBoundingClientRect().width;
    const expectedPx = (item.width / pageWidthPt) * cssWidthPx;
    if (actualPx <= 0 || expectedPx <= 0) continue;
    if (Math.abs(actualPx - expectedPx) / expectedPx <= 0.04) continue;
    const ratio = Math.min(2, Math.max(0.5, expectedPx / actualPx));
    const current = parseFloat(span.style.getPropertyValue('--scale-x')) || 1;
    writes.push({ span, scaleX: current * ratio });
  }
  for (const { span, scaleX } of writes) {
    span.style.setProperty('--scale-x', String(scaleX));
  }
}

/** Measures the active DOM selection range inside a text layer and merges adjacent/overlapping spans into smooth line ribbons. */
export function measureSelectionRange(layer: HTMLElement, range: Range): Rect[] {
  if (range.collapsed || !layer.contains(range.startContainer) || !layer.contains(range.endContainer)) return [];
  const box = layer.getBoundingClientRect();
  if (!box.width || !box.height) return [];
  const sub = document.createRange();
  if (typeof sub.getClientRects !== 'function') return [];
  const rects: Rect[] = [];
  for (const span of layer.querySelectorAll<HTMLElement>('span[data-item]')) {
    if (!range.intersectsNode(span)) continue;
    if (range.endContainer === span && range.endOffset === 0) continue;
    if (range.startContainer === span && range.startOffset >= span.childNodes.length) continue;
    const node = span.firstChild;
    if (!(node instanceof Text) || node.length === 0) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.length;
    if (to <= from) continue;
    sub.setStart(node, from);
    sub.setEnd(node, to);
    for (const rect of sub.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      rects.push({
        x: (rect.left - box.left) / box.width,
        y: (rect.top - box.top) / box.height,
        w: rect.width / box.width,
        h: rect.height / box.height,
      });
    }
  }
  return rects.length ? mergeLineRects(rects) : [];
}

/** Measures the same glyph ranges as the browser selection, in page-relative coordinates. */
export function measureTextLayer(layer: HTMLElement): MeasureText | undefined {
  const box = layer.getBoundingClientRect();
  if (!box.width || !box.height) return undefined;
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return undefined;
  const nodes = new Map<number, Text>();
  let lastItem = -1;
  for (const span of layer.querySelectorAll<HTMLElement>('span[data-item]')) {
    const node = span.firstChild;
    if (node instanceof Text) {
      const item = Number(span.dataset['item']);
      nodes.set(item, node);
      lastItem = Math.max(lastItem, item);
    }
  }
  if (!nodes.size) return undefined;
  return (start, end) => {
    const rects: Rect[] = [];
    const last = Math.min(end.item, lastItem);
    for (let item = Math.max(0, start.item); item <= last; item++) {
      const node = nodes.get(item);
      if (!node?.isConnected) continue;
      const from = item === start.item ? start.offset : 0;
      const to = item === end.item ? end.offset : node.length;
      if (from < 0 || to > node.length) return undefined;
      if (to <= from) continue;
      range.setStart(node, from);
      range.setEnd(node, to);
      for (const rect of range.getClientRects()) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        rects.push({
          x: (rect.left - box.left) / box.width,
          y: (rect.top - box.top) / box.height,
          w: rect.width / box.width,
          h: rect.height / box.height,
        });
      }
    }
    return rects.length ? mergeLineRects(rects) : undefined;
  };
}

/** The pdf.js text content of a page as the reader keeps it: text items only, plus what the text layer needs to size them. */
export interface PdfTextContent {
  items: (TextItem & { fontName?: string; dir?: string })[];
  styles: Record<string, { fontFamily: string; ascent: number; descent: number; vertical: boolean }>;
  lang: string | null | undefined;
}

/**
 * What the text layer is built from. A dense Arabic page has a text item for every word *and* one for every space between
 * words; the spaces are invisible, hold no letters and are never the target of a selection, yet each costs a styled, absolutely
 * positioned span. They are left out, except one that ends a line (it carries the line break). `kept[k]` is the index in
 * `items` of the k-th item given to the layer, so spans can be tagged with the item they show.
 */
export function textLayerSource(content: PdfTextContent): { content: PdfTextContent; kept: number[] } {
  const items: PdfTextContent['items'] = [];
  const kept: number[] = [];
  content.items.forEach((it, i) => {
    if (it.str !== '' && it.str.trim() === '' && !it.hasEOL) return;
    items.push(it);
    kept.push(i);
  });
  return { content: { items, styles: content.styles, lang: content.lang }, kept };
}

/**
 * Tags each pdf.js text-layer span with `data-item`, the index of the text item it shows.
 *
 * pdf.js's `TextLayer.textDivs` holds one element per item it was given, including the empty items it emits
 * for line ends (those are never attached to the DOM): the nth div is the nth kept item.
 * A mismatch tags what it can and never throws.
 */
export function tagSpans(spans: HTMLElement[], kept: number[]): void {
  for (let k = 0; k < spans.length && k < kept.length; k++) spans[k].dataset['item'] = String(kept[k]);
}

/**
 * Puts a text layer's spans in reading order: `order[new] = old` over the pdf.js item indexes `tagSpans` tagged.
 * Spans are renumbered to their new index and moved within the layer; each line break (`<br>`) stays after its own
 * line. When the layer is not a flat run of spans and breaks, only the renumbering is done.
 */
export function applyReadingOrder(container: HTMLElement, spans: HTMLElement[], order: number[]): void {
  if (order.every((old, i) => old === i)) return;
  const newIndex = new Map<number, number>();
  order.forEach((old, i) => newIndex.set(old, i));
  for (const span of spans) {
    const old = Number(span.dataset['item']);
    const next = newIndex.get(old);
    if (Number.isFinite(old) && next !== undefined) span.dataset['item'] = String(next);
  }
  const slots: { span: HTMLElement; br: Element | null }[] = [];
  for (let child = container.firstElementChild; child; ) {
    if (!(child instanceof HTMLElement) || child.tagName !== 'SPAN' || child.dataset['item'] === undefined) return;
    const after = child.nextElementSibling;
    const br = after?.tagName === 'BR' ? after : null;
    slots.push({ span: child, br });
    child = (br ?? child).nextElementSibling;
  }
  const sorted = slots.map((s) => s.span).sort((a, b) => Number(a.dataset['item']) - Number(b.dataset['item']));
  container.replaceChildren(...sorted.flatMap((span, k) => (slots[k].br ? [span, slots[k].br!] : [span])));
}

/**
 * The text a selection covers in a text layer, with a space between words. The layer has no span for the space between two
 * words, so the browser's own copy would run them together; this joins the selected part of each word's span with one space.
 */
export function selectedLayerText(layer: HTMLElement, range: Range): string {
  const parts: string[] = [];
  for (const span of Array.from(layer.querySelectorAll<HTMLElement>('span[data-item]'))) {
    if (!range.intersectsNode(span)) continue;
    let text = span.textContent ?? '';
    const node = span.firstChild;
    if (node && node === range.endContainer) text = text.slice(0, range.endOffset);
    if (node && node === range.startContainer) text = text.slice(range.startOffset);
    if (text !== '') parts.push(text);
  }
  return parts.join(' ');
}
