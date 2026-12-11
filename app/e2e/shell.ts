import type { Page } from '@playwright/test';

/** Wide web (1024 px and up) reaches Profile from the header avatar menu; narrower screens from the Profile tab. */
export async function openProfile(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await page.getByTestId('account-menu').click();
    await page.getByTestId('account-profile').click();
  } else {
    await page.getByRole('link', { name: 'Profile' }).click();
  }
}
