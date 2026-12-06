import { expect, test } from '@playwright/test';

test('Library links to book sources, filtered by price and book language', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/library');
  await page.getByTestId('find-books').click();
  await expect(page).toHaveURL(/\/library\/sources$/);
  await expect(page.getByRole('heading', { name: 'Where to find books' })).toBeVisible();

  // English app language starts on English sources.
  await expect(page.getByTestId('source-gutenberg')).toBeVisible();
  await expect(page.getByTestId('source-hindawi')).toHaveCount(0);
  const gutenberg = page.getByTestId('source-gutenberg');
  await expect(gutenberg).toHaveAttribute('target', '_blank');
  await expect(gutenberg).toHaveAttribute('rel', /noopener/);

  await page.getByTestId('price-paid').click();
  await expect(page.getByTestId('source-gutenberg')).toHaveCount(0);
  await expect(page.getByTestId('source-smashwords')).toBeVisible();

  await page.getByTestId('price-all').click();
  await page.getByTestId('sources-language').selectOption('ar');
  await expect(page.getByTestId('source-hindawi')).toBeVisible();
  await expect(page.getByTestId('source-google-play-books')).toContainText('Some books only');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByTestId('sources-back').click();
  await expect(page).toHaveURL(/\/library$/);
});

test.describe('Arabic', () => {
  test.use({ locale: 'ar-EG' });

  test('opens from the Add sheet in RTL with Arabic sources first', async ({ page }) => {
    await page.goto('/library');
    await page.locator('[data-tour-target="add-pdf"]').click();
    await page.getByTestId('add-find-books').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'أماكن تجد فيها كتبًا' })).toBeVisible();
    await expect(page.getByTestId('source-hindawi')).toContainText('مؤسسة هنداوي');
    await expect(page.getByTestId('source-gutenberg')).toHaveCount(0);
  });
});
