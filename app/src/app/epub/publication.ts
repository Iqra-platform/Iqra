import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';
import { EPUB_MIME, MAX_EPUB_BYTES } from '../books/book-format';
import type { OutlineNode } from '../core/models';
import { EpubError } from './epub-error';

const MIB = 1024 * 1024;
const ENTRY_LIMIT = 24 * MIB;
const HTML_LIMIT = 2 * MIB;
const EXPANDED_LIMIT = 400 * MIB;
const OCF = 'urn:oasis:names:tc:opendocument:xmlns:container';
const OPF = 'http://www.idpf.org/2007/opf';
const EPUB = 'http://www.idpf.org/2007/ops';
const DC = 'http://purl.org/dc/elements/1.1/';
const RASTER_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);

export interface EpubTarget { path: string; fragment: string; }
export interface EpubNav extends EpubTarget { title: string; children: EpubNav[]; }
interface ManifestItem { path: string; mime: string; properties: string[]; }

/** Resolve only within the ZIP container, never against the app origin. */
export function epubTarget(base: string, href: string): EpubTarget | undefined {
  const [path, ...hash] = href.trim().split('#');
  if (/^(?:\/|[a-z][a-z0-9+.-]*:)|[?\\\u0000-\u001f]/i.test(path)) return undefined;
  try {
    const fragment = decodeURIComponent(hash.join('#'));
    if (!path) return { path: base, fragment };
    const result = base.split('/').slice(0, -1);
    for (const raw of path.split('/')) {
      const segment = decodeURIComponent(raw);
      if (/[\/\\\u0000-\u001f]/.test(segment)) return undefined;
      if (segment === '..') {
        if (!result.pop()) return undefined;
      } else if (segment && segment !== '.') result.push(segment);
    }
    return result.length ? { path: result.join('/'), fragment } : undefined;
  } catch {
    return undefined;
  }
}

function xml(text: string): Document {
  if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(text)) throw new EpubError('unreadable');
  const parsed = new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>]*>/gi, ''), 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length) throw new EpubError('unreadable');
  return parsed;
}

const elements = (root: Document | Element, name: string, ns = '*') => Array.from(root.getElementsByTagNameNS(ns, name));
const info = (root: Document, name: string) => elements(root, name, DC)[0]?.textContent?.trim() ?? '';
const split = (text: string | null) => (text ?? '').trim().split(/\s+/).filter(Boolean);

class Archive {
  readonly reader: ZipReader<Blob>;
  readonly files = new Map<string, FileEntry>();

  constructor(blob: Blob) {
    if (blob.size > MAX_EPUB_BYTES) throw new EpubError('large');
    this.reader = new ZipReader(new BlobReader(blob), { useWebWorkers: false, checkCrc32: true });
  }

  async index(): Promise<void> {
    let total = 0;
    let count = 0;
    for await (const entry of this.reader.getEntriesGenerator()) {
      if (++count > 10_000) throw new EpubError('large');
      if (entry.directory) continue;
      const path = entry.filename;
      if (path.split('/').some((part) => !part || part === '.' || part === '..') || /[:\\\u0000-\u001f]/.test(path) || this.files.has(path)) {
        throw new EpubError('unreadable');
      }
      if (entry.encrypted) throw new EpubError('protected');
      total += entry.uncompressedSize;
      if (total > EXPANDED_LIMIT || entry.uncompressedSize > ENTRY_LIMIT) throw new EpubError('large');
      this.files.set(path, entry);
    }
  }

  async bytes(path: string, limit: number, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
    const entry = this.files.get(path);
    if (!entry) throw new EpubError('unreadable');
    if (entry.uncompressedSize > limit) throw new EpubError('large');
    const result = new Uint8Array(entry.uncompressedSize);
    let offset = 0;
    await entry.getData(new WritableStream<Uint8Array>({
      write(chunk) {
        if (offset + chunk.byteLength > result.length) throw new EpubError('large');
        result.set(chunk, offset);
        offset += chunk.byteLength;
      },
    }), { signal });
    if (offset !== result.length) throw new EpubError('unreadable');
    return result;
  }

  async text(path: string, signal?: AbortSignal): Promise<string> {
    return decodeMarkup(await this.bytes(path, HTML_LIMIT, signal));
  }
}

/**
 * Decodes an XML or XHTML file of the archive. EPUB requires UTF-8 or UTF-16; older converters also wrote legacy
 * code pages (Windows-1256, ISO-8859-6, Windows-1252) and declared them. Uses the byte-order mark, then the XML
 * declaration or a meta charset, and otherwise strict UTF-8. Throws EpubError('unreadable') for text it can't decode.
 */
export function decodeMarkup(bytes: Uint8Array): string {
  let label = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) label = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) label = 'utf-16be';
  else if (bytes[0] === 0x3c && bytes[1] === 0x00) label = 'utf-16le';
  else if (bytes[0] === 0x00 && bytes[1] === 0x3c) label = 'utf-16be';
  else if (!(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)) {
    const head = String.fromCharCode(...bytes.subarray(0, 1024)).replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
    const declared = /^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1]
      ?? /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1];
    if (declared && !/^utf-?16/i.test(declared)) label = declared;
  }
  try {
    return new TextDecoder(label, { fatal: true }).decode(bytes);
  } catch {
    throw new EpubError('unreadable');
  }
}

export class EpubPublication {
  private constructor(
    private readonly archive: Archive,
    private readonly resources: Map<string, ManifestItem>,
    private readonly coverPath: string | undefined,
    readonly title: string,
    readonly author: string,
    readonly language: string,
    readonly direction: 'ltr' | 'rtl',
    readonly spine: readonly ManifestItem[],
    readonly contents: readonly EpubNav[],
  ) {}

  static async open(blob: Blob): Promise<EpubPublication> {
    let archive: Archive | undefined;
    try {
      archive = new Archive(blob);
      await archive.index();
      if (await archive.text('mimetype') !== EPUB_MIME) throw new EpubError('unreadable');
      if (archive.files.has('META-INF/rights.xml')) throw new EpubError('protected');
      if (archive.files.has('META-INF/encryption.xml')) {
        const encrypted = xml(await archive.text('META-INF/encryption.xml'));
        const algorithms = elements(encrypted, 'EncryptionMethod');
        if (!algorithms.length || algorithms.some((node) => !['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'].includes(node.getAttribute('Algorithm') ?? ''))) {
          throw new EpubError('protected');
        }
      }
      const container = xml(await archive.text('META-INF/container.xml'));
      const packagePath = elements(container, 'rootfile', OCF)[0]?.getAttribute('full-path');
      const packageFile = packagePath && epubTarget('', packagePath)?.path;
      if (!packageFile) throw new EpubError('unreadable');
      const opf = xml(await archive.text(packageFile));
      const items = new Map<string, ManifestItem>();
      const resources = new Map<string, ManifestItem>();
      const isFixed = (value: string) => value === 'pre-paginated';
      if (elements(opf, 'meta', OPF).some((meta) => (
        (meta.getAttribute('property') === 'rendition:layout' && isFixed(meta.textContent?.trim() ?? '')) ||
        (meta.getAttribute('name') === 'fixed-layout' && meta.getAttribute('content') === 'true')
      ))) throw new EpubError('layout');
      for (const item of elements(opf, 'item', OPF)) {
        const id = item.getAttribute('id');
        const target = epubTarget(packageFile, item.getAttribute('href') ?? '');
        if (!id || !target || !archive.files.has(target.path)) continue;
        const resource = { path: target.path, mime: item.getAttribute('media-type') ?? '', properties: split(item.getAttribute('properties')) };
        items.set(id, resource);
        resources.set(target.path, resource);
      }
      const spineNode = elements(opf, 'spine', OPF)[0];
      if (!spineNode) throw new EpubError('unreadable');
      const spine = elements(spineNode, 'itemref', OPF).map((ref) => {
        if (split(ref.getAttribute('properties')).includes('rendition:layout-pre-paginated')) throw new EpubError('layout');
        const item = items.get(ref.getAttribute('idref') ?? '');
        if (!item || item.mime !== 'application/xhtml+xml') throw new EpubError('unreadable');
        return item;
      });
      if (!spine.length || new Set(spine.map((item) => item.path)).size !== spine.length) throw new EpubError('unreadable');
      const nav = [...items.values()].find((item) => item.properties.includes('nav'));
      const ncx = items.get(spineNode.getAttribute('toc') ?? '');
      const contents = nav ? await readNav(archive, nav.path) : ncx ? await readNcx(archive, ncx.path) : [];
      const coverId = elements(opf, 'meta', OPF).find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
      const cover = [...items.values()].find((item) => item.properties.includes('cover-image')) ?? items.get(coverId ?? '');
      const language = info(opf, 'language');
      const progression = spineNode.getAttribute('page-progression-direction');
      const direction = progression === 'rtl' || (progression !== 'ltr' && /^ar(?:-|$)/i.test(language)) ? 'rtl' : 'ltr';
      return new EpubPublication(archive, resources, cover?.path, info(opf, 'title'), info(opf, 'creator'), language, direction, spine, contents);
    } catch (error) {
      await archive?.reader.close().catch(() => undefined);
      throw error instanceof EpubError ? error : new EpubError('unreadable');
    }
  }

  async section(path: string, signal?: AbortSignal): Promise<Element> {
    if (this.resources.get(path)?.mime !== 'application/xhtml+xml') throw new EpubError('unreadable');
    const doc = xml(await this.archive.text(path, signal));
    const body = elements(doc, 'body', 'http://www.w3.org/1999/xhtml')[0];
    if (!body) throw new EpubError('unreadable');
    return body;
  }

  async image(path: string, signal?: AbortSignal): Promise<Blob | undefined> {
    const mime = this.resources.get(path)?.mime;
    if (!mime || !RASTER_TYPES.has(mime)) return undefined;
    return new Blob([await this.archive.bytes(path, 12 * MIB, signal)], { type: mime });
  }

  cover(): Promise<Blob | undefined> {
    return this.coverPath ? this.image(this.coverPath).catch(() => undefined) : Promise.resolve(undefined);
  }

  indexOf(path: string): number { return this.spine.findIndex((item) => item.path === path); }

  outline(nodes = this.contents, prefix = ''): OutlineNode[] {
    return nodes.flatMap((node, i) => {
      const key = `${prefix}${i}`;
      const children = this.outline(node.children, `${key}.`);
      const index = this.indexOf(node.path);
      return index === -1 ? children : [{ key, title: node.title, children, page: index + 1 }];
    });
  }

  close(): Promise<void> { return this.archive.reader.close(); }
}

async function readNav(archive: Archive, path: string): Promise<EpubNav[]> {
  const doc = xml(await archive.text(path));
  const nav = elements(doc, 'nav').find((node) => split(node.getAttributeNS(EPUB, 'type')).includes('toc'));
  const build = (list: Element | undefined, depth: number): EpubNav[] => {
    if (!list || depth > 16) return [];
    return Array.from(list.children).filter((child) => child.localName === 'li').flatMap((li) => {
      const link = Array.from(li.children).find((child) => child.localName === 'a');
      const children = build(Array.from(li.children).find((child) => child.localName === 'ol'), depth + 1);
      const target = link && epubTarget(path, link.getAttribute('href') ?? '');
      const title = link?.textContent?.trim();
      return target && title ? [{ ...target, title, children }] : children;
    });
  };
  return build(nav && Array.from(nav.children).find((child) => child.localName === 'ol'), 0);
}

async function readNcx(archive: Archive, path: string): Promise<EpubNav[]> {
  const doc = xml(await archive.text(path));
  const build = (root: Element | undefined, depth: number): EpubNav[] => {
    if (!root || depth > 16) return [];
    return Array.from(root.children).filter((child) => child.localName === 'navPoint').flatMap((node) => {
      const children = build(node, depth + 1);
      const content = Array.from(node.children).find((child) => child.localName === 'content');
      const target = content && epubTarget(path, content.getAttribute('src') ?? '');
      const title = Array.from(node.children).find((child) => child.localName === 'navLabel')?.textContent?.trim();
      return target && title ? [{ ...target, title, children }] : children;
    });
  };
  return build(elements(doc, 'navMap')[0], 0);
}
