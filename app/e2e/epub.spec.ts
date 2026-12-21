import { expect, test, type Page } from '@playwright/test';
import { EPUB_MIME, epubFixture } from './fixtures/epub.fixture';

const readerFrame = (page: Page) => page.frameLocator('iqra-epub-reader iframe[data-reader-frame]');
const tools = (page: Page) => page.getByRole('toolbar', { name: 'Reader tools' });

async function tool(page: Page, label: string): Promise<void> {
  await page.mouse.move(5, page.viewportSize()!.height - 5);
  await tools(page).getByRole('button', { name: label, exact: true }).click();
}

interface E2eDrive {
  __iqraSync: { syncNow(): Promise<void> };
  __iqraDrive: { exportState(): string; importState(state: string): void };
  __iqraLiveSync: { mode: { set(mode: 'live'): void } };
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

async function selectPassage(page: Page): Promise<void> {
  await readerFrame(page).locator('#passage em').evaluate((element) => {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    const selection = element.ownerDocument.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

test('imports an Arabic EPUB, embeds local images, and isolates publication content', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => { if (request.url().includes('example.invalid')) requests.push(request.url()); });
  await installBook(page, true);
  const frame = readerFrame(page);
  await expect(frame.locator('main')).toHaveAttribute('dir', 'rtl');
  await expect.poll(() => frame.getByRole('img', { name: 'Embedded illustration' }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
  await expect(frame.locator('main').locator('script, form, img[alt="Remote image"]')).toHaveCount(0);
  await expect(frame.locator('body[data-untrusted-script]')).toHaveCount(0);
  expect(requests).toEqual([]);
  const verse = frame.locator('span.quran');
  await expect(verse).toHaveText('﴿إِنَّ مَعَ ٱلۡعُسۡرِ يُسۡرٗا﴾');
  expect(await verse.evaluate(async (element) => (await element.ownerDocument.fonts.load("20px 'Iqra Quran'", element.textContent ?? '')).length)).toBe(1);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Section 2 of 2')).toBeVisible();
});

for (const arabic of [false, true]) {
  test('paginates and restores a ' + (arabic ? 'right-to-left' : 'left-to-right') + ' EPUB', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await page.emulateMedia({ reducedMotion: arabic ? 'reduce' : 'no-preference' });
    await installBook(page, arabic);
    await tool(page, 'Reading settings');
    const sheet = page.getByRole('dialog', { name: 'Reading settings' });
    const curl = sheet.getByRole('radio', { name: 'Realistic turn' });
    await curl.click();
    await expect(curl).toHaveAttribute('aria-checked', 'true');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();

    const frame = readerFrame(page);
    const chapter = frame.locator('main');
    const scrollX = () => chapter.evaluate((element) => element.ownerDocument.defaultView!.scrollX);
    const forward = arabic ? 'ArrowLeft' : 'ArrowRight';
    const back = arabic ? 'ArrowRight' : 'ArrowLeft';
    await expect(frame.locator('html')).toHaveClass('epub-paged');
    const secondSection = page.getByText('Section 2 of 2');
    for (let turn = 0; turn < 5 && !(await secondSection.isVisible()); turn++) {
      const before = await scrollX();
      await page.keyboard.press(forward);
      await expect.poll(async () => (await secondSection.isVisible()) || (await scrollX()) !== before).toBe(true);
    }
    await expect(secondSection).toBeVisible();
    await expect(frame.getByRole('heading', { name: 'Second chapter' })).toBeInViewport();

    if (arabic) {
      await page.keyboard.press(forward);
    } else {
      const viewport = (await page.locator('iqra-epub-reader iframe[data-reader-frame]').boundingBox())!;
      const x = viewport.x + viewport.width - 12;
      const y = viewport.y + 110;
      const touch = await page.context().newCDPSession(page);
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      const drag = async (distances: number[], inspect = false) => {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const distance of distances) {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - distance, y }] });
        }
        if (inspect) {
          const reader = page.locator('iqra-epub-reader main');
          await expect(reader.locator('.fold-back')).toBeVisible();
          await expect(reader.locator('.under-page')).toHaveClass(/revealed/);
          await expect(reader.locator('iframe[data-reader-frame]')).toHaveCSS('transform', 'none');
          expect(await scrollX()).toBe(0);
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await drag([12, 22]);
      expect(await scrollX()).toBe(0);
      await drag([12, 42, 120, 165], true);
      await expect.poll(scrollX).toBe(390);
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await touch.detach();
    }
    const nextX = arabic ? -390 : 390;
    await expect.poll(scrollX).toBe(nextX);
    await expect(page.getByText('Section 2 of 2')).toBeVisible();

    // The position is saved 800 ms after the last turn; reload only once it is stored.
    await page.waitForTimeout(1200);
    await page.reload();
    await expect.poll(scrollX).toBe(nextX);
    await page.setViewportSize({ width: 380, height: 760 });
    await expect.poll(scrollX).toBe(arabic ? -380 : 380);
    await page.keyboard.press(back);
    await expect.poll(scrollX).toBe(0);
    await expect(page.getByText('Section 2 of 2')).toBeVisible();
  });
}

test('uses the PDF reading-mode page controls and contents drawer', async ({ page }) => {
  await installBook(page);
  const frame = readerFrame(page);
  await expect(tools(page).getByRole('button', { name: /Previous|Next/ })).toHaveCount(0);
  await frame.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Section 2 of 2')).toBeVisible();
  await frame.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByText('Section 1 of 2')).toBeVisible();
  await tool(page, 'Contents & notes');
  const contents = page.getByRole('dialog', { name: 'Contents', exact: true });
  await contents.getByRole('tab', { name: 'Contents', exact: true }).click();
  await contents.getByRole('button', { name: /Second chapter/ }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();
});

test('opens links and search results, saves EPUB notes and restores the location offline', async ({ page, context }) => {
  await installBook(page);
  const frame = readerFrame(page);
  await frame.getByRole('link', { name: 'Jump to the passage' }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();

  await tool(page, 'Search');
  await page.getByRole('searchbox', { name: 'Search this book' }).fill('unique passage');
  await page.getByRole('dialog', { name: 'Search', exact: true }).getByRole('button', { name: /unique passage/ }).click();
  await expect(frame.getByText('unique passage')).toBeInViewport();

  await frame.locator('#passage em').scrollIntoViewIfNeeded();
  await selectPassage(page);
  const selection = page.getByRole('toolbar', { name: 'Highlight', exact: true });
  await expect(selection).toBeVisible();
  // The selection toolbar is black in every theme (Calm here, the default for a new reader).
  await expect(selection).toHaveCSS('background-color', 'rgb(27, 29, 24)');
  const passageBox = (await frame.locator('#passage em').boundingBox())!;
  const selectionBox = (await selection.boundingBox())!;
  const gap = selectionBox.y > passageBox.y
    ? selectionBox.y - (passageBox.y + passageBox.height)
    : passageBox.y - (selectionBox.y + selectionBox.height);
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(gap).toBeLessThan(16);
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('My EPUB note');
  await page.getByRole('dialog', { name: 'Note', exact: true }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog', { name: 'Note', exact: true })).toBeHidden();
  const marker = frame.getByRole('button', { name: 'Open note' });
  await expect(marker).toHaveAttribute('data-note-preview', 'My EPUB note');
  expect((await marker.locator('svg').boundingBox())!.y).toBeLessThan((await frame.locator('#passage em').boundingBox())!.y);
  await selectPassage(page);
  await page.getByRole('toolbar', { name: 'Highlight', exact: true }).getByRole('button', { name: 'Green' }).click();
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(1);
  await tool(page, 'Undo');
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(0);
  await tool(page, 'Redo');
  await expect.poll(() => frame.locator('main').evaluate(() => CSS.highlights.get('epub-green')?.size)).toBe(1);
  await marker.click();
  const note = page.getByRole('dialog', { name: 'Note', exact: true });
  await note.getByRole('button', { name: 'Add to Review' }).click();
  await expect(note.getByRole('button', { name: 'In Review' })).toBeDisabled();
  await note.getByRole('button', { name: 'Close' }).click();

  await frame.locator('#passage').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Write a section summary' }).click();
  const summary = page.getByRole('dialog', { name: /Summary/ });
  await summary.getByRole('textbox', { name: 'Summary' }).fill('Closing section summary');
  await summary.getByRole('button', { name: 'Close' }).click();
  await tool(page, 'Bookmark this page');

  await tool(page, 'Reading settings');
  const settings = page.getByRole('dialog', { name: 'Reading settings' });
  await expect(settings.getByRole('radio', { name: 'Paper' })).toBeChecked();
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  for (let i = 0; i < 8; i++) await tool(page, 'Zoom in');
  await expect(tools(page).getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  await expect(frame.locator('main')).toHaveCSS('font-size', '34px');
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await page.setViewportSize({ width: 620, height: 850 });
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await expect.poll(async () => (await marker.locator('svg').boundingBox())!.y < (await frame.locator('#passage em').boundingBox())!.y).toBe(true);
  await page.getByRole('link', { name: 'Back to library' }).click();
  const celebration = page.getByRole('dialog').filter({ has: page.getByTestId('badge-celebration') });
  await expect(celebration).toContainText('Note Taker');
  await celebration.getByRole('button', { name: 'Done', exact: true }).click();
  await context.setOffline(true);
  await page.locator('iqra-book-card button.book').filter({ hasText: 'An EPUB for Iqra' }).click();
  await expect(page.getByText('Section 2 of 2')).toBeVisible();
  await expect(frame.getByText('unique passage')).toBeInViewport();
  await tool(page, 'Contents & notes');
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  const notes = page.getByRole('dialog', { name: 'Notes', exact: true });
  await expect(notes.getByText('My EPUB note')).toBeVisible();
  await expect(notes.getByText('Closing section summary')).toBeVisible();
  await notes.getByRole('listitem').filter({ hasText: 'My EPUB note' }).getByRole('button', { name: 'Edit' }).click();
  await expect(note.getByRole('textbox', { name: 'Note', exact: true })).toHaveValue('My EPUB note');
  await note.getByRole('button', { name: 'Close' }).click();
  await tool(page, 'Contents & notes');
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await notes.getByRole('button', { name: 'Side note on section 2' }).click();
  const sideNote = page.getByRole('dialog', { name: /Side note/i });
  await expect(sideNote.getByRole('textbox', { name: 'Side note' })).toBeVisible();
  await sideNote.getByRole('button', { name: 'Close' }).click();
  await tool(page, 'Contents & notes');
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await expect(notes.locator('.nrow')).toHaveCount(3);
});

test.describe('touch EPUB selection', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('keeps the selection toolbar and leaves touch context events to the system', async ({ page }) => {
    await installBook(page);
    const frame = readerFrame(page);
    await frame.getByRole('link', { name: 'Jump to the passage' }).tap();
    await expect(frame.locator('#passage em')).toBeInViewport();
    await frame.locator('#passage em').dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
    await selectPassage(page);
    await expect(page.getByRole('toolbar', { name: 'Highlight', exact: true })).toBeVisible();
    const unhandled = await frame.locator('#passage em').evaluate((element) =>
      element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    );
    expect(unhandled).toBe(true);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.getByRole('toolbar', { name: 'Highlight', exact: true }).getByRole('button', { name: 'Note', exact: true }).tap();
    await expect(page.getByRole('dialog', { name: 'Note', exact: true })).toBeVisible();
  });
});

test('downloads an EPUB from synced Drive data and resumes on a second device', async ({ page, browser }) => {
  await installBook(page);
  await readerFrame(page).getByRole('link', { name: 'Jump to the passage' }).click();
  await expect(readerFrame(page).getByText('unique passage')).toBeInViewport();
  await tool(page, 'Bookmark this page');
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
    await second.getByRole('tab', { name: 'Bookmarks', exact: true }).click();
    await expect(second.getByRole('dialog', { name: 'Bookmarks', exact: true }).getByRole('button', { name: /Section 2/ })).toBeVisible();
  } finally {
    await second.close();
  }
});

for (const language of ['en', 'ar'] as const) test(`a live remote EPUB location offers Jump and Back without moving the open reader automatically (${language})`, async ({ page, browser }) => {
  await installBook(page);
  await page.getByRole('link', { name: 'Back to library' }).click();
  await sync(page);
  const state = await page.evaluate(() => (window as unknown as E2eDrive).__iqraDrive.exportState());
  const arabic = language === 'ar';
  const second = await browser.newPage({ locale: arabic ? 'ar-EG' : 'en-US' });
  try {
    await second.goto('/library');
    await expect(second.getByRole('heading', { name: arabic ? 'المكتبة' : 'Library', exact: true })).toBeVisible();
    await expect(second.locator('html')).toHaveAttribute('dir', arabic ? 'rtl' : 'ltr');
    await second.evaluate(value => (window as unknown as E2eDrive).__iqraDrive.importState(value), state);
    await sync(second);
    await second.locator('iqra-book-card button.book').filter({ hasText: 'An EPUB for Iqra' }).click();
    await second.getByRole('button', { name: arabic ? 'التنزيل على هذا الجهاز' : 'Download to this device' }).click();
    await expect(readerFrame(second).getByRole('heading', { name: 'An EPUB for Iqra' })).toBeVisible();
    await second.evaluate(() => (window as unknown as E2eDrive).__iqraLiveSync.mode.set('live'));

    await page.locator('iqra-book-card button.book').filter({ hasText: 'An EPUB for Iqra' }).click();
    await readerFrame(page).getByRole('link', { name: 'Jump to the passage' }).click();
    await expect(readerFrame(page).getByText('unique passage')).toBeInViewport();
    await page.getByRole('link', { name: 'Back to library' }).click();
    await sync(page);
    const remote = await page.evaluate(() => (window as unknown as E2eDrive).__iqraDrive.exportState());
    await second.evaluate(value => (window as unknown as E2eDrive).__iqraDrive.importState(value), remote);
    await sync(second);

    const hint = second.locator('iqra-remote-position-hint');
    await expect(hint.getByRole('status')).toContainText(arabic ? 'وصلت إلى القسم 2 على جهاز آخر' : 'Reached section 2 on another device');
    await expect(readerFrame(second).getByRole('heading', { name: 'An EPUB for Iqra' })).toBeVisible();
    const jump = hint.getByRole('button', { name: arabic ? 'انتقال' : 'Jump', exact: true });
    await jump.focus();
    await expect(jump).toBeFocused();
    await jump.press('Enter');
    await expect(readerFrame(second).getByText('unique passage')).toBeInViewport();
    await second.keyboard.press('Alt+ArrowLeft');
    await expect(readerFrame(second).getByRole('heading', { name: 'An EPUB for Iqra' })).toBeVisible();
  } finally {
    await second.close();
  }
});
