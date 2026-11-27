import { EPUB_MIME, epubFixture } from '../../../e2e/fixtures/epub.fixture';
import { EpubPublication, epubTarget } from './publication';

describe('EPUB publication', () => {
  it('recognizes protected, fixed-layout, and media-overlay publications', async () => {
    for (const [options, reason] of [[{ protected: true }, 'protected'], [{ fixed: true }, 'layout'], [{ media: true }, 'media']] as const) {
      await expect(EpubPublication.open(new Blob([Uint8Array.from(epubFixture(options))], { type: EPUB_MIME }))).rejects.toMatchObject({ reason });
    }
    await expect(EpubPublication.open(new Blob(['Invalid EPUB']))).rejects.toMatchObject({ reason: 'unreadable' });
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
