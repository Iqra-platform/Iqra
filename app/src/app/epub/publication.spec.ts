import { EPUB_MIME, epubFixture } from '../../../e2e/fixtures/epub.fixture';
import { EpubError } from './epub-error';
import { EpubPublication, decodeMarkup, epubTarget } from './publication';

describe('EPUB publication', () => {
  it('recognizes protected and fixed-layout publications', async () => {
    for (const [options, reason] of [[{ protected: true }, 'protected'], [{ fixed: true }, 'layout']] as const) {
      await expect(EpubPublication.open(new Blob([Uint8Array.from(epubFixture(options))], { type: EPUB_MIME }))).rejects.toMatchObject({ reason });
    }
    await expect(EpubPublication.open(new Blob(['Invalid EPUB']))).rejects.toMatchObject({ reason: 'unreadable' });
  });

  it('opens a publication with media overlays as text, ignoring the audio', async () => {
    const publication = await EpubPublication.open(new Blob([Uint8Array.from(epubFixture({ media: true }))], { type: EPUB_MIME }));
    try {
      expect(publication.contents.length).toBeGreaterThan(0);
    } finally {
      await publication.close();
    }
  });

  it('decodes UTF-8, UTF-16 and declared legacy Arabic and Latin code pages', () => {
    const arabic = 'كتاب';
    const utf16le = (text: string, bom: boolean) => {
      const out = new Uint8Array((bom ? 2 : 0) + text.length * 2);
      if (bom) out.set([0xff, 0xfe]);
      for (let i = 0; i < text.length; i++) new DataView(out.buffer).setUint16((bom ? 2 : 0) + i * 2, text.charCodeAt(i), true);
      return out;
    };
    const utf16be = (text: string) => {
      const out = new Uint8Array(2 + text.length * 2);
      out.set([0xfe, 0xff]);
      for (let i = 0; i < text.length; i++) new DataView(out.buffer).setUint16(2 + i * 2, text.charCodeAt(i), false);
      return out;
    };
    const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
    expect(decodeMarkup(new TextEncoder().encode(`<p>${arabic}</p>`))).toBe(`<p>${arabic}</p>`);
    expect(decodeMarkup(Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('<p/>')]))).toBe('<p/>');
    expect(decodeMarkup(utf16le(`<p>${arabic}</p>`, true))).toBe(`<p>${arabic}</p>`);
    expect(decodeMarkup(utf16le(`<?xml version="1.0" encoding="UTF-16"?><p>${arabic}</p>`, false))).toContain(arabic);
    expect(decodeMarkup(utf16be(`<p>${arabic}</p>`))).toBe(`<p>${arabic}</p>`);
    // كتاب in Windows-1256 and ISO-8859-6.
    const cp1256 = Uint8Array.from([...ascii('<?xml version="1.0" encoding="windows-1256"?><p>'), 0xdf, 0xca, 0xc7, 0xc8, ...ascii('</p>')]);
    expect(decodeMarkup(cp1256)).toContain(`<p>${arabic}</p>`);
    const iso = Uint8Array.from([...ascii('<html><head><meta charset="ISO-8859-6"/></head><p>'), 0xe3, 0xca, 0xc7, 0xc8, ...ascii('</p>')]);
    expect(decodeMarkup(iso)).toContain(`<p>${arabic}</p>`);
    expect(decodeMarkup(Uint8Array.from([...ascii("<?xml version='1.0' encoding='iso-8859-1'?><p>caf"), 0xe9, ...ascii('</p>')]))).toContain('café');
    expect(() => decodeMarkup(Uint8Array.from([...ascii('<p>'), 0xdf, 0xca]))).toThrow(EpubError);
  });

  it('resolves links within the archive, including encoded paths and fragments', () => {
    expect(epubTarget('OEBPS/parts/chapter.xhtml', '../My%20chapter.xhtml#caf%C3%A9')).toEqual({ path: 'OEBPS/My chapter.xhtml', fragment: 'café' });
    for (const target of ['https://example.invalid', '//example.invalid', '../../secret', '%2e%2e/%2e%2e/secret', 'file%2Fescape', 'dir\\escape']) {
      expect(epubTarget('OEBPS/chapter.xhtml', target)).toBeUndefined();
    }
  });

  it('reads legacy EPUB 2 chapter navigation from NCX', async () => {
    const publication = await EpubPublication.open(new Blob([Uint8Array.from(epubFixture({ ncx: true }))], { type: EPUB_MIME }));
    try {
      expect(publication.contents).toMatchObject([{ title: 'Legacy contents', path: 'OEBPS/parts/one.xhtml' }]);
      expect(publication.outline()).toMatchObject([{ title: 'Legacy contents', page: 1 }]);
    } finally {
      await publication.close();
    }
  });
});
