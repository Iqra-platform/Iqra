import { expect, test } from '@playwright/test';

test('the tab bar is Library, Notes, Review, Community, Profile and Library is the landing page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/library$/);
  const tabs = page.locator('nav.tabbar a.tab');
  await expect(tabs).toHaveText(['Library', 'Notes', 'Review', 'Community', 'Profile']);
  await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
});

test('Community shows Circles and Leaderboard as coming soon, with nothing else to press, even offline', async ({ page, context }) => {
  await page.goto('/library');
  await page.getByRole('link', { name: 'Community' }).click();
  await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
  await context.setOffline(true);

  const panel = page.getByTestId('community-panel');
  await expect(page.getByRole('tab', { name: 'Circles' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel).toContainText('Coming soon');
  await expect(panel).toContainText('Small groups reading the same book');
  await page.getByRole('tab', { name: 'Leaderboard' }).click();
  await expect(panel).toContainText('See how your reading time compares');
  await expect(page.locator('iqra-community-page').locator('a, input, select, textarea')).toHaveCount(0);
  await expect(page.locator('iqra-community-page button')).toHaveCount(2);
  await context.setOffline(false);
});

test('Android Back from a deep link to all stats goes up to Profile', async ({ page }) => {
  await page.goto('/profile/stats');
  await expect(page.getByRole('heading', { name: 'Stats', exact: true })).toBeVisible();
  const handled = await page.evaluate(() => !window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
  expect(handled).toBe(true);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByTestId('profile-summary')).toBeVisible();
});

test.describe('Arabic', () => {
  test.use({ locale: 'ar-EG' });

  test('five tabs fit at 320 px without clipped labels or sideways scroll', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ar-EG', viewport: { width: 320, height: 700 } });
    try {
      const page = await context.newPage();
      await page.goto('/profile');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const tabs = page.locator('nav.tabbar a.tab');
      await expect(tabs).toHaveText(['المكتبة', 'الملاحظات', 'المراجعة', 'المجتمع', 'الملف']);
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('nav.tabbar a.tab > span:last-of-type, nav.tabbar a.tab')].some((e) => e.scrollWidth > e.clientWidth + 1),
      );
      expect(clipped).toBe(false);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // The first tab sits on the right in RTL.
      const first = (await tabs.first().boundingBox())!;
      const last = (await tabs.last().boundingBox())!;
      expect(first.x).toBeGreaterThan(last.x);
    } finally {
      await context.close();
    }
  });
});
