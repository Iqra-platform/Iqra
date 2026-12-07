import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { showToolbar } from './toolbar';

const OUTLINE = join(__dirname, 'fixtures', 'outline.pdf');
const TITLE = 'Outline Book';

/** The translation providers are external services; the tests answer for them. */
async function mockProviders(context: BrowserContext, mode: 'ok' | 'down' = 'ok'): Promise<void> {
  // Chrome's built-in Translator is device dependent; take it out of the chain so MyMemory (mocked) answers.
  await context.addInitScript(() => {
    Object.defineProperty(window, 'Translator', { value: undefined, configurable: true });
  });
  await context.route('**/api.mymemory.translated.net/**', (route) =>
    mode === 'down'
      ? route.abort('failed')
      : route.fulfill({ json: { responseStatus: 200, responseData: { translatedText: 'ترجمة تجريبية' } } }),
  );
  await context.route('**/api.dictionaryapi.dev/**', (route) =>
    route.fulfill({ status: 404, json: { title: 'No Definitions Found' } }),
  );
}

async function openBook(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles([OUTLINE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  const card = page.locator('[data-grid="main"] li').filter({ hasText: TITLE });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 12');
  return page;
}

/** Selects the whole text of the first span of the current page, as a drag would; returns that text. */
async function selectFirstSpan(page: Page): Promise<string> {
  const span = page.locator('[data-slot="cur"] .text-layer span[data-item]').first();
  await expect(span).toBeVisible();
  return span.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

test.describe('review', () => {
  let context: BrowserContext;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext();
  });
  test.afterEach(async () => {
    await context.close();
  });

  test('translate a selection, save it, see the due badge, list it and practise it', async () => {
    await mockProviders(context);
    const page = await openBook(context);
    const text = await selectFirstSpan(page);

    await page.getByRole('toolbar', { name: 'Highlight' }).getByRole('button', { name: 'Translate' }).click();
    const sheet = page.getByRole('dialog', { name: 'Translate' });
    await expect(sheet.getByTestId('source')).toHaveText(text);
    await expect(sheet.getByTestId('translation')).toHaveText('ترجمة تجريبية');
    await sheet.getByTestId('save-review').click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Saved to Review')).toBeVisible();

    await page.getByRole('link', { name: 'Back to library' }).click();
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByTestId('due-badge')).toHaveText('1');
    const tabs = await nav.getByRole('link').allTextContents();
    expect(tabs.map((t) => t.replace(/\d+$/, '').trim())).toEqual(['Library', 'Notes', 'Review', 'Community', 'Profile', 'Stats', 'Settings', 'Privacy']);
    await nav.getByRole('link', { name: /Review/ }).click();

    await expect(page.getByRole('heading', { name: 'Review', exact: true })).toBeVisible();
    await expect(page.getByTestId('review-item')).toHaveCount(1);
    await expect(page.getByTestId('review-item')).toContainText('ترجمة تجريبية');

    await page.getByTestId('start-practice').click();
    await expect(page.getByTestId('progress')).toHaveText('0 of 1');
    await page.keyboard.press('Space');
    await expect(page.getByTestId('back')).toBeVisible();
    await page.keyboard.press('3');
    await expect(page.getByTestId('finished')).toBeVisible();
    await page.getByRole('button', { name: 'Back to the list' }).click();
    // Graded Good: nothing is due now, so the badge is gone.
    await expect(nav.getByTestId('due-badge')).toHaveCount(0);
    const card = page.getByTestId('review-item');
    // Sorted by due date, the card sits under the "Later" header instead of "Due now".
    await expect(page.getByTestId('review-group')).toHaveText(/Later/);
    await page.setViewportSize({ width: 360, height: 780 });
    await card.getByTestId('review-more').click();
    await page.getByTestId('review-menu').getByRole('button', { name: /^Edit/ }).click();
    const edit = page.getByRole('dialog', { name: 'Edit', exact: true });
    await expect(edit.locator('textarea')).toHaveCount(2);
    await edit.getByRole('textbox', { name: 'Translation', exact: true }).fill('Edited translation');
    await edit.getByRole('textbox', { name: 'Note', exact: true }).fill('Reading note. '.repeat(24) + 'Final detail');
    await edit.getByRole('textbox', { name: 'Add tags' }).fill('Vocabulary');
    await edit.getByRole('button', { name: /Create.*vocabulary/i }).click();
    await edit.getByTestId('save-edit').click();
    await expect(edit).toBeHidden();
    await expect(card.locator('.text')).toHaveText(text);
    await expect(card.locator('.tr')).toHaveText('Edited translation');
    await expect(card).not.toContainText('Final detail');
    await card.getByRole('button', { name: 'Show more' }).click();
    await expect(card).toContainText('Final detail');
    await card.getByRole('button', { name: 'Show less' }).click();
    await expect(card).not.toContainText('Final detail');
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    const filters = page.getByRole('dialog', { name: 'Filters' });
    await filters.getByRole('button', { name: 'Tags', exact: true }).click();
    await filters.getByRole('searchbox', { name: 'Search tags' }).fill('vocab');
    await filters.getByRole('button', { name: 'vocabulary', exact: true }).click();
    await filters.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('button', { name: /Filters.*1/ })).toBeVisible();
    await expect(card).toHaveCount(1);
    await page.getByRole('button', { name: 'Remove tag vocabulary' }).click();
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible();
  });

  test('when the providers are down the sheet says so and Save stays off', async () => {
    await mockProviders(context, 'down');
    const page = await openBook(context);
    await selectFirstSpan(page);
    await page.getByRole('toolbar', { name: 'Highlight' }).getByRole('button', { name: 'Translate' }).click();
    const sheet = page.getByRole('dialog', { name: 'Translate' });
    await expect(sheet.getByTestId('translate-error')).toBeVisible();
    await expect(sheet.getByTestId('save-review')).toBeDisabled();
  });

  test('the Review page fits 320 px without sideways scrolling, with items and when empty', async ({ browser }) => {
    await mockProviders(context);
    const page = await openBook(context);
    await page.setViewportSize({ width: 320, height: 640 });
    const bar = page.getByRole('toolbar', { name: 'Highlight' });
    // The page re-renders after the resize; select again until the toolbar shows.
    await expect(async () => {
      await selectFirstSpan(page);
      await expect(bar).toBeVisible({ timeout: 1000 });
    }).toPass();
    const box = (await bar.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await bar.getByRole('button', { name: 'Translate' }).click();
    await page.getByTestId('save-review').click();
    await expect(page.getByTestId('save-review')).toBeHidden();
    await page.getByRole('link', { name: 'Back to library' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Review/ }).click();
    await expect(page.getByTestId('review-item')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const fresh = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const empty = await fresh.newPage();
    await empty.goto('/review');
    await expect(empty.getByTestId('review-empty')).toBeVisible();
    expect(await empty.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await fresh.close();
  });

  test('a highlight can be added to Review from its toast, shows under Highlights and is practised whole', async () => {
    const page = await openBook(context);
    await selectFirstSpan(page);
    await page.getByRole('toolbar', { name: 'Highlight' }).getByRole('button', { name: 'Yellow' }).click();
    const toast = page.getByRole('status').filter({ hasText: 'Highlight saved' });
    await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
    await toast.getByRole('button', { name: 'Add to Review' }).click();
    await expect(page.getByText('Added to Review')).toBeVisible();

    // Tapping the highlight opens its popup, which now says In Review.
    await page.locator('iqra-highlight-layer [data-id]').first().click({ force: true });
    await expect(page.getByTestId('add-review')).toHaveText('In Review');
    await expect(page.getByTestId('add-review')).toBeDisabled();
    await page.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('link', { name: 'Back to library' }).click();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Review/ }).click();
    await expect(page.getByTestId('review-item')).toHaveCount(1);
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 700 });
    const chips = page.getByTestId('kind-chips');
    await expect(chips).toHaveCSS('scrollbar-width', 'none');
    await expect(chips).toHaveCSS('overflow-x', 'auto');
    // A kind with nothing saved still has its chip, showing 0.
    await expect(chips.getByRole('button', { name: /^Notes/ })).toContainText('0');
    await chips.getByRole('button', { name: /^Highlights/ }).click();
    await expect(page.getByTestId('review-item')).toHaveCount(1);
    await chips.getByRole('button', { name: /^All / }).click();
    await expect(chips.getByRole('button', { name: /^Highlights/ })).toHaveAttribute('aria-pressed', 'false');

    await page.getByTestId('start-practice').click();
    await expect(page.getByTestId('whole-text')).toBeVisible();
    await expect(page.getByTestId('flip')).toHaveCount(0);
    await page.keyboard.press('3');
    await expect(page.getByTestId('finished')).toBeVisible();
  });

  test('saves a selected rectangle to Review and displays it in practice', async () => {
    const page = await openBook(context);
    await showToolbar(page);
    await page.getByRole('button', { name: 'Highlight an area' }).click();
    const canvas = page.locator('[data-slot="cur"] canvas');
    await expect(canvas).toBeVisible();
    const bounds = (await canvas.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.45, { steps: 6 });
    await page.mouse.up();
    await page.getByTestId('area-to-review').click();
    await expect(page.getByText('Added to Review')).toBeVisible();
    await page.getByRole('link', { name: 'Back to library' }).click();
    await page.getByRole('link', { name: 'Review' }).click();
    const row = page.getByTestId('review-item');
    await expect(row).toHaveCount(1);
    const preview = row.getByRole('button', { name: 'Enlarge selected area' });
    const thumbnail = preview.getByRole('img', { name: 'Saved portion of the PDF page' });
    await expect(thumbnail).toBeVisible();
    await preview.click();
    const viewer = page.getByRole('dialog', { name: 'Selected area' });
    await expect(viewer).toBeVisible();
    const enlarged = await viewer.getByRole('img').boundingBox();
    expect(enlarged!.width).toBeGreaterThan((await thumbnail.boundingBox())!.width);
    await page.evaluate(() => window.dispatchEvent(new Event('iqra-back', { cancelable: true })));
    await expect(viewer).toBeHidden();
    await expect(page).toHaveURL(/review$/);
    await page.getByTestId('start-practice').click();
    await expect(page.getByTestId('card').getByRole('img', { name: 'Saved portion of the PDF page' })).toBeVisible();
    // Notes shows the same area as a picture, from the crop Review already made.
    await page.goto('/notes');
    await expect(page.getByRole('img', { name: 'Saved portion of the PDF page' }).first()).toBeVisible();
  });

  test('a desktop drag in the gap between lines stays on actual text', async () => {
    const pdf = await PDFDocument.create();
    pdf.setTitle('Gap selection');
    const sheet = pdf.addPage();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    sheet.drawText('The first line has some words to select', { x: 72, y: 700, font, size: 18 });
    sheet.drawText('The second line also has a few words', { x: 72, y: 660, font, size: 18 });
    const page = await context.newPage();
    await page.goto('/library');
    await page.locator('input[type=file]').setInputFiles({
      name: 'gap-selection.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await page.getByRole('tab', { name: /To read/ }).click();
    await page.locator('.book').filter({ hasText: 'Gap selection' }).click();
    const spans = page.locator('[data-slot="cur"] .text-layer span[data-item]');
    await expect(spans.nth(1)).toBeVisible();
    const first = (await spans.nth(0).boundingBox())!;
    const second = (await spans.nth(1).boundingBox())!;
    expect(second.y).toBeGreaterThan(first.y + first.height);
    await page.mouse.move(first.x + 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2, first.y + first.height + (second.y - first.y - first.height) / 3, { steps: 6 });
    const duringDrag = await page.evaluate(() => {
      const selection = window.getSelection()!;
      return {
        inRun: !!selection.focusNode?.parentElement?.closest('span[data-item]'),
        count: selection.toString().length,
        fullCount: document.querySelector('[data-slot="cur"] .text-layer')!.textContent!.length,
      };
    });
    expect(duringDrag.inRun).toBe(true);
    expect(duringDrag.count).toBeGreaterThan(0);
    expect(duringDrag.count).toBeLessThan(duringDrag.fullCount);
    await page.mouse.up();
    await expect(page.getByRole('toolbar', { name: 'Highlight' })).toBeVisible();
  });

  test('a very long selection keeps Save and Listen on screen and dismisses on Escape', async ({ browser }) => {
    await mockProviders(context);
    const page = await openBook(context);
    await page.setViewportSize({ width: 390, height: 600 });
    // Select every text span of the page so the quoted text is long.
    await expect(async () => {
      await page.locator('[data-slot="cur"] .text-layer span[data-item]').first().waitFor();
      await page.evaluate(() => {
        const layer = document.querySelector('[data-slot="cur"] .text-layer')!;
        const range = document.createRange();
        range.selectNodeContents(layer);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
      });
      await expect(page.getByRole('toolbar', { name: 'Highlight' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByRole('toolbar', { name: 'Highlight' }).getByRole('button', { name: 'Translate' }).click();
    const sheet = page.getByRole('dialog', { name: 'Translate' });
    await expect(sheet.getByTestId('translation')).toBeVisible();
    for (const id of ['save-review', 'listen']) {
      const b = (await sheet.getByTestId(id).boundingBox())!;
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height).toBeLessThanOrEqual(600);
    }
    const pop = (await sheet.boundingBox())!;
    expect(pop.y + pop.height).toBeLessThanOrEqual(600);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});
