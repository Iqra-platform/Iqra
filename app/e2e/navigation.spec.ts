import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openProfile } from './shell';
import { join } from 'node:path';

const OUTLINE = join(__dirname, 'fixtures', 'outline.pdf');
const TITLE = 'Outline Book';

async function openLibrary(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles([OUTLINE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  await expect(page.locator('[data-grid="main"] li').filter({ hasText: TITLE })).toBeVisible();
  return page;
}

async function openBook(page: Page): Promise<void> {
  await page.locator('[data-grid="main"] li').filter({ hasText: TITLE }).click();
  await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 12');
}

const path = (page: Page) => new URL(page.url()).pathname;
const libraryShown = (page: Page) => expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();

test.describe('back navigation', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext();
    page = await openLibrary(context);
  });
  test.afterEach(async () => {
    await context.close();
  });

  test('Library -> book -> browser Back returns to the Library', async () => {
    await openBook(page);
    expect(path(page)).toMatch(/^\/read\//);
    await page.goBack();
    await libraryShown(page);
    expect(path(page)).toBe('/library');
  });

  test("Library -> book -> the header's back arrow returns to the Library without adding history", async () => {
    const before = await page.evaluate(() => history.length);
    await openBook(page);
    const open = await page.evaluate(() => history.length);
    expect(open).toBe(before + 1);
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    expect(path(page)).toBe('/library');
    // A step back, not a new entry: the browser's own Forward still leads to the book.
    expect(await page.evaluate(() => history.length)).toBe(open);
    await page.goForward();
    await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 12');
  });

  test('Library -> book -> back arrow -> Profile -> browser Back returns to the Library, not the book', async () => {
    await openBook(page);
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    await openProfile(page);
    await expect(page.getByTestId('profile-name')).toBeVisible();
    await page.goBack();
    await libraryShown(page);
    expect(path(page)).toBe('/library');
  });

  test("Manage downloads' back arrow returns to Settings", async () => {
    await openProfile(page);
    await page.getByTestId('open-settings').click();
    await page.locator('[data-settings-link=storage]').click();
    await page.getByTestId('manage-downloads').click();
    await expect(page.getByTestId('dl-title')).toHaveText([TITLE]);
    await page.getByRole('link', { name: 'Back to settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  });

  test('after a reload the reader has no history behind it: the arrow goes to the Library and replaces the entry', async () => {
    await openBook(page);
    await page.reload();
    await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 12');
    const length = await page.evaluate(() => history.length);
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    expect(await page.evaluate(() => history.length)).toBe(length);
  });

  test('leaving the reader saves the position first', async () => {
    await openBook(page);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.r-top .pg')).toContainText('p. 2 / 12');
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    await page.getByRole('tab', { name: /All/ }).click();
    await page.locator('[data-grid="main"] li').filter({ hasText: TITLE }).click();
    await expect(page.locator('.r-top .pg')).toContainText('p. 2 / 12');
  });

  test('leaving the reader syncs the new position at once, not after the 5 s debounce or the 2 minute poll', async () => {
    await openBook(page);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.r-top .pg')).toContainText('p. 2 / 12');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.r-top .pg')).toContainText('p. 3 / 12');
    /** True when a shard on the fake Drive holds a position record for page 3. */
    const onDrive = () =>
      page.evaluate(() => {
        const state = JSON.parse((window as unknown as { __iqraDrive: { exportState(): string } }).__iqraDrive.exportState()) as { entries: { info: { name: string }; content: string }[] };
        return state.entries.some((e) => e.info.name === 'positions.json' && (JSON.parse(e.content).tables.positions ?? []).some((position: { page: number }) => position.page === 3));
      });
    expect(await onDrive()).toBe(false);
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    await expect.poll(onDrive, { timeout: 3500, intervals: [100] }).toBe(true);
  });
});

test.describe('session lapse', () => {
  test('a lapsed session shows one Reconnect bar, and one click removes it', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await openLibrary(context);
    const bar = page.getByRole('status').filter({ hasText: 'Reconnect to keep syncing' });
    await expect(bar).toHaveCount(0);

    await page.evaluate(() => (window as unknown as { __iqraAuth: { markExpired(): void } }).__iqraAuth.markExpired());
    await expect(bar).toHaveCount(1);
    await expect(page.locator('.toast')).toHaveCount(0);
    // Reading and editing carry on without any prompt, and the bar stays out of the reader.
    await openBook(page);
    await expect(bar).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to library' }).click();
    await libraryShown(page);
    await expect(bar).toHaveCount(1);

    await bar.getByRole('button', { name: 'Reconnect' }).click();
    await expect(bar).toHaveCount(0);
    await expect(page.locator('iqra-sync-status')).toContainText('Synced');
    await context.close();
  });
});

test('wide web: reading places in the sidebar, the account in the avatar menu, RTL mirrors and resizing keeps the Library filter', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/library');
  const root = page.locator('app-root');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const account = page.getByTestId('account-menu');
  const menu = page.getByRole('menu', { name: 'Account menu' });
  await expect(root).toHaveAttribute('data-wide-web', '');
  await expect(nav.getByRole('link')).toHaveText(['Library', 'Notes', 'Review', 'Community', 'Stats', 'Settings']);
  const settingsBox = (await nav.getByRole('link', { name: 'Settings' }).boundingBox())!;
  const statsBox = (await nav.getByRole('link', { name: 'Stats' }).boundingBox())!;
  expect(settingsBox.y - (statsBox.y + statsBox.height)).toBeLessThan(24);
  await expect(nav).not.toContainText(/Iqra.*web/);
  await nav.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto('/library');

  await account.click();
  await expect(menu.getByRole('menuitem')).toHaveText(['Settings', 'Profile', 'Reading stats', 'Badges', /^Theme/, /^Language/, 'Sign out']);
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Profile' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(account).toBeFocused();

  await account.click();
  await menu.getByRole('menuitem', { name: /^Theme/ }).click();
  const themes = page.getByRole('menu', { name: 'Theme' });
  await themes.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await menu.getByRole('menuitem', { name: /^Language/ }).click();
  await expect(page.getByRole('menuitemradio', { name: 'العربية' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('menuitem', { name: /^Language/ })).toBeFocused();
  await menu.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await account.click();
  await menu.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByTestId('confirm-sign-out')).toBeVisible();
  await page.getByTestId('cancel-sign-out').click();
  await expect(page.getByTestId('confirm-sign-out')).toBeHidden();
  await expect(page).not.toHaveURL(/signout/);

  await openProfile(page);
  await expect(page).toHaveURL(/\/profile$/);
  const summary = page.getByTestId('profile-summary');
  const overview = summary.getByRole('heading', { name: 'Overview' });
  const goals = summary.getByRole('heading', { name: 'Goals' });
  await expect(goals).toBeVisible();
  expect((await goals.boundingBox())!.y).toBeGreaterThan((await overview.boundingBox())!.y);
  await nav.getByRole('link', { name: 'Stats' }).click();
  await expect(page).toHaveURL(/\/profile\/stats$/);
  // One column: Overview, then Goals, then Reading activity.
  const tops = await Promise.all(['overview-card', 'goals-card', 'period-card'].map(async (id) => (await page.getByTestId(id).boundingBox())!.y));
  expect(tops[0]).toBeLessThan(tops[1]);
  expect(tops[1]).toBeLessThan(tops[2]);
  await expect(page.getByTestId('stats-back')).toBeHidden();
  await nav.getByRole('link', { name: 'Library' }).click();
  const all = page.getByRole('tab', { name: /^All/ });
  await all.click();

  await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
  const desktopNav = await nav.boundingBox();
  const content = await page.locator('.view').boundingBox();
  expect(desktopNav!.x).toBeGreaterThan(content!.x);

  await page.setViewportSize({ width: 1023, height: 800 });
  await expect(account).toHaveCount(0);
  await expect(all).toHaveAttribute('aria-selected', 'true');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveText(['Library', 'Notes', 'Review', 'Community', 'Profile']);
});

test.describe('wide and narrow Library and Review', () => {
  for (const width of [1280, 390]) {
    test(`at ${width} px the last book read resumes from its page, the tabs hold their counts and Review leads with today`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      try {
        const page = await openLibrary(context);
        await openBook(page);
        await page.getByRole('link', { name: 'Back to library' }).click();
        await libraryShown(page);
        const wide = width >= 1024;
        await expect(page.getByTestId('resume-hero')).toHaveCount(wide ? 1 : 0);
        await expect(page.locator('iqra-recent-card')).toHaveCount(wide ? 0 : 1);
        if (wide) {
          const hero = page.getByTestId('resume-hero');
          await expect(hero).toContainText(TITLE);
          await expect(hero.getByTestId('recent-progress-page')).toHaveText('p. 1 of 12');
          await expect(hero.getByTestId('recent-progress')).toHaveText(/\d+%/);
          await expect(hero.getByTestId('resume-last')).toContainText('on this device');
          // Every tab's count sits inside its own highlight.
          for (const tab of await page.getByRole('tab').all()) {
            const box = (await tab.boundingBox())!;
            const count = (await tab.locator('.ct').boundingBox())!;
            expect(count.x).toBeGreaterThanOrEqual(box.x);
            expect(count.x + count.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
          }
          await hero.getByTestId('recent-resume').click();
          await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 12');
          await page.getByRole('link', { name: 'Back to library' }).click();
          await libraryShown(page);
        } else {
          await expect(page.getByTestId('recent-resume')).toBeVisible();
        }
        await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Review' }).click();
        await expect(page.getByRole('heading', { name: 'Review', exact: true })).toBeVisible();
        await expect(page.getByTestId('review-today')).toHaveCount(0); // nothing saved yet: the empty state
      } finally {
        await context.close();
      }
    });
  }
});

test.describe('wide Arabic Profile', () => {
  test.use({ locale: 'ar-EG', viewport: { width: 1440, height: 900 } });

  test('shows Overview before Goals and opens Stats from the overview', async ({ page }) => {
    await page.goto('/profile');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const summary = page.getByTestId('profile-summary');
    await expect(summary.getByRole('heading')).toHaveText(['نظرة عامة', 'الأهداف']);
    await summary.getByRole('link', { name: 'الإحصاءات', exact: true }).click();
    await expect(page).toHaveURL(/\/profile\/stats$/);
    await expect(page.getByTestId('period-card')).toBeVisible();
    await expect(page.getByTestId('goals-card')).toBeVisible();
  });
});
