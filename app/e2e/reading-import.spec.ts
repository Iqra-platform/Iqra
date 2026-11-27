import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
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
  await page.getByRole('button', { name: 'Open in book' }).click();
  await expect(page.frameLocator('iqra-epub-reader iframe').getByText('unique passage')).toBeInViewport();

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
  pdfPage.drawText('Portable passage', { x: 72, y: 700, size: 12 });
  const highlight = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Highlight', Rect: [72, 698, 169, 713],
    QuadPoints: [72, 713, 169, 713, 72, 698, 169, 698], C: [1, 1, 0],
  }));
  const note = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [175, 700, 195, 720], Contents: PDFString.of('Original sticky note'),
  }));
  pdfPage.node.set(PDFName.of('Annots'), document.context.obj([highlight, note]));
  await exportPicker(page).setInputFiles({ name: 'annotated.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await document.save()) });
  await page.getByRole('button', { name: 'Add this PDF to Iqra' }).click();
  await expect(page.getByTestId('reading-import-preview')).toHaveText('2 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('button', { name: 'Save import' }).click();
  await expect(result(page)).toHaveText('2 linked · 0 kept unlinked · 0 skipped');
  await page.getByRole('link', { name: 'Open Notes' }).click();
  await expect(page.getByText('Original sticky note', { exact: true })).toBeVisible();
  await expect(page.getByText('Portable passage', { exact: true })).toBeVisible();
});

test('opens the Play Books importer from Profile and respects each book’s keep or skip choice', async ({ page }) => {
  await page.goto('/profile');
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
