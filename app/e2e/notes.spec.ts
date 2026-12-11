import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { join } from 'node:path';

const OUTLINE = join(__dirname, 'fixtures', 'outline.pdf');

/** Imports the outline book and writes three highlights for it straight into the local database. */
async function seed(page: Page): Promise<void> {
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles([OUTLINE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  await expect(page.locator('[data-grid="main"] li').filter({ hasText: 'Outline Book' })).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('iqra');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const books = await new Promise<{ id: string }[]>((resolve) => {
      const req = db.transaction('books').objectStore('books').getAll();
      req.onsuccess = () => resolve(req.result);
    });
    const bookId = books[0].id;
    const anchor = (page: number, quote: string) => ({ page, start: { item: 0, offset: 0 }, end: { item: 0, offset: 1 }, rects: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.02 }], quote });
    const tx = db.transaction('annotations', 'readwrite');
    const store = tx.objectStore('annotations');
    [['n1', 7, 'Seventh page passage', 30], ['n2', 2, 'Second page passage', 20], ['n3', 5, 'Fifth page passage', 10]].forEach(([id, page, quote, at]) =>
      store.put({ id, bookId, type: 'highlight', color: 'yellow', page, text: anchor(page as number, quote as string), tags: [], deviceId: 'e2e', createdAt: at, updatedAt: at }));
    await new Promise((resolve) => (tx.oncomplete = resolve));
  });
}

test.describe('notes', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    page = await context.newPage();
    await seed(page);
    await page.goto('/notes');
  });
  test.afterEach(async () => {
    await context.close();
  });

  const cards = () => page.locator('iqra-notes-page .card');

  test('opens by book in page order with no view or sort button', async () => {
    const group = page.locator('iqra-notes-page .group');
    await expect(group).toHaveCount(1);
    await expect(group.locator('.card').first()).toContainText('Second page passage');
    await expect(group.locator('.card').last()).toContainText('Seventh page passage');
    await expect(page.getByTestId('notes-sort')).toHaveCount(0);
    await page.locator('iqra-notes-page .group-head').click();
    await expect(cards()).toHaveCount(0);
  });

  test('the desktop Sort control keeps native selection', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sort = page.getByRole('combobox', { name: 'Sort:' });
    await expect(sort).toBeVisible();
    await expect(sort).toHaveValue('newest');
    await sort.selectOption('oldest');
    await expect(sort).toHaveValue('oldest');
    await expect(cards().first()).toContainText('Second page passage');
  });

  test('the help button explains the gestures', async () => {
    await page.getByTestId('notes-help').click();
    const tips = page.getByTestId('notes-help-sheet');
    await expect(tips).toContainText('Swipe right: Add to Review');
    await expect(tips).toContainText('Swipe left: Delete');
  });

  test('swiping right adds to Review and swiping left deletes with Undo, in Notes and in Review', async () => {
    const swipe = async (text: string, dx: number, list = cards()) => {
      const box = (await list.filter({ hasText: text }).boundingBox())!;
      const y = box.y + box.height / 2;
      const x = box.x + box.width / 2;
      const touch = await context.newCDPSession(page);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 6, y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    };
    await expect(cards()).toHaveCount(3);
    await swipe('Fifth page passage', 160);
    await expect(cards().filter({ hasText: 'Fifth page passage' }).getByTestId('in-review')).toBeVisible();
    await swipe('Second page passage', -160);
    await expect(cards()).toHaveCount(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(cards()).toHaveCount(3);
    await page.goto('/review');
    const reviewCards = page.getByTestId('review-item');
    await expect(reviewCards.filter({ hasText: 'Fifth page passage' })).toBeVisible();
    await swipe('Fifth page passage', -160, reviewCards);
    await expect(reviewCards).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(reviewCards).toHaveCount(1);
  });
});
