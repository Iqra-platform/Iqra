import type { EpubLocation, EpubTextAnchor } from '../core/models';
import { NOTE_MARKER_GLYPH_STYLE, NOTE_MARKER_STYLES } from '../reader/note-marker-position';
import { REFLOW_NAVIGATION_STYLES } from '../reader/reflow-navigation';
import { epubTarget, type EpubPublication } from './publication';

const ALLOWED = new Set('a abbr article aside b blockquote br caption cite code dd div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i kbd li ol p pre q rp rt ruby s samp section small span strong sub sup table tbody td th thead tr u ul var'.split(' '));
const DROP = new Set('audio button canvas embed form iframe input link meta noscript object script select source style textarea video'.split(' '));
const BLOCK = new Set('article aside blockquote br dd div dl dt figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p pre section table tr ul'.split(' '));
const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
const XML = 'http://www.w3.org/XML/1998/namespace';
const MATHML = 'http://www.w3.org/1998/Math/MathML';
/** MathML presentation elements the reader renders natively. Others are unwrapped; annotations are dropped. */
const MATH_ALLOWED = new Set('math menclose merror mfenced mfrac mi mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover none semantics'.split(' '));
const MATH_DROP = new Set(['annotation', 'annotation-xml']);
/** Layout attributes only: no links, styles, colours or event handlers. */
const MATH_ATTRIBUTES = 'accent accentunder close columnalign columnspan depth dir display displaystyle fence form height largeop linethickness lspace mathsize mathvariant maxsize minsize movablelimits notation open rowalign rowspan rspace scriptlevel separator separators stretchy symmetric voffset width'.split(' ');
/** Quranic annotation signs (small high letters, pause and sajdah marks, end of ayah): their presence marks Quranic text. */
const QURANIC_MARK = /[\u06D6-\u06ED\u08F0-\u08F2]/;
/**
 * A verse quoted inside prose: ﴿ (U+FD3F) opens, ﴾ (U+FD3E) closes, with at least one Arabic letter between
 * them, so a mention of the empty brackets is left alone.
 */
const ORNATE_QUOTE = /\uFD3F[^\uFD3E\uFD3F\n]{0,2000}?[\u0621-\u064A\u0671][^\uFD3E\uFD3F\n]{0,2000}?\uFD3E/g;
/** Where the Quran font is served; absolute because the frame has no base URL. */
export function quranFontUrl(): string {
  return new URL('assets/fonts/amiri-quran-arabic-400-normal.woff2', typeof document === 'undefined' ? 'http://localhost/' : document.baseURI).href;
}

interface Chapter {
  main: HTMLElement;
  images: { image: HTMLImageElement; path: string }[];
}

/** Rebuild an EPUB section in an inert document. No publication code, URLs or CSS reach the reader. */
export function buildChapter(source: Element, path: string, language: string): Chapter {
  const doc = document.implementation.createHTMLDocument('');
  const main = doc.createElement('main');
  main.dataset['epubReady'] = '';
  const images: Chapter['images'] = [];

  function attributes(from: Element, to: Element): void {
    const id = from.getAttribute('id') ?? from.getAttributeNS(XML, 'id') ?? from.getAttribute('name');
    if (id) to.id = id;
    const dir = from.getAttribute('dir');
    if (dir === 'ltr' || dir === 'rtl' || dir === 'auto') to.setAttribute('dir', dir);
    const lang = from.getAttribute('lang') ?? from.getAttributeNS(XML, 'lang');
    if (lang) to.setAttribute('lang', lang);
  }

  function append(node: Node, to: Element): void {
    if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
      to.append(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const old = node as Element;
    const tag = old.localName;
    if (DROP.has(tag)) return;
    if (old.namespaceURI === MATHML) {
      if (MATH_DROP.has(tag)) return;
      if (MATH_ALLOWED.has(tag)) {
        const element = doc.createElementNS(MATHML, tag);
        attributes(old, element);
        for (const name of MATH_ATTRIBUTES) {
          const value = old.getAttribute(name);
          if (value !== null && name !== 'dir') element.setAttribute(name, value);
        }
        to.append(element);
        for (const child of old.childNodes) append(child, element);
        return;
      }
    }
    if ((old.namespaceURI === XHTML && tag === 'img') || (old.namespaceURI === SVG && tag === 'image')) {
      const target = epubTarget(path, old.getAttribute('src') ?? old.getAttribute('href') ?? old.getAttributeNS(XLINK, 'href') ?? '');
      if (!target) return;
      const image = doc.createElement('img');
      attributes(old, image);
      image.alt = old.getAttribute('alt') ?? '';
      images.push({ image, path: target.path });
      to.append(image);
      return;
    }
    const element = ALLOWED.has(tag) && old.namespaceURI === XHTML ? doc.createElement(tag) : to;
    if (element !== to) {
      attributes(old, element);
      if (tag === 'a' && old.hasAttribute('href') && element instanceof HTMLElement) {
        const target = epubTarget(path, old.getAttribute('href')!);
        if (target) {
          element.setAttribute('href', '#');
          element.dataset['epubPath'] = target.path;
          element.dataset['epubFragment'] = target.fragment;
        }
      }
      to.append(element);
    }
    for (const child of old.childNodes) append(child, element);
    if (element !== to && BLOCK.has(tag)) to.append('\n');
  }

  main.dir = /^ar(?:-|$)/i.test(language) ? 'rtl' : 'auto';
  main.lang = language;
  attributes(source.ownerDocument.documentElement, main);
  attributes(source, main);
  for (const child of source.childNodes) append(child, main);
  markQuranicText(main);
  return { main, images };
}

/**
 * Sets Quranic text in the Uthmani Quran font: verses quoted between ornate parentheses get their own span, and an
 * element whose text carries Quranic annotation signs is set whole. Only adds elements and classes; text is unchanged.
 */
function markQuranicText(main: HTMLElement): void {
  const doc = main.ownerDocument;
  const walker = doc.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let next = walker.nextNode(); next; next = walker.nextNode()) nodes.push(next as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest('.quran')) continue;
    const quotes = [...node.data.matchAll(ORNATE_QUOTE)];
    if (quotes.length) {
      const parts: Node[] = [];
      let at = 0;
      for (const match of quotes) {
        if (match.index > at) parts.push(doc.createTextNode(node.data.slice(at, match.index)));
        const span = doc.createElement('span');
        span.className = 'quran';
        span.textContent = match[0];
        parts.push(span);
        at = match.index + match[0].length;
      }
      if (at < node.data.length) parts.push(doc.createTextNode(node.data.slice(at)));
      node.replaceWith(...parts);
    } else if (QURANIC_MARK.test(node.data)) {
      const parent = node.parentElement;
      if (parent && parent !== main) parent.classList.add('quran');
      else {
        const span = doc.createElement('span');
        span.className = 'quran';
        node.replaceWith(span);
        span.append(node);
      }
    }
  }
}

const FRAME_STYLE = `
  @font-face { font-family: 'Iqra Quran'; src: url(QURAN_FONT_URL) format('woff2'); font-display: swap; }
  :root { color-scheme: light; --paper: #fbf7ed; --ink: #252421; --link: #245a68; --size: 18px; --leading: 1.65; }
  html { background: var(--paper); color: var(--ink); }
  body { margin: 0; padding-block: 1.25rem 4.5rem; }
  main { box-sizing: border-box; margin: auto; max-width: 45em; padding-inline: clamp(1rem, 6vw, 3rem);
    font: var(--size)/var(--leading) Georgia, 'Times New Roman', serif; overflow-wrap: anywhere; }
  html.epub-paged { overflow: hidden; touch-action: pan-y; }
  .epub-paged body { padding: 0; }
  .epub-paged main {
    --page-inset: clamp(1rem, 6vw, 3rem);
    width: 100vw; height: 100vh; max-width: none; margin: 0;
    padding: 1.25rem var(--page-inset) 4rem;
    column-width: calc(100vw - 2 * var(--page-inset)); column-gap: calc(2 * var(--page-inset));
    column-fill: auto;
  }
  .epub-paged img { max-height: calc(100vh - 5.25rem); }
  .epub-paged figure { margin-inline: 0; }
  main:lang(ar), [lang|=ar] { font-family: 'Noto Naskh Arabic', 'Traditional Arabic', Arial, serif; }
  .quran { font-family: 'Iqra Quran', 'Noto Naskh Arabic', 'Traditional Arabic', serif; line-height: max(var(--leading), 2); }
  math[display=block] { display: block math; margin-block: 0.75em; overflow-x: auto; overflow-y: hidden; }
  img { height: auto; max-width: min(100%, 45em); object-fit: contain; }
  a { color: var(--link); }
  blockquote { margin-inline: 1em; padding-inline-start: 1em; border-inline-start: 2px solid; }
  pre { white-space: pre-wrap; }
  table { max-width: 100%; }
  ${REFLOW_NAVIGATION_STYLES}
  ${NOTE_MARKER_STYLES}
  .note-marker svg { ${NOTE_MARKER_GLYPH_STYLE} }
  .para-marker {
    position: absolute; left: var(--para-x); top: var(--para-y); z-index: 2; width: 26px; height: 26px; padding: 0;
    border: 1px solid color-mix(in srgb, var(--ink) 18%, transparent); border-radius: 50%;
    display: grid; place-items: center; background: color-mix(in srgb, var(--paper) 90%, transparent);
    color: var(--accent); box-shadow: 0 1px 4px rgb(0 0 0 / .12); cursor: pointer;
    transform: translate(-50%, -50%); opacity: 0; pointer-events: none; user-select: none; -webkit-user-select: none;
    transition: opacity 150ms;
  }
  .para-marker svg { display: block; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .para-marker.active, .para-marker:focus-visible { opacity: .9; pointer-events: auto; }
  .para-marker:hover { opacity: 1; }
  .para-marker:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  ::highlight(epub-highlight) { background: var(--hl-yellow, #f6d56d); }
  ::highlight(epub-green) { background: var(--hl-green, #a7d7a2); }
  ::highlight(epub-blue) { background: var(--hl-blue, #a9c9fa); }
  ::highlight(epub-pink) { background: var(--hl-pink, #f0b4ce); }
  ::highlight(epub-note) { text-decoration: underline 1px var(--accent); text-underline-offset: 2px; }
  ::highlight(epub-target) { background: #86cfc7; color: #26211a; }
`;

/** The iframe grants DOM access to the application only. Both CSP and the frame disable active content. */
export async function chapterDocument(book: EpubPublication, path: string, renderId: number, signal: AbortSignal): Promise<{ html: string; release(): void }> {
  const chapter = buildChapter(await book.section(path, signal), path, book.language);
  chapter.main.dataset['epubReady'] = String(renderId);
  const urls = new Map<string, string | undefined>();
  const release = () => { for (const url of urls.values()) if (url) URL.revokeObjectURL(url); };
  try {
    let bytes = 0;
    for (const { image, path: src } of chapter.images) {
      signal.throwIfAborted();
      if (!urls.has(src)) {
        const blob = await book.image(src, signal).catch(() => undefined);
        signal.throwIfAborted();
        const url = blob && bytes + blob.size <= 24 * 1024 * 1024 ? URL.createObjectURL(blob) : undefined;
        if (url && blob) bytes += blob.size;
        urls.set(src, url);
      }
      const url = urls.get(src);
      if (url) image.src = url;
    }
    const fontUrl = quranFontUrl();
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob:; font-src ${fontUrl}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>${FRAME_STYLE.replace('QURAN_FONT_URL', fontUrl)}</style></head><body>${chapter.main.outerHTML}</body></html>`;
    return { html, release };
  } catch (error) {
    release();
    throw error;
  }
}

export class ChapterText {
  readonly text: string;
  private readonly nodes: { node: Text; start: number }[] = [];

  constructor(readonly root: HTMLElement) {
    const document = root.ownerDocument;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parts: string[] = [];
    let start = 0;
    for (let next = walker.nextNode(); next; next = walker.nextNode()) {
      const node = next as Text;
      if (!node.length) continue;
      this.nodes.push({ node, start });
      start += node.length;
      parts.push(node.data);
    }
    this.text = parts.join('');
  }

  range(start: number, end = start): Range {
    const result = this.root.ownerDocument.createRange();
    result.selectNodeContents(this.root);
    if (!this.nodes.length) {
      result.collapse(true);
      return result;
    }
    const a = this.point(start);
    const b = this.point(end);
    result.setStart(a.node, a.offset);
    result.setEnd(b.node, b.offset);
    return result;
  }

  /** Text fragments only, excluding the boxes of fully selected paragraphs or inline elements. */
  textRects(start: number, end: number): DOMRect[] {
    if (!this.nodes.length || end <= start) return [];
    const from = this.point(start);
    const to = this.point(end);
    const range = this.root.ownerDocument.createRange();
    const rects: DOMRect[] = [];
    for (let i = from.index; i <= to.index; i++) {
      const { node } = this.nodes[i];
      const first = i === from.index ? from.offset : 0;
      const last = i === to.index ? to.offset : node.length;
      if (last <= first) continue;
      range.setStart(node, first);
      range.setEnd(node, last);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0 && rect.height > 0) rects.push(rect);
      }
    }
    return rects;
  }

  selection(path: string, range: Range): EpubTextAnchor | undefined {
    if (!this.root.contains(range.startContainer) || !this.root.contains(range.endContainer)) return undefined;
    const offset = this.offsetOf(range.startContainer, range.startOffset);
    const quote = range.toString();
    if (!quote.trim() || quote.length > 8_000) return undefined;
    const end = offset + quote.length;
    return { version: 1, path, offset, end, quote, prefix: this.text.slice(Math.max(0, offset - 32), offset), suffix: this.text.slice(end, end + 32) };
  }

  offsetOf(node: Node, offset = 0): number {
    const head = this.root.ownerDocument.createRange();
    head.selectNodeContents(this.root);
    head.setEnd(node, offset);
    return head.toString().length;
  }

  locate(anchor: EpubLocation | EpubTextAnchor): number {
    const offset = Math.max(0, Math.min(anchor.offset, this.text.length));
    if (!('quote' in anchor) || this.text.slice(offset, anchor.end) === anchor.quote) return offset;
    let best = -1;
    let score = Number.NEGATIVE_INFINITY;
    for (let i = this.text.indexOf(anchor.quote); anchor.quote && i >= 0; i = this.text.indexOf(anchor.quote, i + anchor.quote.length)) {
      const prefix = anchor.prefix && this.text.slice(Math.max(0, i - anchor.prefix.length), i) === anchor.prefix;
      const end = i + anchor.quote.length;
      const suffix = anchor.suffix && this.text.slice(end, end + anchor.suffix.length) === anchor.suffix;
      const rank = (Number(!!prefix) + Number(!!suffix)) * (this.text.length + 1) - Math.abs(i - offset);
      if (rank > score) { score = rank; best = i; }
    }
    return best;
  }

  private point(value: number): { node: Text; offset: number; index: number } {
    const offset = Math.max(0, Math.min(this.text.length, value));
    let left = 0;
    let right = this.nodes.length - 1;
    while (left < right) {
      const middle = Math.ceil((left + right) / 2);
      if (this.nodes[middle].start <= offset) left = middle;
      else right = middle - 1;
    }
    const { node, start } = this.nodes[left];
    return { node, offset: offset - start, index: left };
  }
}
