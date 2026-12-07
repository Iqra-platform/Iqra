// Builds the hand-test books in this folder for the formats Iqra supports or is still missing. Every book says on its
// first page what a reader should see. The generated books are committed; rerun only to change them:
//   node e2e/fixtures/test-books/make-test-books.mjs   (from app/; set PW_CHROMIUM_PATH if Playwright's Chromium is absent)
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { createRequire } from 'node:module';

const out = fileURLToPath(new URL('.', import.meta.url));
const appDir = join(out, '..', '..', '..');
const require = createRequire(join(appDir, 'package.json'));
const { PDFDocument, PDFName, PDFString, StandardFonts, rgb } = require('pdf-lib');
mkdirSync(out, { recursive: true });

// ---------- zip (stored) ----------
function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const n = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    parts.push(local, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

// ---------- encoders ----------
function codePage(label) {
  const map = new Map();
  const dec = new TextDecoder(label);
  for (let b = 0; b < 256; b++) { const ch = dec.decode(Uint8Array.of(b)); if (ch !== '�' && !map.has(ch)) map.set(ch, b); }
  return (text) => Buffer.from([...text].map((ch) => { const b = map.get(ch); if (b === undefined) throw new Error(`${label} cannot encode ${ch}`); return b; }));
}
const utf8 = (t) => Buffer.from(t, 'utf8');
const utf16le = (t) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, 'utf16le')]);
const utf16be = (t) => { const le = Buffer.from(t, 'utf16le'); for (let i = 0; i < le.length; i += 2) [le[i], le[i + 1]] = [le[i + 1], le[i]]; return Buffer.concat([Buffer.from([0xfe, 0xff]), le]); };
const cp1256 = codePage('windows-1256');
const iso6 = codePage('iso-8859-6');
const cp1252 = codePage('windows-1252');

// ---------- EPUB ----------
const XHTML = (lang, dir, title, body, decl = '<?xml version="1.0" encoding="UTF-8"?>') =>
  `${decl}<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}" lang="${lang}" dir="${dir}"><head><title>${title}</title></head><body>${body}</body></html>`;

function epub({ title, lang, dir, chapters, fixed = false, rights = false, overlay = false }) {
  const items = chapters.map((c, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"${overlay && i === 1 ? ' media-overlay="mo1"' : ''}/>`).join('');
  const nav = XHTML(lang, dir, title, `<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><h1>${title}</h1><ol>${chapters.map((c, i) => `<li><a href="c${i}.xhtml">${c.title}</a></li>`).join('')}</ol></nav>`);
  const files = [
    { name: 'mimetype', data: utf8('application/epub+zip') },
    { name: 'META-INF/container.xml', data: utf8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>') },
    ...(rights ? [{ name: 'META-INF/rights.xml', data: utf8('<rights/>') }] : []),
    { name: 'OEBPS/book.opf', data: utf8(`<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:iqra:test:${encodeURIComponent(title)}</dc:identifier><dc:title>${title}</dc:title><dc:creator>Iqra test data</dc:creator><dc:language>${lang}</dc:language><meta property="dcterms:modified">2026-12-07T00:00:00Z</meta>${fixed ? '<meta property="rendition:layout">pre-paginated</meta>' : ''}</metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}${overlay ? '<item id="mo1" href="c1.smil" media-type="application/smil+xml"/>' : ''}</manifest>
<spine page-progression-direction="${dir}">${chapters.map((c, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`) },
    { name: 'OEBPS/nav.xhtml', data: utf8(nav) },
    ...chapters.map((c, i) => ({ name: `OEBPS/c${i}.xhtml`, data: c.data ?? utf8(XHTML(lang, dir, c.title, c.body)) })),
    ...(overlay ? [{ name: 'OEBPS/c1.smil', data: utf8('<smil xmlns="http://www.w3.org/ns/SMIL" version="3.0"><body><par><text src="c1.xhtml#p1"/><audio src="missing.mp3" clipBegin="0s" clipEnd="1s"/></par></body></smil>') }] : []),
  ];
  return zip(files);
}

const expect = (ar, en) => `<p><strong>المتوقع:</strong> ${ar}</p><p dir="ltr" lang="en"><strong>Expected:</strong> ${en}</p>`;
const arabicSample = 'اقرأ كتابك المفضّل في أي وقت، وسجّل ملاحظاتك وما تعلّمته.';

// 1. Encodings: each chapter in its own encoding.
const enc = (label, encode, body, lang = 'ar', dir = 'rtl', declared = label) => ({
  title: label,
  data: encode(XHTML(lang, dir, label, body, `<?xml version="1.0" encoding="${declared}"?>`)),
});
writeFileSync(join(out, '01-encodings-ar-en.epub'), epub({
  title: 'اختبار الترميزات', lang: 'ar', dir: 'rtl', chapters: [
    { title: 'عن هذا الكتاب', body: `<h1>اختبار الترميزات</h1>${expect('كل فصل محفوظ بترميز مختلف. لو كل الفصول ظهرت بعربي وإنجليزي سليم، فالترميزات كلها مدعومة. لو الكتاب رفض يفتح، فده خطأ.', 'Each chapter uses a different encoding. All chapters should read correctly.')}` },
    enc('UTF-8', utf8, `<h1>UTF-8</h1><p>${arabicSample}</p>`),
    enc('UTF-16LE', utf16le, `<h1>UTF-16 LE</h1><p>${arabicSample}</p>`, 'ar', 'rtl', 'UTF-16'),
    enc('UTF-16BE', utf16be, `<h1>UTF-16 BE</h1><p>${arabicSample}</p>`, 'ar', 'rtl', 'UTF-16'),
    enc('windows-1256', cp1256, `<h1>Windows-1256</h1><p>${arabicSample.replace('ّ', '').replace('ّ', '')}</p><p>ترميز عربي قديم من ويندوز.</p>`),
    enc('ISO-8859-6', iso6, `<h1>ISO-8859-6</h1><p>ترميز عربي قديم، حروفه أساسية بلا تشكيل.</p>`),
    enc('windows-1252', cp1252, `<h1>Windows-1252</h1><p>A café résumé with “smart quotes” and an em dash — all intact.</p>`, 'en', 'ltr'),
  ],
}));

// 2. Arabic script features: Quran, tashkeel, bidi, digits.
writeFileSync(join(out, '02-arabic-script-quran.epub'), epub({
  title: 'اختبار الكتابة العربية والقرآن', lang: 'ar', dir: 'rtl', chapters: [
    { title: 'آيات بين الأقواس', body: `<h1>آيات داخل النص</h1>${expect('الآيات بين ﴿ ﴾ تظهر بخط المصحف العثماني، وباقي الفقرة بالخط العادي.', 'Verses between ornate brackets use the Quran font.')}
      <p>قال الله تعالى: ﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾، وهي بشارة لكل من ضاقت به الحال.</p>
      <p>وقال سبحانه: ﴿وَقُل رَّبِّ زِدۡنِي عِلۡمٗا﴾ فالعلم لا نهاية له.</p>` },
    { title: 'نص مصحف كامل', body: `<h1>سورة الفاتحة</h1>${expect('الفقرة كلها بخط المصحف، والعلامات الصغيرة (مثل ۚ ۖ) ظاهرة فوق الحروف.', 'The whole passage uses the Quran font with pause marks visible.')}
      <p>بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ١ ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ ٢ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ ٣ مَٰلِكِ يَوۡمِ ٱلدِّينِ ٤ إِيَّاكَ نَعۡبُدُ وَإِيَّاكَ نَسۡتَعِينُ ٥ ٱهۡدِنَا ٱلصِّرَٰطَ ٱلۡمُسۡتَقِيمَ ٦ صِرَٰطَ ٱلَّذِينَ أَنۡعَمۡتَ عَلَيۡهِمۡ غَيۡرِ ٱلۡمَغۡضُوبِ عَلَيۡهِمۡ وَلَا ٱلضَّآلِّينَ ٧</p>
      <p>ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ فِيهِۛ هُدٗى لِّلۡمُتَّقِينَ ۝٢</p>` },
    { title: 'التشكيل والبحث', body: `<h1>التشكيل والبحث</h1>${expect('ابحث عن «مدرسة» أو «المدرسه» أو «اسلام»: لازم تلاقي الكلمات المشكّلة والمكتوبة بهمزات مختلفة.', 'Search ignores tashkeel and hamza/ta marbuta variants.')}
      <p>ذَهَبَ الطَّالِبُ إِلَى المَدْرَسَةِ مُبَكِّرًا.</p><p>الإسلام دينُ السلام، وأَحْمَد وإِبْرَاهِيم وآدم أسماء.</p><p>مستشفى ومستشفي، وكتابة الكلمة بالتطويل: الحـــمد.</p>` },
    { title: 'عربي وإنجليزي وأرقام', body: `<h1>اتجاهات مختلطة</h1>${expect('الكلمات الإنجليزية والأرقام تظهر في مكانها الصحيح داخل السطر العربي.', 'Mixed-direction text and digits stay in order.')}
      <p>استخدمت تطبيق Iqra لقراءة كتاب Atomic Habits في ٣ أيام فقط (3 days).</p><p>رقم الصفحة ١٢٣ يساوي 123، والنسبة ٥٠٪.</p><p>الأرقام الفارسية: ۱۲۳ — ابحث عن 123 وستجدها كلها.</p>` },
  ],
}));

// 3. MathML.
writeFileSync(join(out, '03-math-mathml.epub'), epub({
  title: 'Math in EPUB', lang: 'en', dir: 'ltr', chapters: [
    { title: 'Equations', body: `<h1>Equations</h1>${expect('المعادلات تظهر مرسومة (كسور وأُسس وجذور)، مش فاضية.', 'Formulas render as math: fractions, powers and roots.')}
      <p>The quadratic formula:</p>
      <math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><mi>x</mi><mo>=</mo><mfrac><mrow><mo>−</mo><mi>b</mi><mo>±</mo><msqrt><msup><mi>b</mi><mn>2</mn></msup><mo>−</mo><mn>4</mn><mi>a</mi><mi>c</mi></msqrt></mrow><mrow><mn>2</mn><mi>a</mi></mrow></mfrac></math>
      <p>Inline: the area of a circle is <math xmlns="http://www.w3.org/1998/Math/MathML"><mi>A</mi><mo>=</mo><mi>π</mi><msup><mi>r</mi><mn>2</mn></msup></math> and Euler wrote <math xmlns="http://www.w3.org/1998/Math/MathML"><msup><mi>e</mi><mrow><mi>i</mi><mi>π</mi></mrow></msup><mo>+</mo><mn>1</mn><mo>=</mo><mn>0</mn></math>.</p>
      <math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><munderover><mo>∑</mo><mrow><mi>k</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><mi>k</mi><mo>=</mo><mfrac><mrow><mi>n</mi><mo>(</mo><mi>n</mi><mo>+</mo><mn>1</mn><mo>)</mo></mrow><mn>2</mn></mfrac></math>` },
  ],
}));

// 4. Media overlay (audio file intentionally absent).
writeFileSync(join(out, '04-read-aloud-media-overlay.epub'), epub({
  title: 'كتاب بصوت مصاحب', lang: 'ar', dir: 'rtl', overlay: true, chapters: [
    { title: 'المقدمة', body: `<h1>كتاب بصوت مصاحب</h1>${expect('الكتاب يفتح كنص عادي. الصوت مش مدعوم وده طبيعي.', 'The book opens as text; audio is ignored.')}` },
    { title: 'الفصل الأول', body: `<h1>الفصل الأول</h1><p id="p1">هذا الفصل مرتبط بملف صوتي في الأصل.</p>` },
  ],
}));

// 5/6. Expected rejections.
writeFileSync(join(out, '05-expected-reject-fixed-layout.epub'), epub({
  title: 'تخطيط ثابت', lang: 'ar', dir: 'rtl', fixed: true, chapters: [{ title: 'صفحة', body: '<h1>تخطيط ثابت</h1><p>المتوقع: رسالة إن الكتاب بتخطيط ثابت (مؤجل لبعد الإطلاق، #81).</p>' }],
}));
writeFileSync(join(out, '06-expected-reject-drm.epub'), epub({
  title: 'كتاب محمي', lang: 'ar', dir: 'rtl', rights: true, chapters: [{ title: 'صفحة', body: '<h1>محمي</h1><p>المتوقع: رسالة إن الكتاب محمي.</p>' }],
}));

// ---------- PDFs ----------
async function save(doc, name) { writeFileSync(join(out, name), await doc.save()); }

// 7. Standard Latin font not embedded + CJK predefined CMap.
{
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const times = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
  page.drawText('Non-embedded standard fonts', { x: 50, y: 780, size: 22, font: helv });
  page.drawText('Expected: this page renders in Helvetica and Times, and you can select and search', { x: 50, y: 740, size: 11, font: helv });
  page.drawText('the word "quokka" in this sentence.', { x: 50, y: 724, size: 11, font: helv });
  page.drawText('Times Bold Italic: The quick brown fox jumps over the lazy dog.', { x: 50, y: 690, size: 14, font: times });
  // CJK: Type0 font with predefined UniGB-UCS2-H CMap, not embedded.
  const ctx = doc.context;
  const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'STSong-Light', Flags: 6, FontBBox: [-25, -254, 1000, 880], ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 880, StemV: 93 }));
  const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType0', BaseFont: 'STSong-Light', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('GB1'), Supplement: 4 }, FontDescriptor: desc, DW: 1000 }));
  const cjk = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'STSong-Light-UniGB-UCS2-H', Encoding: 'UniGB-UCS2-H', DescendantFonts: [cid] }));
  page.node.normalizedEntries().Font.set(PDFName.of('CJK'), cjk);
  const hex = [...'阅读使人充实'].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  page.drawText('Chinese quotation (predefined CMap, needs the shipped CMaps):', { x: 50, y: 640, size: 11, font: helv });
  page.pushOperators(...[]);
  const { PDFOperator, PDFHexString, PDFNumber } = require('pdf-lib');
  page.pushOperators(
    PDFOperator.of('BT'), PDFOperator.of('Tf', [PDFName.of('CJK'), PDFNumber.of(24)]),
    PDFOperator.of('Td', [PDFNumber.of(50), PDFNumber.of(600)]), PDFOperator.of('Tj', [PDFHexString.of(hex)]), PDFOperator.of('ET'),
  );
  page.drawText('Expected: the Chinese line above is visible, and selecting it copies real Chinese characters.', { x: 50, y: 570, size: 11, font: helv });
  await save(doc, '07-pdf-standard-fonts-and-cjk.pdf');
}

// 8. Arabic font not embedded (known gap #82).
{
  const doc = await PDFDocument.create();
  const ctx = doc.context;
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const lines = ['مرحبا بالعالم', 'هذا خط غير مضمن في الملف'];
  const chars = [...new Set(lines.join(''))];
  const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${chars.length} beginbfchar ${chars.map((c, i) => `<${(i + 1).toString(16).padStart(4, '0')}> <${c.charCodeAt(0).toString(16).padStart(4, '0')}>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;
  const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'TraditionalArabic', Flags: 32, FontBBox: [0, -300, 1000, 900], ItalicAngle: 0, Ascent: 900, Descent: -300, CapHeight: 700, StemV: 80 }));
  const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'TraditionalArabic', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: desc, DW: 500, CIDToGIDMap: 'Identity' }));
  const font = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'TraditionalArabic', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: ctx.register(ctx.flateStream(cmap)) }));
  page.node.normalizedEntries().Font.set(PDFName.of('AR'), font);
  const { PDFOperator, PDFHexString, PDFNumber } = require('pdf-lib');
  lines.forEach((line, n) => {
    const hex = [...line].map((c) => (chars.indexOf(c) + 1).toString(16).padStart(4, '0')).reverse().join('');
    page.pushOperators(PDFOperator.of('BT'), PDFOperator.of('Tf', [PDFName.of('AR'), PDFNumber.of(30)]), PDFOperator.of('Td', [PDFNumber.of(60), PDFNumber.of(700 - n * 60)]), PDFOperator.of('Tj', [PDFHexString.of(hex)]), PDFOperator.of('ET'));
  });
  page.drawText('Known gap (#82): letters render unjoined, but search for the Arabic words works.', { x: 50, y: 540, size: 11, font: helv });
  await save(doc, '08-pdf-arabic-font-not-embedded-known-gap.pdf');
}

// 9. Scanned Arabic and English page without a text layer (OCR test, #75).
{
  const { chromium } = require('playwright');
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const tab = await browser.newPage({ viewport: { width: 1240, height: 1754 } });
  await tab.setContent(`<html dir="rtl"><body style="margin:110px;font:34px/1.9 'Traditional Arabic','Noto Naskh Arabic',serif;background:#fffef8;color:#111">
    <h1 style="font-size:52px">صفحة ممسوحة ضوئيًا</h1>
    <p>هذه الصفحة صورة فقط، بلا طبقة نص. المتوقع اليوم: تظهر الصفحة، لكن لا يمكن البحث فيها ولا تحديد الكلام ولا ترجمته. هذا ما سيحله دعم التعرف الضوئي على الحروف.</p>
    <p>العلم في الصغر كالنقش على الحجر، ومن جدّ وجد ومن زرع حصد.</p>
    <p dir="ltr" style="font-family:Georgia,serif">This page is an image only. Search and selection do not work until OCR is added.</p></body></html>`);
  const png = await tab.screenshot({ type: 'png', fullPage: false });
  await browser.close();
  const doc = await PDFDocument.create();
  const img = await doc.embedPng(png);
  const page = doc.addPage([595, 842]);
  page.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  await save(doc, '09-pdf-scanned-no-text-layer.pdf');
}

// 10. Existing Arabic PDF fixture: presentation forms, visual order, tashkeel, Arabic-Indic digits.
copyFileSync(join(appDir, 'e2e/fixtures/arabic.pdf'), join(out, '10-pdf-arabic-presentation-forms-visual-order.pdf'));

console.log('done');
