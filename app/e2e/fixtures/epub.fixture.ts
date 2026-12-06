import { zipFiles } from '../../src/app/data/zip';

export const EPUB_MIME = 'application/epub+zip';
const encoder = new TextEncoder();
const pixel = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0QkAAAAASUVORK5CYII='), (c) => c.charCodeAt(0));

export function epubFixture(options: { arabic?: boolean; fixed?: boolean; protected?: boolean; media?: boolean; ncx?: boolean } = {}): Uint8Array {
  const title = options.arabic ? 'كتاب عربي' : 'An EPUB for Iqra';
  const lang = options.arabic ? 'ar' : 'en';
  const direction = options.arabic ? 'rtl' : 'ltr';
  const encode = (name: string, text: string) => ({ name, data: encoder.encode(text) });
  return zipFiles([
    encode('mimetype', EPUB_MIME),
    encode('META-INF/container.xml', '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>'),
    ...(options.protected ? [encode('META-INF/rights.xml', '<rights/>')] : []),
    encode('OEBPS/book.opf', `<package xmlns="http://www.idpf.org/2007/opf" version="${options.ncx ? '2.0' : '3.0'}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>Iqra fixtures</dc:creator><dc:language>${lang}</dc:language>${options.fixed ? '<meta property="rendition:layout">pre-paginated</meta>' : ''}</metadata>
      <manifest>${options.ncx ? '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>' : '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'}<item id="cover" href="img.png" media-type="image/png" properties="cover-image"/>
      <item id="one" href="parts/one.xhtml" media-type="application/xhtml+xml"${options.media ? ' media-overlay="audio"' : ''}/><item id="two" href="parts/two.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine page-progression-direction="${direction}"${options.ncx ? ' toc="ncx"' : ''}><itemref idref="one"/><itemref idref="two"/></spine></package>`),
    ...(options.ncx ? [encode('OEBPS/toc.ncx', '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="first"><navLabel><text>Legacy contents</text></navLabel><content src="parts/one.xhtml"/></navPoint></navMap></ncx>')] : []),
    encode('OEBPS/nav.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="parts/one.xhtml">First chapter</a></li><li><a href="parts/two.xhtml#passage">Second chapter</a></li></ol></nav></body></html>'),
    encode('OEBPS/parts/one.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}" dir="${direction}"><head><style>body { background: url(https://example.invalid/style.png); }</style></head><body>
      <h1>${title}</h1><p dir="auto">مقطع عربي with mixed direction.</p>${options.arabic ? '<p>قال تعالى: ﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾</p>' : ''}<img src="../img.png" alt="Embedded illustration" />
      <script>document.body.dataset.untrustedScript = 'ran'</script><img src="https://example.invalid/pixel.png" alt="Remote image"/>
      <form action="https://example.invalid/form"><input name="sender"/></form><p><a href="two.xhtml#passage">Jump to the passage</a></p></body></html>`),
    encode('OEBPS/parts/two.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Second chapter</h1>
      ${Array.from({ length: 24 }, (_, i) => `<p>Paragraph ${i + 1}. This is a long chapter with enough text to test scrolling and restoring a saved EPUB position after the reader layout changes.</p>`).join('')}
      <p id="passage">A <em>unique passage</em> ends this chapter.</p><p><a href="one.xhtml">Back to the first chapter</a></p></body></html>`),
    { name: 'OEBPS/img.png', data: pixel },
  ]);
}
