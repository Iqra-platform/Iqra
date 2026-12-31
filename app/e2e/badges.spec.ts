import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const DAY = 864e5;

/** Writes records straight into IndexedDB. Reload afterwards so live queries read them. */
async function putRaw(page: Page, store: string, records: object[]): Promise<void> {
  await page.evaluate(
    ([name, recs]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('iqra');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(name as string, 'readwrite');
          for (const rec of recs as object[]) tx.objectStore(name as string).put(rec);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [store, records] as const,
  );
}

function readSettings(page: Page): Promise<{ badgesCelebrated?: string[]; showReadingSessionSummary?: boolean } | undefined> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('iqra');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('settings').objectStore('settings').get('settings');
      read.onsuccess = () => { db.close(); resolve(read.result); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
}

const meta = (id: string, at: number) => ({ id, updatedAt: at, deviceId: 'seed' });

function book(id: string, title: string, finishedAt: number, extra: object = {}) {
  return {
    ...meta(id, finishedAt), title, author: 'Seed', driveFileId: '', fileName: `${id}.pdf`, sizeBytes: 1, sha256: id,
    pageCount: 320, outline: [], language: 'en', direction: 'ltr', addedAt: finishedAt - 30 * DAY, status: 'finished',
    finishedAt, categoryIds: [], tags: [], progressMode: 'last-page', pageMode: 'swipe', lastPageReached: 320, ...extra,
  };
}

/** Seeds a reader with some history: finished books, reading days and notes. */
async function seed(page: Page): Promise<void> {
  const now = Date.now();
  const books = [
    book('b1', 'A History', now - 90 * DAY, { subject: 'history' }),
    book('b2', 'More History', now - 60 * DAY, { subject: 'history' }),
    book('b3', 'Big Science', now - 30 * DAY, { subject: 'science', pageCount: 620 }),
    book('b4', 'No Subject Yet', now - 10 * DAY),
    book('b5', 'Fresh', now - 2 * 3_600_000, { subject: 'poetry' }),
  ];
  const sessions = Array.from({ length: 12 }, (_, i) => {
    const start = now - (i * 3 + 1) * DAY;
    return { ...meta(`s${i}`, start), bookId: 'b1', startedAt: start, endedAt: start + 20 * 60_000, activeMs: 20 * 60_000, pagesRead: [i + 1] };
  });
  const annotations = Array.from({ length: 4 }, (_, i) => ({
    ...meta(`a${i}`, now - i * DAY), bookId: 'b1', type: i ? 'note' : 'summary', tags: [], createdAt: now - i * DAY, body: 'x',
  }));
  await putRaw(page, 'books', books);
  await putRaw(page, 'sessions', sessions);
  await putRaw(page, 'annotations', annotations);
}

test('badges: tracks, the introduction, details and New markers', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await seed(page);

  // Wide web shows the earned badges as one grid of tiles, newest first and tagged Latest, with a link named All badges.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/profile');
  const wideCard = page.getByTestId('badges-card');
  await expect(wideCard.getByTestId('earned-badges').locator('li').first()).toBeVisible();
  await expect(wideCard.getByTestId('earned-badges').locator('li').first()).toHaveAttribute('data-latest', 'true');
  await expect(wideCard).toContainText('earned');
  await expect(page.getByTestId('open-badges')).toHaveText('All badges');
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/profile');
  const card = page.getByTestId('open-badges');
  await expect(card).toContainText('earned');
  await card.click();
  await expect(page).toHaveURL(/\/profile\/badges$/);

  // First visit: the introduction opens once and summarizes earlier badges.
  const intro = page.getByTestId('badges-intro');
  await expect(intro).toBeVisible();
  await expect(intro).toContainText('Your reading so far has already earned you');
  if (process.env['BADGES_SHOTS']) await page.screenshot({ path: `${process.env['BADGES_SHOTS']}/1-intro.png` });
  await page.getByTestId('badges-intro').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(intro).toBeHidden();

  await expect(page.getByTestId('track-library')).toContainText('Level 2 of 6');
  await expect(page.getByTestId('track-horizons')).toContainText('Level 2 of 6');
  await expect(page.getByTestId('track-specialist')).toContainText('1 finished book has no genre');
  await expect(page.getByTestId('track-perseverance')).toContainText('Level 1 of 6');
  await expect(page.getByTestId('badge-new').first()).toBeVisible();
  if (process.env['BADGES_SHOTS']) await page.screenshot({ path: `${process.env['BADGES_SHOTS']}/2-page.png`, fullPage: true });

  await page.getByTestId('track-library').getByRole('button', { name: /^First Shelf/ }).click();
  const detail = page.getByTestId('badge-detail');
  await expect(detail).toContainText('Finish 5 books.');
  await expect(detail).toContainText('Earned');
  if (process.env['BADGES_SHOTS']) await page.screenshot({ path: `${process.env['BADGES_SHOTS']}/3-detail.png` });
  await detail.getByRole('button', { name: 'Done' }).click();

  const firstBadge = page.getByTestId('track-library').getByRole('button', { name: /^First Shelf/ });
  await firstBadge.click();
  const body = page.locator('f-sheet .body').filter({ has: detail });
  await body.evaluate(async (el) => {
    await Promise.all(el.parentElement!.getAnimations().map((animation) => animation.finished));
  });
  const bounds = (await body.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const point = { x: bounds.x + 6, y: bounds.y + 24 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  for (const dy of [12, 36, 80, 110]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y + dy }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(detail).toBeHidden();
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.detach();

  await firstBadge.click();
  await expect(detail).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
  await expect(detail).toBeHidden();
  await expect(page).toHaveURL(/\/profile\/badges$/);

  // The info button reopens the message; New markers clear on the next visit.
  await page.getByTestId('badges-about').click();
  await expect(intro).toContainText('Knowledge is the goal');
  await intro.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('track-library')).toBeVisible();
  await expect(intro).toBeHidden();
  await expect(page.getByTestId('badge-new')).toHaveCount(0);
});

test('badges: Add subjects asks about finished books without one', async ({ page }) => {
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await seed(page);
  await page.goto('/profile/badges');
  await page.getByTestId('badges-intro').getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByTestId('track-horizons').getByTestId('add-subjects').click();
  await expect(page.getByRole('dialog', { name: 'What genre is this book?' })).toContainText('No Subject Yet');
  await page.getByRole('dialog', { name: 'What genre is this book?' }).getByRole('button', { name: 'Arts', exact: true }).click();
  await expect(page.getByTestId('track-horizons')).toContainText('4 of 5 genres');
  await expect(page.getByTestId('add-subjects')).toHaveCount(0);
});

/** Navigates inside the app, as the router does for Back, so the reader opens and closes without a reload. */
const navigate = (page: Page, url: string) =>
  page.evaluate((u) => {
    history.pushState({}, '', u);
    dispatchEvent(new PopStateEvent('popstate'));
  }, url);

test('badges: a new badge is celebrated once when a reading session ends', async ({ page }) => {
  const now = Date.now();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await putRaw(page, 'books', [book('old', 'Old Tome', now - 40 * DAY, { pageCount: 1200 })]);
  const celebration = page.getByTestId('badge-celebration');

  // The first session end sets a baseline: badges from earlier reading go to the introduction instead.
  await navigate(page, '/read/old');
  await expect(page.locator('iqra-reader-page')).toBeVisible();
  await navigate(page, '/library');
  await page.waitForTimeout(1500);
  await expect(celebration).toHaveCount(0);

  await putRaw(page, 'books', [book('new1', 'New Tome', now - 1000, { pageCount: 600 }), book('new2', 'Newer Tome', now - 500, { pageCount: 700 })]);
  await navigate(page, '/read/new1');
  await expect(page.locator('iqra-reader-page')).toBeVisible();
  await navigate(page, '/library');
  await expect(celebration).toContainText('Long-Haul Reader');
  await page.getByRole('dialog').filter({ has: celebration }).getByRole('button', { name: 'Done', exact: true }).click();

  await navigate(page, '/read/new1');
  await expect(page.locator('iqra-reader-page')).toBeVisible();
  await navigate(page, '/library');
  await page.waitForTimeout(1500);
  await expect(celebration).toHaveCount(0);
});


test('reading session statistics and an earned badge share one sheet and opt-out keeps the badge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const now = Date.now();
  await page.goto('/settings?section=reading');
  const toggle = page.getByRole('switch', { name: 'Reading session summary' });
  await toggle.check();
  await expect.poll(async () => (await readSettings(page))?.showReadingSessionSummary).toBe(true);
  await putRaw(page, 'books', [book('old', 'Old Tome', now - 40 * DAY, { pageCount: 1200 })]);
  await navigate(page, '/read/old');
  await expect(page.locator('iqra-reader-page')).toBeVisible();
  await navigate(page, '/library');
  await expect.poll(async () => Array.isArray((await readSettings(page))?.badgesCelebrated)).toBe(true);

  await page.locator('input[type=file]').setInputFiles(join(__dirname, 'fixtures', 'sample.pdf'));
  await page.locator('iqra-book-card button.book').filter({ hasNotText: 'Old Tome' }).click();
  await expect(page.locator('iqra-pager canvas').first()).toBeVisible();
  await putRaw(page, 'books', [book('fresh1', 'New Tome', now - 1000, { pageCount: 600 }),
    book('fresh2', 'Newer Tome', now - 500, { pageCount: 700 })]);
  await page.waitForTimeout(5_200);
  await page.getByRole('link', { name: 'Back to library' }).click();

  const sheet = page.getByRole('dialog', { name: 'Reading session summary' });
  await expect(sheet.getByTestId('reading-session-summary')).toContainText('Pages read');
  await expect(sheet.getByTestId('reading-session-summary').locator('dd').last()).toHaveText('1');
  await expect(sheet.getByTestId('badge-celebration')).toContainText('Long-Haul Reader');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const done = await sheet.getByRole('button', { name: 'Done' }).boundingBox();
  const viewBadges = await sheet.getByRole('button', { name: 'View badges' }).boundingBox();
  const optOut = await sheet.getByRole('button', { name: 'Don’t show again' }).boundingBox();
  expect(done?.y).toBe(viewBadges?.y);
  expect(done!.y).toBeLessThan(optOut!.y);
  await sheet.getByRole('button', { name: 'Don’t show again' }).click();
  await expect(page.getByTestId('reading-session-summary')).toHaveCount(0);
  await expect(page.getByTestId('badge-celebration')).toContainText('Long-Haul Reader');
  await page.getByRole('dialog').filter({ has: page.getByTestId('badge-celebration') }).getByRole('button', { name: 'Done' }).click();

  await page.goto('/settings?section=reading');
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect.poll(async () => (await readSettings(page))?.showReadingSessionSummary).toBe(true);
  await page.reload();
  await expect(toggle).toBeChecked();
});
