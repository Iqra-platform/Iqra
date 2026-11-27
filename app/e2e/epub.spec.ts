import { expect, test, type Page } from '@playwright/test';
import { EPUB_MIME, epubFixture } from './fixtures/epub.fixture';

const readerFrame = (page: Page) => page.frameLocator('iqra-epub-reader iframe');
const tools = (page: Page) => page.getByRole('toolbar', { name: 'Reader tools' });

async function tool(page: Page, label: string): Promise<void> {
  await page.mouse.move(5, page.viewportSize()!.height - 5);
  await tools(page).getByRole('button', { name: label, exact: true }).click();
}

interface E2eDrive {
  __iqraSync: { syncNow(): Promise<void> };
  __iqraDrive: { exportState(): string; importState(state: string): void };
}

function sync(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const { __iqraSync: engine } = window as unknown as E2eDrive;
    await engine.syncNow();
    await engine.syncNow();
  });
}

async function installBook(page: Page, arabic = false): Promise<void> {
  await page.goto('/library');
  await page.locator('input[type=file]').setInputFiles({ name: 'book.epub', mimeType: EPUB_MIME, buffer: Buffer.from(epubFixture({ arabic })) });
  const title = arabic ? 'كتاب عربي' : 'An EPUB for Iqra';
  await page.locator('iqra-book-card button.book').filter({ hasText: title }).click();
  await expect(readerFrame(page).getByRole('heading', { name: title })).toBeVisible();
}

test('imports an Arabic EPUB, embeds local images, and isolates publication content', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => { if (request.url().includes('example.invalid')) requests.push(request.url()); });
  await installBook(page, true);
  const frame = readerFrame(page);
  await expect(frame.locator('main')).toHaveAttribute('dir', 'rtl');
  await expect.poll(() => frame.getByRole('img', { name: 'Embedded illustration' }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await expect(frame.locator('script, form, img[alt="Remote image"], body[data-untrusted-script]')).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Section 2 of 2')).toBeVisible();
});

test('opens links and search results, saves EPUB notes and restores the location offline', async ({ page, context }) => {
  await installBook(page);
  const frame = readerFrame(page);
  await frame.getByRole('link', { name: 'Jump to the passage' }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();

  await tool(page, 'Search');
  await page.getByRole('searchbox', { name: 'Search this book' }).fill('unique passage');
  await page.getByRole('searchbox').press('Enter');
  await page.getByRole('button', { name: /unique passage/ }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();

  await frame.locator('#passage em').evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const selection = element.ownerDocument.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('My EPUB note');
  await page.getByRole('dialog', { name: 'Note', exact: true }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog', { name: 'Note', exact: true })).toBeHidden();
  await frame.locator('#passage em').evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    element.ownerDocument.getSelection()!.addRange(range);
  });
  await page.getByRole('toolbar', { name: 'Highlight', exact: true }).getByRole('button', { name: 'Green' }).click();
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(1);
  await tool(page, 'Undo');
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(0);
  await tool(page, 'Redo');
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(1);
  await frame.getByText('unique passage').click();
  const note = page.getByRole('dialog', { name: 'Note', exact: true });
  await note.getByRole('button', { name: 'Add to Review' }).click();
  await expect(note.getByRole('button', { name: 'In Review' })).toBeDisabled();
  await note.getByRole('button', { name: 'Close' }).click();

  await frame.locator('#passage').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Write a section summary' }).click();
  const summary = page.getByRole('dialog', { name: /Summary/ });
  await summary.getByRole('textbox', { name: 'Summary' }).fill('Closing section summary');
  await summary.getByRole('button', { name: 'Close' }).click();
  await tool(page, 'Bookmark this section');

  await tool(page, 'Reading settings');
  await page.getByRole('slider', { name: 'Text size' }).press('End');
  await expect(frame.locator('main')).toHaveCSS('font-size', '34px');
  await page.getByRole('dialog', { name: 'Reading settings' }).getByRole('button', { name: 'Close' }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await page.setViewportSize({ width: 620, height: 850 });
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await page.getByRole('link', { name: 'Back to library' }).click();
  await context.setOffline(true);
  await page.locator('iqra-book-card button.book').filter({ hasText: 'An EPUB for Iqra' }).click();
  await expect(page.getByText('Section 2 of 2')).toBeVisible();
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await tool(page, 'Contents & notes');
  await page.getByRole('dialog', { name: 'Contents & notes' }).getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(page.getByText('My EPUB note')).toBeVisible();
  await expect(page.getByText('Closing section summary')).toBeVisible();
});

test('downloads an EPUB from synced Drive data and resumes on a second device', async ({ page, browser }) => {
  await installBook(page);
  await readerFrame(page).getByRole('link', { name: 'Jump to the passage' }).click();
  await expect(readerFrame(page).getByText('unique passage')).toBeInViewport();
  await tool(page, 'Bookmark this section');
  await expect(page.getByText('Bookmarked')).toBeVisible();
  await page.getByRole('link', { name: 'Back to library' }).click();
  await sync(page);
  const state = await page.evaluate(() => (window as unknown as E2eDrive).__iqraDrive.exportState());

  const second = await browser.newPage();
  try {
    await second.goto('/library');
    await expect(second.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await second.evaluate((value) => (window as unknown as E2eDrive).__iqraDrive.importState(value), state);
    await sync(second);
    await second.locator('iqra-book-card button.book').filter({ hasText: 'An EPUB for Iqra' }).click();
    await second.getByRole('button', { name: 'Download to this device' }).click();
    await expect(readerFrame(second).getByText('unique passage')).toBeInViewport();
    await tool(second, 'Contents & notes');
    await second.getByRole('dialog', { name: 'Contents & notes' }).getByRole('button', { name: 'Bookmarks', exact: true }).click();
    await expect(second.getByRole('region', { name: 'Bookmarks', exact: true }).getByRole('button', { name: 'Section 2', exact: true })).toBeVisible();
  } finally {
    await second.close();
  }
});
