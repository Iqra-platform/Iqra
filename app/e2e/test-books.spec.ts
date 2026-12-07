import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The hand-test books in fixtures/test-books, imported the way a reader would. Each book states its expected result
// on its first page; these checks keep that result from regressing.
const dir = join(__dirname, 'fixtures', 'test-books') + '/';
const readerFrame = (page: Page) => page.frameLocator('iqra-epub-reader iframe[data-reader-frame]');
const pdfText = (page: Page) => page.locator('[data-slot="cur"] .text-layer');

async function importBook(page: Page, name: string): Promise<void> {
  await page.goto('/library');
  await page.locator('input[type=file]').setInputFiles({
    name,
    mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'application/epub+zip',
    buffer: readFileSync(dir + name),
  });
}

async function openBook(page: Page, name: string): Promise<void> {
  await importBook(page, name);
  await page.locator('iqra-book-card button.book').first().click();
}

test('decodes every chapter of the encodings book', async ({ page }) => {
  await openBook(page, '01-encodings-ar-en.epub');
  const expected = [
    ['اختبار الترميزات', 'كل فصل محفوظ بترميز مختلف'],
    ['UTF-8', 'اقرأ كتابك المفضّل في أي وقت'],
    ['UTF-16 LE', 'اقرأ كتابك المفضّل في أي وقت'],
    ['UTF-16 BE', 'اقرأ كتابك المفضّل في أي وقت'],
    ['Windows-1256', 'ترميز عربي قديم من ويندوز'],
    ['ISO-8859-6', 'ترميز عربي قديم، حروفه أساسية بلا تشكيل'],
    ['Windows-1252', 'A café résumé with “smart quotes” and an em dash — all intact.'],
  ];
  for (const [i, [heading, text]] of expected.entries()) {
    await expect(readerFrame(page).getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(readerFrame(page).locator('main')).toContainText(text);
    if (i < expected.length - 1) await page.keyboard.press('ArrowLeft');
  }
});

test('sets Quran verses in the Quran font', async ({ page }) => {
  await openBook(page, '02-arabic-script-quran.epub');
  await expect(readerFrame(page).locator('.quran')).toHaveCount(2);
  await expect(readerFrame(page).locator('.quran').first()).toHaveText('﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾');
});

test('renders MathML formulas', async ({ page }) => {
  await openBook(page, '03-math-mathml.epub');
  await expect(readerFrame(page).locator('math')).toHaveCount(4);
  await expect(readerFrame(page).locator('math[display=block] mfrac').first()).toBeVisible();
});

test('opens a read-aloud book as text', async ({ page }) => {
  await openBook(page, '04-read-aloud-media-overlay.epub');
  await expect(readerFrame(page).getByRole('heading', { name: 'كتاب بصوت مصاحب' })).toBeVisible();
});

for (const [name, message] of [
  ['05-expected-reject-fixed-layout.epub', 'It’s a fixed-layout EPUB, like a picture book or magazine'],
  ['06-expected-reject-drm.epub', 'locked it with DRM'],
] as const) {
  test(`explains why ${name} can't open`, async ({ page }) => {
    await importBook(page, name);
    // The whole message wraps into view instead of being cut off, and stays until closed.
    const alert = page.getByRole('alert').filter({ hasText: message });
    await expect(alert).toContainText('Couldn’t add');
    await expect(alert).toContainText(name);
    const text = alert.locator('span');
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(page.locator('iqra-book-card')).toHaveCount(0);
    await alert.getByRole('button', { name: 'Close' }).click();
    await expect(alert).toHaveCount(0);
  });
}

test('reads text from standard fonts and a predefined CJK CMap', async ({ page }) => {
  await openBook(page, '07-pdf-standard-fonts-and-cjk.pdf');
  await expect(pdfText(page)).toContainText('quokka');
  await expect(pdfText(page)).toContainText('阅读使人充实');
});

test('keeps a correct text layer when the Arabic font is not embedded', async ({ page }) => {
  await openBook(page, '08-pdf-arabic-font-not-embedded-known-gap.pdf');
  await expect(pdfText(page)).toContainText('مرحبا بالعالم');
});

test('shows a scanned page that has no text layer', async ({ page }) => {
  await openBook(page, '09-pdf-scanned-no-text-layer.pdf');
  await expect(page.locator('[data-slot="cur"] canvas').first()).toBeVisible();
  await expect(pdfText(page)).toHaveText('');
});
