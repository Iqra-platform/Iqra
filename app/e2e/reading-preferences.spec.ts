import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { EPUB_MIME, epubFixture } from './fixtures/epub.fixture';

interface BookSettings {
  id: string;
  fileName: string;
  pageMode: string;
  pageCurl?: boolean;
  progressMode: string;
}

function books(page: Page): Promise<BookSettings[]> {
  return page.evaluate(() => new Promise<BookSettings[]>((resolve, reject) => {
    const request = indexedDB.open('iqra');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('books').objectStore('books').getAll();
      read.onsuccess = () => { db.close(); resolve(read.result); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
}

test('reading preferences apply to new books and update existing books only after confirmation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pdf = (name: string) => join(__dirname, 'fixtures', name);
  const epub = (name: string, arabic = false) => ({ name, mimeType: EPUB_MIME, buffer: Buffer.from(epubFixture({ arabic })) });
  const upload = page.locator('input[type=file]');
  await page.goto('/library');
  await upload.setInputFiles([pdf('sample.pdf')]);
  await expect.poll(async () => (await books(page)).length).toBe(1);
  await upload.setInputFiles(epub('early.epub'));
  await expect.poll(async () => (await books(page)).length).toBe(2);

  await page.goto('/settings');
  await page.getByRole('searchbox', { name: 'Search settings' }).fill('realistic');
  await page.getByRole('link', { name: /Reading preferences/ }).click();
  const sepia = page.getByRole('group', { name: 'Page color' }).getByRole('button', { name: 'Sepia' });
  const pdfView = page.getByTestId('reading-view');
  const pdfTurn = page.getByTestId('reading-pdfTurn');
  const pdfProgress = page.getByTestId('reading-progress');
  const epubTurn = page.getByTestId('reading-epubTurn');
  await expect(page.getByRole('group', { name: 'PDF', exact: true }).getByRole('button')).toHaveCount(3);
  await expect(page.getByRole('group', { name: 'EPUB', exact: true }).getByRole('button')).toHaveCount(1);
  // Each row opens a sheet of described choices; choosing one saves it and closes the sheet.
  const pick = async (row: typeof pdfTurn, choice: string | RegExp) => {
    await row.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Applies to new books')).toBeVisible();
    await sheet.getByRole('radio', { name: choice }).click();
    await expect(sheet).toBeHidden();
  };
  await expect(pdfTurn).toContainText('Swipe horizontally');
  await expect(epubTurn).toContainText('Scroll vertically');
  await pick(pdfTurn, /Realistic turn/);
  await pick(pdfProgress, /Pages I mark as read/);
  await pick(epubTurn, /Realistic turn/);
  await sepia.click();
  await expect(sepia).toHaveAttribute('aria-pressed', 'true');
  await pick(pdfView, /Reading mode/);
  const apply = page.getByRole('button', { name: 'Apply to existing books' });
  await expect(apply).toBeEnabled();
  await page.reload();
  await expect(pdfTurn).toContainText('Realistic turn');
  await expect(pdfProgress).toContainText('Pages I mark as read');
  await expect(epubTurn).toContainText('Realistic turn');
  await expect(pdfView).toContainText('Reading mode');
  await expect(sepia).toHaveAttribute('aria-pressed', 'true');
  await pdfTurn.click();
  await expect(page.getByRole('dialog').getByRole('radio', { name: /Realistic turn/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  const before = await books(page);
  expect(before.every((book) => !book.pageCurl && book.progressMode === 'last-page')).toBe(true);
  await apply.click();
  const dialog = page.getByRole('dialog', { name: 'Apply reading preferences?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(await books(page)).toEqual(before);

  await page.goto('/library');
  await upload.setInputFiles(pdf('outline.pdf'));
  await expect.poll(async () => (await books(page)).length).toBe(3);
  await upload.setInputFiles(epub('late.epub', true));
  await expect.poll(async () => (await books(page)).length).toBe(4);
  const newer = await books(page);
  expect(newer.find((book) => book.fileName === 'outline.pdf')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'marked' });
  expect(newer.find((book) => book.fileName === 'late.epub')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'last-page' });

  await page.goto('/settings?section=reading');
  await apply.click();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reading preferences applied.' })).toBeVisible();
  const after = await books(page);
  expect(after.find((book) => book.fileName === 'sample.pdf')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'marked' });
  expect(after.find((book) => book.fileName === 'early.epub')).toMatchObject({ pageMode: 'swipe', pageCurl: true, progressMode: 'last-page' });

  const newPdf = after.find((book) => book.fileName === 'outline.pdf')!;
  await page.goto('/read/' + newPdf.id);
  await expect(page.locator('iqra-reflow-view')).toBeVisible();
  await expect(page.locator('[data-rt="sepia"]')).toBeVisible();

});
