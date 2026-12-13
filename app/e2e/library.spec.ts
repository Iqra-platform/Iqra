import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { openProfile } from './shell';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const FIXTURES = join(__dirname, 'fixtures');
const SAMPLE = join(FIXTURES, 'sample.pdf');
const BROKEN = join(FIXTURES, 'broken.pdf');

/** Handles exposed by the app in the e2e build (see src/app/e2e-hooks.ts). */
interface E2eWindow {
  __iqraSync: { syncNow(): Promise<void> };
  __iqraDrive: { exportState(): string; importState(json: string): void };
}

/** Opens a fresh browser context, which is a device with its own local database and fake Drive. */
async function openDevice(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  return page;
}

/** A full pass: syncNow() shares a pass already running, which may predate the caller's latest change, so run it twice. */
async function syncTwice(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const engine = (window as unknown as E2eWindow).__iqraSync;
    await engine.syncNow();
    await engine.syncNow();
  });
}

function bookCard(page: Page, title: string): Locator {
  return page.locator('[data-grid="main"] li').filter({ hasText: title });
}

test('a desktop file launch waits for sign-in and opens the PDF without duplicating it', async ({ page }) => {
  await page.addInitScript((bytes) => {
    const file = new File([Uint8Array.from(bytes)], 'sample.pdf', { type: 'application/pdf' });
    const launch = { files: [{ getFile: async () => file }] };
    Object.defineProperty(window, 'launchQueue', {
      value: {
        setConsumer(consume: (params: typeof launch) => void) {
          consume(launch);
          window.addEventListener('open-sample-pdf', () => consume(launch));
        },
      },
    });
  }, [...readFileSync(SAMPLE)]);

  await page.goto('/welcome?signed-out');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(/\/read\//);
  await expect(page.getByText('p. 1 / 5')).toBeVisible();
  const readerUrl = page.url();
  await page.getByRole('link', { name: 'Back to library' }).click();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('open-sample-pdf')));
  await expect(page).toHaveURL(readerUrl);
});

test('library syncs between devices', async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  try {
    // Device A: add a good PDF and a broken one.
    const deviceA = await openDevice(contextA);
    await deviceA.locator('input[type="file"]').setInputFiles([SAMPLE, BROKEN]);
    // The toast is the role=status element inside the toast component (.toast); the sync status is also role=status.
    await expect(deviceA.locator('.toast')).toContainText('The file is damaged or isn’t a real PDF');
    await deviceA.getByRole('tab', { name: /To read/ }).click();
    await expect(bookCard(deviceA, 'Sample Book')).toBeVisible();

    // Push device A's library to Drive, then copy the fake Drive to device B.
    await syncTwice(deviceA);
    const driveState = await deviceA.evaluate(() => (window as unknown as E2eWindow).__iqraDrive.exportState());

    // Device B: load the app, take the Drive state, and pull the library.
    const deviceB = await openDevice(contextB);
    await deviceB.evaluate((state) => (window as unknown as E2eWindow).__iqraDrive.importState(state), driveState);
    await syncTwice(deviceB);
    await deviceB.getByRole('tab', { name: /To read/ }).click();

    const card = bookCard(deviceB, 'Sample Book');
    await expect(card.locator('[aria-label="Not downloaded"]')).toBeVisible();
    await card.click();
    await expect(deviceB.getByText('Read from Google Drive')).toBeVisible();
    await deviceB.getByRole('button', { name: 'Download to this device' }).click();

    await expect(deviceB).toHaveURL(/\/read\//);
    await expect(deviceB.getByText('p. 1 / 5')).toBeVisible();
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test('the cover menu opens organized details and Back dismisses a download without opening the book', async ({ browser }) => {
  const source = await browser.newContext();
  const target = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  try {
    const a = await openDevice(source);
    await a.locator('input[type="file"]').setInputFiles(SAMPLE);
    await a.getByRole('tab', { name: /To read/ }).click();
    const card = bookCard(a, 'Sample Book');
    const cover = (await card.locator('iqra-book-cover').boundingBox())!;
    const menu = card.getByRole('button', { name: 'Book actions: Sample Book' });
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(cover.x + cover.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(cover.y + cover.height);
    expect(cover.y + cover.height - bounds.y - bounds.height).toBeLessThan(10);
    await menu.click();
    await a.getByRole('button', { name: 'Edit book info' }).click();
    await expect(a.getByRole('heading', { name: 'Edit book info' })).toBeVisible();
    await expect(a.getByRole('heading', { name: 'Reading settings' })).toHaveCount(0);
    await expect(a.getByRole('heading', { name: 'File', exact: true })).toHaveCount(0);
    await expect(a.getByRole('textbox', { name: 'Tags' })).toHaveCount(0);
    await a.getByRole('button', { name: 'Close', exact: true }).click();
    await menu.click();
    await a.getByRole('button', { name: 'View reading stats', exact: true }).click();
    await expect(a.locator('iqra-book-stats .stat-card').first()).toBeVisible();
    await a.getByRole('button', { name: 'Close', exact: true }).click();
    await syncTwice(a);
    const state = await a.evaluate(() => (window as unknown as E2eWindow).__iqraDrive.exportState());

    const b = await openDevice(target);
    await b.evaluate((state) => {
      const testWindow = window as unknown as {
        __iqraDrive: E2eWindow['__iqraDrive'] & { downloadBlob(id: string, onProgress?: (fraction: number) => void): Promise<Blob> };
        finishDownload: () => void;
      };
      const drive = testWindow.__iqraDrive;
      drive.importState(state);
      const read = drive.downloadBlob.bind(drive);
      drive.downloadBlob = async (id, onProgress) => {
        if (onProgress) {
          onProgress(0.25);
          await new Promise<void>((resolve) => { testWindow.finishDownload = resolve; });
        }
        return read(id, onProgress);
      };
    }, state);
    await syncTwice(b);
    await b.getByRole('tab', { name: /To read/ }).tap();
    await bookCard(b, 'Sample Book').locator('.book').tap();
    await b.getByRole('button', { name: 'Download to this device' }).tap();
    await expect(b.getByRole('progressbar', { name: 'Download progress' })).toHaveAttribute('aria-valuenow', '25');
    await b.evaluate(() => window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
    await expect(b.getByRole('dialog')).toBeHidden();
    await b.evaluate(() => (window as unknown as { finishDownload(): void }).finishDownload());
    await expect(b.locator('.toast')).toContainText('Sample Book is ready to read offline.');
    await expect(b).toHaveURL(/\/library$/);
    await expect(bookCard(b, 'Sample Book').locator('[aria-label="Not downloaded"]')).toHaveCount(0);
  } finally {
    await source.close();
    await target.close();
  }
});

test('delete everywhere with undo', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await openDevice(context);
    await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
    await page.getByRole('tab', { name: /To read/ }).click();
    const card = bookCard(page, 'Sample Book');
    await expect(card).toBeVisible();

    // Long press or right-click opens the details sheet.
    await card.click({ button: 'right' });
    await page.getByRole('button', { name: 'Remove book', exact: true }).click();
    await page.getByRole('button', { name: 'Delete everywhere' }).click();
    await expect(card).toHaveCount(0);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(card).toBeVisible();
  } finally {
    await context.close();
  }
});

test('the Library home and Profile never scroll sideways, at 320, 390 and 1280 px, in dark mode', async ({ browser }) => {
  for (const width of [320, 390, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: 'dark' });
    try {
      const page = await openDevice(context);
      await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
      await expect(bookCard(page, 'Sample Book')).toBeVisible();
      const fits = () => page.evaluate(() => document.querySelector('.view')!.scrollWidth <= document.querySelector('.view')!.clientWidth);
      expect(await fits(), `library at ${width}px`).toBe(true);
      await expect(page.getByTestId('welcome-stats')).toBeVisible();
      await openProfile(page);
      await expect(page.getByTestId('profile-name')).toBeVisible();
      expect(await fits(), `profile at ${width}px`).toBe(true);
      await page.getByTestId('open-settings').click();
      await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
      expect(await fits(), `settings at ${width}px`).toBe(true);
    } finally {
      await context.close();
    }
  }
});

test('adds and assigns a category inside Book Details on a phone viewport', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true });
  try {
    const page = await openDevice(context);
    await page.locator('input[type="file"]').setInputFiles(SAMPLE);
    await page.getByRole('tab', { name: /To read/ }).tap();
    const card = bookCard(page, 'Sample Book');
    const detailsButton = card.getByRole('button', { name: 'Book actions: Sample Book' });
    await detailsButton.tap();
    await page.getByRole('button', { name: 'Edit book info' }).tap();
    const details = page.getByRole('dialog', { name: 'Edit book info' });
    await details.getByRole('button', { name: 'New category', exact: true }).tap();
    await details.getByRole('textbox', { name: 'New category' }).fill('Science');
    await details.getByRole('button', { name: 'Add category', exact: true }).tap();
    await expect(details.getByRole('group', { name: 'Categories' }).getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
    await details.getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(details).toBeHidden();
    await detailsButton.tap();
    await page.getByRole('button', { name: 'Edit book info' }).tap();
    await expect(details.getByRole('group', { name: 'Categories' }).getByRole('button', { name: 'Science' })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await context.close();
  }
});

test('first-run intro: skippable, shown once, reachable again from Profile', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  try {
    const page = await context.newPage();
    await page.goto('/library?intro=1');
    const next = page.getByTestId('onboarding-next');
    await expect(next).toBeVisible();
    const spotlight = page.locator('iqra-onboarding-sheet .spotlight');
    const add = page.locator('[data-tour-target="add-pdf"]');
    await expect(spotlight).toBeVisible();
    expect((await spotlight.boundingBox())!.y).toBeCloseTo((await add.boundingBox())!.y, 0);
    await next.click();
    await expect(page.getByTestId('onboarding-step')).toHaveAttribute('data-step', '1');
    const notes = page.getByRole('link', { name: 'Notes', exact: true });
    await expect.poll(async () => (await spotlight.boundingBox())!.x).toBeCloseTo((await notes.boundingBox())!.x, 0);
    await page.getByTestId('onboarding-back').click();
    await expect(page.getByTestId('onboarding-step')).toHaveAttribute('data-step', '0');
    await page.getByTestId('onboarding-skip').click();
    await expect(next).toHaveCount(0);

    // Seen once: a reload does not open it again.
    await page.goto('/library?intro=1');
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await expect(page.getByTestId('welcome')).toBeVisible();
    await expect(next).toHaveCount(0);

    await openProfile(page);
    await page.getByTestId('open-settings').click();
    await page.locator('[data-settings-link=about]').click();
    await page.getByTestId('show-intro').click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(next).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await next.click();
    await notes.click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(next).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the Today\u2019s quote button opens the quote and closes on Escape and on an outside click', async ({ page }) => {
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  const btn = page.getByTestId('quote-btn');
  const stats = page.getByTestId('welcome-stats');
  await expect(stats).toBeVisible();
  const quoteBox = (await btn.boundingBox())!;
  const statsBox = (await stats.boundingBox())!;
  expect(quoteBox.x + quoteBox.width).toBeLessThan(statsBox.x);
  expect(Math.abs(quoteBox.y + quoteBox.height / 2 - statsBox.y - statsBox.height / 2)).toBeLessThan(1);
  expect(statsBox.x + statsBox.width).toBeLessThanOrEqual(320);
  await expect(btn).toHaveText(/Today.s quote/);
  await expect(page.getByTestId('quote')).toHaveCount(0);
  await btn.click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quote')).toHaveCount(0);
  await btn.click();
  await expect(page.getByTestId('quote')).toBeVisible();
  await page.getByTestId('welcome').click();
  await expect(page.getByTestId('quote')).toHaveCount(0);
});

test('Filter and Sort are borderless and the greeting stat line rotates', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  try {
    const page = await openDevice(context);
    await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
    await expect(bookCard(page, 'Sample Book')).toBeVisible();
    const pill = page.locator('.tools .pill').first();
    expect(await pill.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px');
    const first = await page.getByTestId('welcome-stats').textContent();
    await expect.poll(async () => page.getByTestId('welcome-stats').textContent(), { timeout: 8000 }).not.toBe(first);
  } finally {
    await context.close();
  }
});

test('Privacy and About open their legal labels in dialogs, and usage analytics can be turned off', async ({ page }) => {
  await page.goto('/settings/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Report a problem' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Source code', exact: true })).toHaveCount(0);
  const consent = page.getByRole('switch', { name: /Share usage analytics/ });
  await expect(consent).toBeChecked();
  await consent.uncheck();
  await page.reload();
  await expect(consent).not.toBeChecked();
  const privacyButton = page.getByRole('button', { name: 'Privacy policy', exact: true });
  await privacyButton.click();
  const privacy = page.getByRole('dialog', { name: 'Privacy policy' });
  await expect(privacy.getByRole('heading', { name: 'Optional usage analytics' })).toBeVisible();
  await expect(privacy).not.toContainText(/in short|github|mit license/i);
  await expect(privacy.getByRole('switch')).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await page.keyboard.press('Escape');
  await expect(privacy).toBeHidden();
  await expect(privacyButton).toBeFocused();

  await page.locator('[data-settings-link=about]').click();
  await page.getByRole('button', { name: 'Terms of use', exact: true }).click();
  const terms = page.getByRole('dialog', { name: 'Terms of use' });
  await expect(terms.getByRole('heading', { name: '1. Agreement' })).toBeVisible();
  await expect(terms).not.toContainText(/in short|github|mit license/i);
  await terms.getByRole('link', { name: 'Privacy Policy', exact: true }).click();
  await expect(privacy.getByRole('heading', { name: 'Optional usage analytics' })).toBeVisible();
  await privacy.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(privacy).toBeHidden();

  await page.goto('/profile/terms');
  await expect(terms).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
  await expect(terms).toBeHidden();
  await expect(page).toHaveURL(/\/settings\?section=about$/);
});
