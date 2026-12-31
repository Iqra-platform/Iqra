import { expect, test, type BrowserContext, type Download, type Locator, type Page } from '@playwright/test';
import { openProfile } from './shell';
import { join } from 'node:path';

test('the Profile tab shows the account; sign out with clear wipes the device', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(page.getByTestId('welcome')).toHaveText('Welcome, Test');
  await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await openProfile(page);
  await expect(page.getByTestId('profile-name')).toHaveText('Test User');
  await expect(page.getByTestId('profile-email')).toHaveText('reader@example.test');
  await expect(page.getByTestId('open-badges')).toContainText('Badges');
  await page.getByTestId('open-settings').click();
  await expect(page).toHaveURL(/\/settings$/);
  // The old sections are gone.
  await expect(page.locator('[data-section="categories"], [data-section="defaults"]')).toHaveCount(0);
  await expect(page.getByTestId('quote-source')).toHaveCount(0);

  await page.locator('[data-settings-link=account]').click();
  await page.getByTestId('sign-out').click();
  await page.getByTestId('clear-device').check();
  await page.getByTestId('confirm-sign-out').click();
  // The e2e build signs in again on load, so the reload lands back in the library: with an empty database.
  // Sign-out first flushes sync (bounded at 10 s) and the wipe may wait out a closing connection (up to 3 s).
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible({ timeout: 15_000 });
});

test('compact Settings search opens one section and Back returns to its index', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings');
  const search = page.getByRole('searchbox', { name: 'Search settings' });
  await search.fill('backup');
  const results = page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link');
  await expect(results).toHaveCount(1);
  await results.first().click();
  await expect(page.getByRole('heading', { name: 'Your data' })).toBeFocused();
  await expect(search).toBeHidden();
  await page.getByRole('link', { name: 'Back to settings' }).click();
  await expect(search).toBeVisible();
  await expect(results.first()).toBeFocused();
});

test('the daily Review limit is saved in Settings and restored on reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings');
  await page.locator('[data-settings-link=review]').click();
  const limit = page.getByLabel('Cards per day on this device');
  await expect(limit).toHaveValue('30');
  await limit.fill('23');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Daily limit saved.');
  await page.reload();
  await expect(limit).toHaveValue('23');
  await page.goto('/review');
  await expect(page.getByTestId('review-settings')).toHaveCount(0);
});

test('Android Back returns from Profile to the previous tab', async ({ page }) => {
  await page.goto('/library');
  await openProfile(page);
  await expect(page).toHaveURL(/\/profile$/);
  const handled = await page.evaluate(() => !window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
  expect(handled).toBe(true);
  await expect(page).toHaveURL(/\/library$/);
});

test('/settings opens Settings with a back arrow to Profile', async ({ page }) => {
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
});

test('deep link /profile/downloads lands on /settings/downloads, and Android Back steps up to Storage', async ({ page }) => {
  await page.goto('/profile/downloads');
  await expect(page).toHaveURL(/\/settings\/downloads$/);
  const handled = await page.evaluate(() => !window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
  expect(handled).toBe(true);
  await expect(page).toHaveURL(/\/settings\?section=storage$/);
});

test('Appearance offers three high-contrast palettes and Light, Dark, and System modes', async ({ page }) => {
  const LINEN_LIGHT_BG = 'rgb(243, 238, 229)';
  const EMERALD_LIGHT_BG = 'rgb(238, 243, 240)';
  const MODERN_LIGHT_BG = 'rgb(239, 243, 247)';
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/settings');
  const radio = (name: string) => page.getByRole('radio', { name });
  const root = page.locator('html');
  const body = page.locator('body');
  // New readers start on Warm Linen in Light mode, even on a dark device.
  await expect(radio('Warm Linen')).toBeChecked();
  await expect(radio('Light')).toBeChecked();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(body).toHaveCSS('background-color', LINEN_LIGHT_BG);

  await radio('Andalusian Emerald').press('Space');
  await expect(root).toHaveAttribute('data-palette', 'emerald');
  await expect(body).toHaveCSS('background-color', EMERALD_LIGHT_BG);

  await radio('Reading Lamp').press('Space');
  await expect(root).toHaveAttribute('data-palette', 'modern');
  await expect(body).toHaveCSS('background-color', MODERN_LIGHT_BG);
  await page.reload();
  await expect(radio('Reading Lamp')).toBeChecked();
  await expect(root).toHaveCSS('color-scheme', 'light');

  await page.emulateMedia({ colorScheme: 'light' });
  await radio('Dark').press('Space');
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await radio('System').press('Space');
  await expect(root).toHaveAttribute('data-theme', 'system');
  await expect(body).toHaveCSS('background-color', MODERN_LIGHT_BG);

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveCSS('color-scheme', 'dark');
});

test.describe('Arabic system language', () => {
  test.use({ locale: 'ar-EG' });

  test('starts in Arabic and persists a language override until System is selected', async ({ page }) => {
    const root = page.locator('html');
    const languageLabels = page.locator('iqra-appearance-section bdi');
    const labelEdges = (side: 'left' | 'right') =>
      languageLabels.evaluateAll((labels, edge) => labels.map(label => label.getBoundingClientRect()[edge]), side);
    await page.goto('/welcome?signed-out');
    await expect(root).toHaveAttribute('lang', 'ar');
    await expect(root).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'مكتبتك في Google Drive الخاص بك' })).toBeVisible();

    await page.goto('/settings?section=appearance');
    await expect(page.getByRole('radio', { name: 'لغة النظام' })).toBeChecked();
    await expect(languageLabels).toHaveCount(3);
    const [systemRight, arabicRight, englishRight] = await labelEdges('right');
    expect(arabicRight).toBeCloseTo(systemRight);
    expect(englishRight).toBeCloseTo(systemRight);
    await page.getByRole('radio', { name: 'English' }).press('Space');
    await expect(root).toHaveAttribute('lang', 'en');
    await expect(root).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('group', { name: 'App language' })).toBeVisible();
    const [systemLeft, arabicLeft, englishLeft] = await labelEdges('left');
    expect(arabicLeft).toBeCloseTo(systemLeft);
    expect(englishLeft).toBeCloseTo(systemLeft);
    await page.reload();
    await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
    await page.getByRole('radio', { name: 'System language' }).press('Space');
    await expect(root).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('radio', { name: 'لغة النظام' })).toBeChecked();

    await page.getByRole('link', { name: 'المكتبة' }).click();
    await page.locator('input[type="file"]').setInputFiles(SAMPLE);
    await bookCard(page).locator('button.book').click();
    await expect(page.getByText('ص. 1 من 5')).toBeVisible();
    await expect(page.locator('iqra-pager .viewport')).toHaveCSS('direction', 'ltr');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('ص. 2 من 5')).toBeVisible();
  });
});

test('a single touch opens Notes or Review and tapping PDF text dismisses a selection', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto('/library');
    await page.getByRole('link', { name: 'Review' }).tap();
    await expect(page).toHaveURL(/\/review$/);
    await page.getByRole('link', { name: 'Notes' }).tap();
    await expect(page).toHaveURL(/\/notes$/);
    await page.getByRole('link', { name: 'Library' }).tap();
    await addSample(page);
    await bookCard(page).locator('button.book').tap();
    const text = page.locator('[data-slot="cur"] .text-layer span[data-item]').first();
    await expect(text).toBeVisible();
    await text.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    const popup = page.getByRole('toolbar', { name: 'Highlight' });
    await expect(popup).toBeVisible();
    await text.tap();
    await expect(popup).toBeHidden();
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('');
  } finally {
    await context.close();
  }
});

test('the full-screen button is hidden on a phone and shown at desktop width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/library');
  await addSample(page);
  await bookCard(page).click();
  const tools = page.locator('iqra-reader-toolbar');
  await expect(tools.locator('[data-tool="settings"]')).toBeVisible();
  const fullscreen = tools.locator('[data-tool="fullscreen"]');
  await expect(fullscreen).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(fullscreen).toBeVisible();
});

/* ---- storage, downloads, your data, reminders ---- */

const SAMPLE = join(__dirname, 'fixtures', 'sample.pdf');

interface E2eCalendar {
  __iqraCalendar: { live(): { id: string; title: string; startsAt: string; description: string }[]; events: Map<string, unknown> };
}

async function openDevice(context: BrowserContext, path = '/library'): Promise<Page> {
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

function bookCard(page: Page, title = 'Sample Book'): Locator {
  return page.locator('[data-grid="main"] li').filter({ hasText: title });
}

async function addSample(page: Page): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  await expect(bookCard(page)).toBeVisible();
}

/** Opens the sample book, saves a highlight on its first text and returns to the library. */
async function addHighlight(page: Page): Promise<void> {
  await bookCard(page).click();
  const span = page.locator('[data-slot="cur"] .text-layer span[data-item]').first();
  await expect(span).toBeVisible();
  await span.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.getByRole('toolbar', { name: 'Highlight' }).getByRole('button', { name: 'Yellow' }).click();
  await expect(page.locator('iqra-highlight-layer [data-id]').first()).toBeVisible();
  await page.getByRole('link', { name: 'Back to library' }).click();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
}

async function openSettings(page: Page): Promise<void> {
  await openProfile(page);
  await page.getByTestId('open-settings').click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
}

async function readDownload(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

/** File names listed in a zip's central directory. */
function zipNames(zip: Buffer): string[] {
  const names: string[] = [];
  for (let i = 0; i + 46 <= zip.length; i++) {
    if (zip.readUInt32LE(i) !== 0x02014b50) continue;
    const nameLen = zip.readUInt16LE(i + 28);
    names.push(zip.subarray(i + 46, i + 46 + nameLen).toString('utf8'));
    i += 45 + nameLen;
  }
  return names;
}

test('storage shows the Drive and device bars and manage downloads removes a book from this device', async ({ browser }) => {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await openDevice(context);
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await addSample(page);
    await openSettings(page);
    await page.locator('[data-settings-link=storage]').click();

    const storage = page.locator('[data-section="storage"]');
    await expect(storage.getByTestId('drive-summary')).toBeVisible();
    await expect(storage.getByRole('img')).toHaveCount(2);
    await expect(storage.getByTestId('device-legend')).toContainText('Downloads');
    await expect(storage.locator('.val')).not.toContainText(['NaN', 'undefined', '-']);

    await storage.getByTestId('manage-downloads').click();
    await expect(page.getByTestId('dl-title')).toHaveText(['Sample Book']);
    await expect(page.getByTestId('dl-total')).toBeVisible();
    const copy = page.waitForEvent('download');
    await page.getByTestId('dl-save').click();
    expect((await copy).suggestedFilename()).toMatch(/\.pdf$/);
    await page.getByTestId('dl-remove').click();
    await expect(page.getByTestId('dl-empty')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('notes export is a zip with one Markdown file per annotated book, and backup is JSON that restores on a fresh device', async ({ browser }) => {
  const contextA = await browser.newContext({ acceptDownloads: true });
  const contextB = await browser.newContext();
  try {
    const a = await openDevice(contextA);
    await expect(a.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await addSample(a);
    await addHighlight(a);
    await openSettings(a);
    await a.locator('[data-settings-link=data]').click();
    const data = a.locator('[data-section="data"]');

    const zipDownload = a.waitForEvent('download');
    await data.getByTestId('export-notes').click();
    const zipFile = await zipDownload;
    expect(zipFile.suggestedFilename()).toMatch(/^iqra-notes-\d{4}-\d{2}-\d{2}\.zip$/);
    const zip = await readDownload(zipFile);
    expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
    const names = zipNames(zip);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/\.md$/);
    expect(names[0]).toContain('Sample Book');

    const jsonDownload = a.waitForEvent('download');
    await data.getByTestId('backup').click();
    const jsonFile = await jsonDownload;
    expect(jsonFile.suggestedFilename()).toMatch(/^iqra-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const backup = await readDownload(jsonFile);
    const parsed = JSON.parse(backup.toString('utf8')) as { schemaVersion: number; tables: Record<string, unknown[]> };
    expect(parsed.tables['books']).toHaveLength(1);
    expect(parsed.tables['annotations']).toHaveLength(1);

    // A fresh device with nothing in it: restoring brings the book back.
    const b = await openDevice(contextB, '/settings?section=data');
    await expect(b.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    const input = b.locator('[data-section="data"]').getByTestId('restore-input');

    // Garbage changes nothing and says so.
    await input.setInputFiles({ name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('this is not a backup') });
    await expect(b.getByTestId('restore-error')).toBeVisible();
    await expect(b.getByTestId('confirm-restore')).toBeHidden();
    // Valid JSON of the wrong kind is refused too.
    await input.setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":99,"tables":{}}') });
    await expect(b.getByTestId('restore-error')).toBeVisible();

    await input.setInputFiles({ name: 'iqra-backup.json', mimeType: 'application/json', buffer: backup });
    await expect(b.getByTestId('restore-counts')).toContainText('1 book');
    // Cancelling restores nothing.
    await b.getByTestId('cancel-restore').click();
    await expect(b.getByTestId('restore-counts')).toBeHidden();

    await input.setInputFiles({ name: 'iqra-backup.json', mimeType: 'application/json', buffer: backup });
    await b.getByTestId('confirm-restore').click();
    await expect(b.locator('.toast')).toBeVisible();
    await b.getByRole('link', { name: 'Library' }).click();
    await b.getByRole('tab', { name: /^All/ }).click();
    await expect(bookCard(b)).toBeVisible();
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test('reminders: turning on fills the Iqra calendar for 14 days, changing the time rebuilds, turning off can remove them', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await openDevice(context, '/settings?section=reminders');
    await expect(page.getByRole('heading', { name: 'Reminders', exact: true })).toBeVisible();
    const live = () => page.evaluate(() => (window as unknown as E2eCalendar).__iqraCalendar?.live() ?? []);

    // Off: two switches, reading and review, with no invitation, summary line or test notification.
    await expect(page.getByTestId('reminders-enable')).not.toBeChecked();
    await expect(page.getByTestId('review-switch')).not.toBeChecked();
    await expect(page.getByText('A small habit, every day')).toHaveCount(0);
    await expect(page.getByTestId('test-reminder')).toHaveCount(0);
    await page.getByTestId('reminders-enable').click();
    await expect(page.getByTestId('reminders-switch')).toBeChecked();
    await expect(page.getByTestId('reminder-time')).toBeVisible();
    const days = page.getByRole('group', { name: 'Days' }).getByTestId('reminder-day');
    await expect(days).toHaveText(['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']);
    expect(await days.evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))).toEqual(['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    await expect.poll(async () => (await live()).length).toBeGreaterThan(5);
    const first = await live();
    expect(first.length).toBeLessThanOrEqual(14);
    expect(first.every((e) => e.title.startsWith('Time to read') && e.startsAt.includes('T21:30'))).toBe(true);
    expect(first.every((e) => e.description.length > 0)).toBe(true);
    const ids = new Set(first.map((e) => e.id));
    expect(ids.size).toBe(first.length);

    await page.getByTestId('reminder-time').fill('06:15');
    await expect.poll(async () => (await live()).every((e) => e.startsAt.includes('T06:15')) && (await live()).length > 5).toBe(true);
    expect((await live()).length).toBe(first.length);

    // Review reminders go to the same calendar with their own events.
    await page.getByTestId('review-switch').click();
    await expect(page.getByTestId('review-switch')).toBeChecked();
    await expect(page.getByTestId('review-time')).toBeVisible();

    // Turning reading off asks whether to remove the upcoming events; yes removes only the reading ones.
    await page.getByTestId('reminders-switch').click();
    await page.getByTestId('remove-yes').click();
    await expect.poll(async () => (await live()).filter((e) => e.title.startsWith('Time to read')).length).toBe(0);
    await page.getByTestId('review-switch').click();
    await expect.poll(async () => (await live()).length).toBe(0);
    await expect(page.getByTestId('reminder-time')).toHaveCount(0);
    await expect(page.getByTestId('reminders-enable')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('sign out with "remove data" leaves an empty local database', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await openDevice(context);
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await addSample(page);
    await openSettings(page);
    await page.locator('[data-settings-link=account]').click();
    await page.getByTestId('sign-out').click();
    await page.getByTestId('clear-device').check();
    await page.getByTestId('confirm-sign-out').click();
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
    await page.getByRole('tab', { name: /To read/ }).click();
    await expect(bookCard(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});
