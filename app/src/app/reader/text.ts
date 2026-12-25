import { joinsArabicWord, readRtlLine } from './arabic-text';

export { findMatches, normalizeWithMap } from './arabic-text';

/** A pdf.js text item, reduced to the fields this module reads. */
export interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

export interface Paragraph {
  text: string;
  rtl: boolean;
}

export interface ParagraphBlock extends Paragraph {
  start: { item: number; offset: number };
  end: { item: number; offset: number };
  itemIndices: number[];
}

const ARABIC = /[؀-ۿﭐ-﷿ﹰ-﻿]/;
const SENTENCE_END = /[.؟!?:]$/;
const LATIN_HYPHEN_END = /[A-Za-z]-$/;
const LATIN_LOWER_START = /^[a-z]/;
const PARAGRAPH_GAP_FACTOR = 1.6;
const SHORT_LINE_FACTOR = 0.6;
const SAME_LINE_FACTOR = 0.5;
const ARABIC_SHARE = 0.3;

/** The text around a match, trimmed, with an ellipsis on each side that was cut. */
export function snippet(
  pageText: string,
  m: { index: number; length: number },
  ctx = 40,
): { before: string; match: string; after: string } {
  const matchEnd = m.index + m.length;
  const start = Math.max(0, m.index - ctx);
  const end = Math.min(pageText.length, matchEnd + ctx);
  const before = pageText.slice(start, m.index).trim();
  const after = pageText.slice(matchEnd, end).trim();
  return {
    before: (start > 0 ? '…' : '') + before,
    match: pageText.slice(m.index, matchEnd),
    after: after + (end < pageText.length ? '…' : ''),
  };
}

/** The page's text: items joined by spaces, or by newlines after an end-of-line item. */
export function pageTextOf(items: TextItem[]): string {
  let out = '';
  let previous: TextItem | undefined;
  for (const it of items) {
    if (it.str === '') continue;
    if (previous) out += previous.hasEOL ? '\n' : joinsArabicWord(previous, it) ? '' : ' ';
    out += it.str;
    previous = it;
  }
  return out
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** True when the page has at least 10 non-whitespace characters. */
export function hasSelectableText(items: TextItem[]): boolean {
  let count = 0;
  for (const it of items) {
    count += it.str.replace(/\s/g, '').length;
    if (count >= 10) return true;
  }
  return false;
}

interface IndexedItem {
  item: TextItem;
  index: number;
}

interface Line {
  y: number;
  text: string;
  itemIndices: number[];
}

function groupLines(items: IndexedItem[], rtl: boolean, forced: boolean): Line[] {
  const sorted = [...items].sort((a, b) => b.item.transform[5] - a.item.transform[5]);
  const groups: { y: number; entries: IndexedItem[] }[] = [];
  for (const entry of sorted) {
    const it = entry.item;
    const y = it.transform[5];
    const h = it.height || Math.abs(it.transform[3]);
    const current = groups[groups.length - 1];
    if (current && Math.abs(y - current.y) <= SAME_LINE_FACTOR * h) {
      current.entries.push(entry);
    } else {
      groups.push({ y, entries: [entry] });
    }
  }
  return groups.map((g) => {
    const xOf = (e: IndexedItem) => e.item.transform[4];
    // An Arabic line reads right to left whatever the book's direction says, keeping Latin phrases in their own order.
    // A line with no Arabic in a book marked rtl keeps the plain right-to-left order.
    // When the reader chose a direction for the book, that choice decides every line.
    const arabic = forced ? rtl : isArabicParagraph(g.entries.map((e) => e.item.str).join(' '));
    const ordered = arabic
      ? readRtlLine(g.entries, (e) => e.item.str, xOf)
      : [...g.entries].sort((a, b) => (rtl ? xOf(b) - xOf(a) : xOf(a) - xOf(b)));
    const text = ordered
      .map((e, i) => (i > 0 && !joinsArabicWord(ordered[i - 1].item, e.item) ? ' ' : '') + e.item.str)
      .join('')
      .replace(/ {2,}/g, ' ')
      .trim();
    return { y: g.y, text, itemIndices: ordered.map((e) => e.index) };
  });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function joinLines(acc: string, next: string): string {
  if (LATIN_HYPHEN_END.test(acc) && LATIN_LOWER_START.test(next)) {
    return acc.slice(0, -1) + next;
  }
  return acc + ' ' + next;
}

export function isArabicParagraph(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const arabic = letters.filter((ch) => ARABIC.test(ch)).length;
  return arabic / letters.length >= ARABIC_SHARE;
}

/** Groups a page's text items into paragraph blocks with source item indices, in reading order. */
export function groupParagraphs(items: TextItem[], opts: { rtl: boolean; forced?: boolean }): ParagraphBlock[] {
  const indexed: IndexedItem[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.str.trim() !== '') indexed.push({ item, index });
  }
  const lines = groupLines(indexed, opts.rtl, opts.forced ?? false);
  if (lines.length === 0) return [];

  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) gaps.push(lines[i - 1].y - lines[i].y);
  const lineSpacing = gaps.length > 0 ? median(gaps) : 0;
  const longest = Math.max(...lines.map((l) => l.text.length));

  const blocks: { text: string; itemIndices: number[] }[] = [];
  let currentText = lines[0].text;
  let currentIndices = [...lines[0].itemIndices];
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const line = lines[i];
    const bigGap = prev.y - line.y > PARAGRAPH_GAP_FACTOR * lineSpacing;
    const shortEnd =
      prev.text.length < SHORT_LINE_FACTOR * longest && SENTENCE_END.test(prev.text);
    if (bigGap || shortEnd) {
      blocks.push({ text: currentText, itemIndices: currentIndices });
      currentText = line.text;
      currentIndices = [...line.itemIndices];
    } else {
      currentText = joinLines(currentText, line.text);
      currentIndices.push(...line.itemIndices);
    }
  }
  blocks.push({ text: currentText, itemIndices: currentIndices });

  return blocks.map(({ text, itemIndices }) => {
    const firstItem = Math.min(...itemIndices);
    const lastItem = Math.max(...itemIndices);
    return {
      text,
      rtl: isArabicParagraph(text),
      start: { item: firstItem, offset: 0 },
      end: { item: lastItem, offset: items[lastItem].str.length },
      itemIndices,
    };
  });
}

/** Groups a page's text items into lines, then lines into paragraphs, in reading order. */
export function buildReflow(items: TextItem[], opts: { rtl: boolean; forced?: boolean }): Paragraph[] {
  return groupParagraphs(items, opts).map(({ text, rtl }) => ({ text, rtl }));
}
