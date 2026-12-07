import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';

const SAMPLE = join(__dirname, 'fixtures', 'sample.pdf');

/** Adds a category to the book through its details sheet, which selects it, and saves. */
async function categorize(page: Page, title: string, category: string): Promise<void> {
  await page.getByRole('button', { name: `Book details: ${title}` }).click();
  await page.getByRole('button', { name: 'New category' }).click();
  await page.getByRole('textbox', { name: 'New category' }).fill(category);
  await page.getByRole('textbox', { name: 'New category' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: category, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

for (const size of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
  test(`Filter offers only the categories in use, applies them and shows a count, at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/library');
    await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
    const card = page.locator('[data-grid="main"] li').filter({ hasText: 'Sample Book' });
    await expect(card).toBeVisible();
    await expect(page.locator('iqra-category-bar')).toHaveCount(0);
    await categorize(page, 'Sample Book', 'History');

    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Filter', exact: true });
    const history = dialog.getByRole('button', { name: 'History', exact: true });
    await expect(history).toBeVisible();
    // The book is in History, so Uncategorized has nothing to show.
    await expect(dialog.getByRole('button', { name: 'Uncategorized', exact: true })).toHaveCount(0);
    await history.click();
    await dialog.getByRole('button', { name: 'Show books' }).click();
    await expect(card).toBeVisible();
    await expect(page.locator('.tools .badge')).toHaveText('1');
    await expect(page.locator('[aria-label^="Remove filter"]')).toHaveCount(0);

    // A dismissed draft changes nothing.
    await page.getByRole('button', { name: /^Filter/ }).click();
    await expect(history).toHaveAttribute('aria-pressed', 'true');
    await history.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('.tools .badge')).toHaveText('1');
  });
}
