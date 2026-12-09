import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { zipFiles } from '../src/app/data/zip';
import { EPUB_MIME, epubFixture } from './fixtures/epub.fixture';

const exportPicker = (page: Page) => page.getByTestId('reading-import-files');
const result = (page: Page) => page.getByTestId('reading-import-result');

test('keeps an unlinked Kindle highlight, finds it in Notes and links it to an EPUB later', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/import-reading');
  const kindleFile = { name: 'Notebook.html', mimeType: 'text/html', buffer: Buffer.from(
    '<div class="bookTitle">An EPUB for Iqra</div><div class="authors">By: Iqra fixtures</div>'
    + '<div class="noteHeading">Highlight (Blue) - Location 30</div><div class="noteText">unique passage</div>'
    + '<div class="noteHeading">Bookmark - Location 72</div>',
  ) };
  await exportPicker(page).setInputFiles(kindleFile);
  await page.getByLabel('Items Iqra could not link').selectOption('keep');
  await expect(page.getByTestId('reading-import-preview')).toHaveText('0 linked · 2 kept unlinked · 0 skipped');
  await page.getByRole('button', { name: 'Save import' }).click();
  await expect(result(page)).toHaveText('0 linked · 2 kept unlinked · 0 skipped');
  await page.getByRole('link', { name: 'Open Notes' }).click();
  await page.getByRole('searchbox').fill('unique passage');
  const imports = page.getByTestId('unlinked-imports');
  await expect(imports).toContainText('unique passage');
  await imports.getByRole('link', { name: 'Link to a book' }).click();
  await page.locator('article input[type=file]').setInputFiles({
    name: 'book.epub', mimeType: EPUB_MIME, buffer: Buffer.from(epubFixture()),
  });
  await expect(page.getByTestId('reading-import-preview')).toHaveText('1 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('button', { name: 'Save link' }).click();
  await expect(result(page)).toHaveText('1 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('link', { name: 'Open Notes' }).click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByTestId('note-menu').getByRole('button', { name: 'Open in book' }).click();
  await expect(page.frameLocator('iqra-epub-reader iframe[data-reader-frame]').getByText('unique passage')).toBeInViewport();

  await page.goto('/import-reading');
  await exportPicker(page).setInputFiles(kindleFile);
  await expect(page.getByTestId('reading-import-preview')).toHaveText('0 linked · 0 kept unlinked · 2 skipped');
  await page.getByRole('button', { name: 'Save import' }).click();
  await page.getByText('Details', { exact: true }).click();
  await expect(page.getByText('2 already imported', { exact: true })).toBeVisible();
});

test('imports saved PDF highlights and sticky notes into the original PDF', async ({ page }) => {
  await page.goto('/import-reading');
  await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('pdf');
  const document = await PDFDocument.create();
  document.setTitle('Annotated PDF fixture');
  const pdfPage = document.addPage([612, 792]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  pdfPage.drawText('Before Portable passage after', { x: 72, y: 700, size: 12, font });
  const left = 72 + font.widthOfTextAtSize('Before ', 12);
  const right = left + font.widthOfTextAtSize('Portable passage', 12);
  const highlight = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Highlight', Rect: [left, 698, right, 713],
    QuadPoints: [left, 713, right, 713, left, 698, right, 698], C: [1, 1, 0],
    Contents: PDFString.of('Comment on highlighted text'),
  }));
  const reply = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [right, 700, right + 20, 720], IRT: highlight, RT: 'R',
    Contents: PDFString.of('An attached reply'),
  }));
  const note = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [175, 700, 195, 720], Contents: PDFString.of('Original sticky note'),
  }));
  pdfPage.node.set(PDFName.of('Annots'), document.context.obj([highlight, reply, note]));
  await exportPicker(page).setInputFiles({ name: 'annotated.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) });
  await page.getByRole('button', { name: 'Add this PDF to Iqra' }).click();
  await expect(page.getByTestId('reading-import-preview')).toHaveText('2 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('button', { name: 'Save import' }).click();
  await expect(result(page)).toHaveText('2 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('link', { name: 'Open Notes' }).click();
  // Wide Notes: cards grouped by book, with hover actions in place of swipes.
  const notes = page.locator('iqra-notes-page');
  await expect(notes.getByText('Original sticky note', { exact: true })).toBeVisible();
  const card = notes.locator('article.card').filter({ hasText: 'Portable passage' });
  await card.hover();
  await expect(card.locator('.quote')).toHaveText('Portable passage');
  await expect(card).toContainText('Comment on highlighted text');
  await expect(card).toContainText('An attached reply');
  await card.getByRole('button', { name: 'Open in book' }).click();
  const mark = page.locator('iqra-highlight-layer .embedded');
  await expect(mark).toBeVisible();
  await mark.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
  await mark.scrollIntoViewIfNeeded();
  const rect = (await mark.boundingBox())!;
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const sheet = page.locator('iqra-note-sheet');
  await expect(sheet.locator('.quote')).toHaveText('Portable passage');
  await expect(sheet.getByRole('textbox', { name: 'Note', exact: true })).toHaveValue('Comment on highlighted text\n\nAn attached reply');
});

test('opens the Play Books importer from Settings and respects each book’s keep or skip choice', async ({ page }) => {
  await page.goto('/settings?section=data');
  await page.getByRole('link', { name: 'Import from another reader' }).click();
  await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('play-books');
  const takeoutBook = (title: string, quote: string) => ({
    name: 'Takeout/Google Play Books/' + title + '/' + title + '.html', data: new TextEncoder().encode(
      '<div class="header"><h1>' + title + '</h1></div><div class="annotations"><h2>My notes</h2>'
      + '<div class="annotation"><div class="book-text">' + quote + '</div></div></div>',
    ),
  });
  const archive = zipFiles([takeoutBook('كتاب نموذجي', 'عبارة عربية'), takeoutBook('Skipped book', 'Excluded phrase')]);
  await exportPicker(page).setInputFiles({ name: 'Takeout.zip', mimeType: 'application/zip', buffer: Buffer.from(archive) });
  const keptBook = page.locator('article').filter({ has: page.getByRole('heading', { name: 'كتاب نموذجي' }) });
  await keptBook.getByLabel('Items Iqra could not link').selectOption('keep');
  await page.getByRole('button', { name: 'Save import' }).click();
  await expect(result(page)).toHaveText('0 linked · 1 kept unlinked · 1 skipped');
  await page.getByRole('link', { name: 'Open Notes' }).click();
  await expect(page.getByTestId('unlinked-imports')).toContainText('عبارة عربية');
  await expect(page.getByText('Excluded phrase')).toHaveCount(0);
});
