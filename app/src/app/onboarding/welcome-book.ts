import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { EPUB_MIME } from '../books/book-format';
import { appLanguage } from '../core/app-language';

type WelcomeLang = 'ar' | 'en';

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

interface ChapterContent {
  file: string;
  id: string;
  title: string;
  body: string;
}

const GUIDE_CONTENT: Record<WelcomeLang, {
  fileName: string;
  uid: string;
  title: string;
  author: string;
  dir: 'rtl' | 'ltr';
  navTitle: string;
  chapters: readonly ChapterContent[];
}> = {
  ar: {
    fileName: 'iqra-welcome-guide-ar.epub',
    uid: 'urn:iqra:welcome-guide:ar:v1',
    title: 'دليل اقرأ التفاعلي',
    author: 'فريق اقرأ',
    dir: 'rtl',
    navTitle: 'المحتويات',
    chapters: [
      {
        file: 'ch1.xhtml',
        id: 'ch1',
        title: '١. أهلًا بك في قراءة هادئة',
        body: `
          <h1>١. أهلًا بك في قراءة هادئة</h1>
          <p class="lead">هذه النسخة القصيرة من 3 صفحات صُمّمت لتجرّب فيها أدوات اقرأ مباشرةً قبل إضافة كتبك الخاصة.</p>
          <blockquote>«القراءة الهادئة لا تسرق وقتك؛ بل تمنحك مساحة لتفهم ما تقرأ وتعود إليه متى احتجت.»</blockquote>
          <p>يمكنك الآن تجربة الأمور التالية:</p>
          <ul>
            <li>اضغط في وسط الصفحة لإظهار شريط القراءة أو إخفائه.</li>
            <li>افتح <strong>إعدادات القراءة</strong> لاختيار لون الورق المريح وحجم الخط وطريقة التقليب.</li>
            <li>اقلب الصفحة نحو الفصل الثاني لتجرّب التظليل وتدوين الملاحظات.</li>
          </ul>
        `,
      },
      {
        file: 'ch2.xhtml',
        id: 'ch2',
        title: '٢. التظليل والملاحظات ومشاركة الاقتباس',
        body: `
          <h1>٢. التظليل والملاحظات ومشاركة الاقتباس</h1>
          <p>جرّب الآن تحديد الجملة التالية بإصبعك أو بالماوس:</p>
          <blockquote>«المعرفة التي نُظلّلها ونُعبّر عنها بكلماتنا هي المعرفة التي تبقى معنا طويلًا.»</blockquote>
          <p>بعد التحديد ستظهر لك ألوان التظليل، مع خيار إضافة <strong>ملاحظة شخصية</strong> أو إنشاء <strong>بطاقة اقتباس</strong> أنيقة لمشاركتها أو حفظها كصورة.</p>
          <p class="tip">تلميح: ستجد كل ما ظللته أو كتبته محفوظًا ومنظمًا داخل تبويب <strong>الملاحظات</strong> للبحث والتصفية والمشاركة في أي وقت.</p>
        `,
      },
      {
        file: 'ch3.xhtml',
        id: 'ch3',
        title: '٣. تذكّر ما تقرأ والمزامنة متى أردت',
        body: `
          <h1>٣. تذكّر ما تقرأ والمزامنة متى أردت</h1>
          <p>تساعدك اقرأ على الاحتفاظ بما يهمك من كتبك دون تشتيت:</p>
          <ul>
            <li>أضف أي ملاحظة أو عبارة إلى <strong>المراجعة المتباعدة</strong> لتعود إليك في وقتها المناسب.</li>
            <li>صدّر ملاحظات أي كتاب بصيغة <strong>Markdown</strong> بضغطة واحدة من قائمة الكتاب.</li>
            <li>كل كتبك وملاحظاتك محفوظة محليًا وتعمل بدون إنترنت؛ ويمكنك ربط <strong>Google Drive</strong> لاحقًا متى رغبت في المزامنة بين أجهزتك.</li>
          </ul>
          <p class="closing">رحلة قراءة ممتعة ومُلهمة — ابدأ بإضافة أول كتاب من مكتبتك!</p>
        `,
      },
    ],
  },
  en: {
    fileName: 'iqra-welcome-guide-en.epub',
    uid: 'urn:iqra:welcome-guide:en:v1',
    title: 'Iqra Interactive Welcome Guide',
    author: 'Iqra',
    dir: 'ltr',
    navTitle: 'Contents',
    chapters: [
      {
        file: 'ch1.xhtml',
        id: 'ch1',
        title: '1. Welcome to calm reading',
        body: `
          <h1>1. Welcome to calm reading</h1>
          <p class="lead">This short 3-page sample book lets you try Iqra right away before adding your own library.</p>
          <blockquote>“Calm reading does not compete for your attention; it gives ideas room to settle so you can return to them whenever you need.”</blockquote>
          <p>Try these right here:</p>
          <ul>
            <li>Tap the center of the page to show or hide the reader toolbar.</li>
            <li>Open <strong>Reading settings</strong> to pick a comfortable paper tone, font size, and page turn style.</li>
            <li>Turn to Chapter 2 to practice highlighting and taking notes.</li>
          </ul>
        `,
      },
      {
        file: 'ch2.xhtml',
        id: 'ch2',
        title: '2. Highlight, note, and share quotes',
        body: `
          <h1>2. Highlight, note, and share quotes</h1>
          <p>Select the sentence below with your finger or mouse to test highlighting:</p>
          <blockquote>“The ideas we highlight and restate in our own words are the ones we keep long after closing the book.”</blockquote>
          <p>Pick a highlight color, attach a short <strong>personal note</strong>, or open <strong>Share</strong> to create an offline quote card image.</p>
          <p class="tip">Tip: Every highlight and note is organized inside the <strong>Notes</strong> tab, ready to search, filter, and group by book.</p>
        `,
      },
      {
        file: 'ch3.xhtml',
        id: 'ch3',
        title: '3. Remember what you read',
        body: `
          <h1>3. Remember what you read</h1>
          <p>Iqra helps you retain what matters without noise:</p>
          <ul>
            <li>Send key passages or words to <strong>Spaced Review</strong> so they resurface at the right interval.</li>
            <li>Copy or download any book’s notes as <strong>Markdown</strong> in one tap from the book menu.</li>
            <li>Everything saves locally and works offline. Connect <strong>Google Drive</strong> whenever you want sync across devices.</li>
          </ul>
          <p class="closing">Happy reading — add your first PDF or EPUB whenever you are ready.</p>
        `,
      },
    ],
  },
};

const EPUB_STYLE = `
body { font-family: Georgia, serif; line-height: 1.75; margin: 1.4em auto; max-width: 34em; padding: 0 1em; }
h1 { font-size: 1.55em; line-height: 1.3; margin: 0 0 0.7em; }
p, li { margin: 0 0 0.85em; }
.lead { font-size: 1.06em; opacity: 0.9; }
blockquote { margin: 1.1em 0; padding: 0.75em 1.1em; border-inline-start: 3px solid currentColor; opacity: 0.92; font-style: italic; }
ul { padding-inline-start: 1.3em; margin: 0 0 1em; }
.tip, .closing { margin-top: 1.1em; padding: 0.7em 0.95em; border-radius: 6px; background: rgba(127, 127, 127, 0.1); font-size: 0.95em; }
`;

function chapterXhtml(lang: WelcomeLang, dir: 'rtl' | 'ltr', title: string, body: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}" lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css" />
</head>
<body>
${body.trim()}
</body>
</html>
`;
}

/**
 * Generates an offline, standards-compliant 3-page interactive EPUB 3 welcome guide
 * in Arabic or English so new readers can test reading, highlighting, notes, and review immediately.
 */
export async function buildWelcomeBookFile(lang: WelcomeLang = appLanguage === 'ar' ? 'ar' : 'en'): Promise<File> {
  const g = GUIDE_CONTENT[lang];
  const writer = new ZipWriter(new BlobWriter(EPUB_MIME));

  await writer.add('mimetype', new TextReader(EPUB_MIME), { level: 0 });
  await writer.add(
    'META-INF/container.xml',
    new TextReader(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />
  </rootfiles>
</container>`),
  );

  const manifestItems = g.chapters
    .map((c) => `    <item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml" />`)
    .join('\n');
  const spineItems = g.chapters.map((c) => `    <itemref idref="${c.id}" />`).join('\n');

  await writer.add(
    'OEBPS/content.opf',
    new TextReader(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${lang}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${escapeXml(g.uid)}</dc:identifier>
    <dc:title>${escapeXml(g.title)}</dc:title>
    <dc:creator>${escapeXml(g.author)}</dc:creator>
    <dc:language>${lang}</dc:language>
    <meta property="dcterms:modified">2027-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    <item id="css" href="style.css" media-type="text/css" />
${manifestItems}
  </manifest>
  <spine page-progression-direction="${g.dir}">
${spineItems}
  </spine>
</package>`),
  );

  const navItems = g.chapters
    .map((c) => `      <li><a href="${c.file}">${escapeXml(c.title)}</a></li>`)
    .join('\n');

  await writer.add(
    'OEBPS/nav.xhtml',
    new TextReader(`<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}" dir="${g.dir}">
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(g.navTitle)}</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>${escapeXml(g.navTitle)}</h1>
    <ol>
${navItems}
    </ol>
  </nav>
</body>
</html>`),
  );

  await writer.add('OEBPS/style.css', new TextReader(EPUB_STYLE.trim()));

  for (const ch of g.chapters) {
    await writer.add(`OEBPS/${ch.file}`, new TextReader(chapterXhtml(lang, g.dir, ch.title, ch.body)));
  }

  const blob = await writer.close();
  return new File([blob], g.fileName, { type: EPUB_MIME });
}
