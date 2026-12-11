import { expect, test } from '@playwright/test';

test('Library links to book sources, filtered by price and book language', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/library');
  await page.getByTestId('find-books').click();
  await expect(page).toHaveURL(/\/library\/sources$/);
  await expect(page.getByRole('heading', { name: 'Where to find books' })).toBeVisible();

  // English app language starts on English sources.
  await expect(page.getByTestId('source-gutenberg')).toBeVisible();
  await expect(page.getByTestId('source-global-grey')).toBeVisible();
  await expect(page.getByTestId('source-open-book-publishers')).toBeVisible();
  await expect(page.getByText('Free and legal', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Opens in Iqra', { exact: false })).toHaveCount(0);
  await expect(page.getByTestId('source-hindawi')).toHaveCount(0);
  const gutenberg = page.getByTestId('source-gutenberg');
  await expect(gutenberg).toHaveAttribute('target', '_blank');
  await expect(gutenberg).toHaveAttribute('rel', /noopener/);

  await page.getByTestId('price-paid').click();
  await expect(page.getByTestId('source-gutenberg')).toHaveCount(0);
  await expect(page.getByTestId('source-smashwords')).toBeVisible();

  await page.getByTestId('price-all').click();
  const language = page.getByRole('combobox', { name: 'Book language' });
  if (await page.evaluate(() => CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))'))) {
    await language.click();
    await expect.poll(() => language.evaluate(select => select.matches(':open'))).toBe(true);
    expect(await language.evaluate(select => getComputedStyle(select, '::picker(select)').borderRadius)).toBe('12px');
    await page.keyboard.press('Escape');
    await expect.poll(() => language.evaluate(select => select.matches(':open'))).toBe(false);
  }
  await language.selectOption('ar');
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
    await expect(page.getByTestId('add-sheet').locator('.opt')).toHaveCount(3);
    await expect(page.getByTestId('add-sheet').locator('.opt').nth(1)).toHaveAttribute('data-testid', 'add-drive');
    await page.getByTestId('add-find-books').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'أماكن تجد فيها كتبًا' })).toBeVisible();
    await expect(page.getByTestId('source-hindawi')).toContainText('مؤسسة هنداوي');
    await expect(page.getByTestId('source-gutenberg')).toHaveCount(0);
  });
});
