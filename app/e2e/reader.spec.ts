import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDict, PDFDocument, PDFHexString, PDFName } from 'pdf-lib';
import { showToolbar } from './toolbar';

const OUTLINE = join(__dirname, 'fixtures', 'outline.pdf');
const SAMPLE = join(__dirname, 'fixtures', 'sample.pdf');
const TITLE = 'Outline Book';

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

function bookCard(page: Page): Locator {
  return page.locator('[data-grid="main"] li').filter({ hasText: TITLE });
}

async function addBook(page: Page): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles([OUTLINE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  await expect(bookCard(page)).toBeVisible();
}

/** Adds the outline book and opens it at page 1. */
async function openBook(page: Page): Promise<void> {
  await addBook(page);
  await bookCard(page).click();
  await expectPage(page, 1);
}

/** The page indicator in the header, e.g. "p. 9 / 12". */
function label(page: Page): Locator {
  return page.locator('.r-top .pg');
}

async function expectPage(page: Page, n: number): Promise<void> {
  await expect(label(page)).toContainText(`p. ${n} / 12`);
}

test('PDF page zoom reaches 35% and resets to fit width', async ({ context }) => {
  const page = await openDevice(context);
  await page.evaluate(() => localStorage.setItem('iqra.device.readerGuideSeen', 'true'));
  await openBook(page);
  const currentPage = page.locator('iqra-pager [data-slot="cur"] .box');
  await expect(currentPage).toBeVisible();
  const width = () => currentPage.evaluate(element => element.getBoundingClientRect().width);
  const fit = await width();

  for (const zoom of [0.75, 0.5, 0.35, 0.35]) {
    await page.keyboard.press('Control+-');
    await expect.poll(async () => Math.abs((await width()) - fit * zoom)).toBeLessThan(2);
  }

  await page.keyboard.press('Control+0');
  await expect.poll(async () => Math.abs((await width()) - fit)).toBeLessThan(2);
});

test('reader guide points to five live controls and can be replayed from settings', async ({ context }) => {
  const page = await openDevice(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.removeItem('iqra.device.readerGuideSeen'));
  await openBook(page);
  const guide = page.getByRole('dialog', { name: 'Reader guide' });
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('Tap Contents & notes to open the side menu');
  await page.getByRole('button', { name: 'Contents & notes' }).click();
  await expect(page.getByRole('tab', { name: 'Notes', exact: true })).toBeVisible();
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide).toContainText('Tap Settings to customize your reading experience');
  await page.getByRole('button', { name: 'Reading settings' }).click();
  await expect(guide).toContainText('Track progress by');
  await expect(page.getByRole('radiogroup', { name: 'Track progress by' })).toBeVisible();
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide).toContainText('then tap Note');
  await selectFirstSpan(page);
  const note = selectionToolbar(page).getByRole('button', { name: 'Note', exact: true });
  await expect(note).toBeVisible();
  await expect.poll(async () => {
    const rect = await note.boundingBox();
    const ring = await page.locator('iqra-reader-guide .spotlight').boundingBox();
    return !!rect && !!ring && Math.abs(rect.x - ring.x) < 1 && Math.abs(rect.y - ring.y) < 1;
  }).toBe(true);
  await note.click();
  const editor = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: 'Note' }) });
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: 'Close' }).click();
  await expect(editor).toBeHidden();
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide).toContainText('Undo and Redo');
  await guide.getByRole('button', { name: 'Done' }).click();
  await expect(guide).toBeHidden();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('iqra.device.readerGuideSeen'))).toBe('true');
  await expectPage(page, 1);
  await page.reload();
  await expectPage(page, 1);
  await expect(guide).toBeHidden();
  await showToolbar(page);
  await page.getByRole('button', { name: 'Reading settings' }).click();
  const replay = page.locator('iqra-reading-settings-sheet .head').getByRole('button', { name: 'Replay reader tips' });
  await replay.click();
  await expect(guide).toContainText('1 of 5');
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(replay).toBeFocused();
});

test('reader guide opens the side menu in a PDF without a chapter list', async ({ context }) => {
  const page = await openDevice(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.removeItem('iqra.device.readerGuideSeen'));
  await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
  await page.getByRole('tab', { name: /To read/ }).click();
  await page.locator('[data-grid="main"] li').filter({ hasText: 'Sample Book' }).click();
  const guide = page.getByRole('dialog', { name: 'Reader guide' });
  await expect(guide).toContainText('Tap Contents & notes to open the side menu');
  const contents = page.getByRole('button', { name: 'Contents & notes' });
  await expect.poll(async () => {
    const button = await contents.boundingBox();
    const ring = await page.locator('iqra-reader-guide .spotlight').boundingBox();
    return !!button && !!ring && Math.abs(button.x - ring.x) < 1 && Math.abs(button.y - ring.y) < 1;
  }).toBe(true);
  await contents.click();
  await expect(page.getByRole('tab', { name: 'Notes', exact: true })).toBeVisible();
});

test('Reading Mode turns past an image-only cover and blank PDF pages', async ({ context }) => {
  const page = await openDevice(context);
  await page.setViewportSize({ width: 390, height: 844 });
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0QkAAAAASUVORK5CYII=', 'base64',
  ));
  pdf.addPage().drawImage(image, { x: 40, y: 400, width: 240, height: 240 });
  pdf.addPage().drawText('First text page', { x: 40, y: 700 });
  pdf.addPage();
  pdf.addPage().drawText('Second text page', { x: 40, y: 700 });
  pdf.addPage();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Blank Pages.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('tab', { name: /To read/ }).click();
  await page.locator('[data-grid="main"] li').filter({ hasText: 'Blank Pages' }).click();
  await expect(label(page)).toContainText('p. 1 / 5');
  await showToolbar(page);
  await page.getByRole('button', { name: 'Reading mode' }).click();

  const reader = page.locator('iqra-reflow-view');
  const previous = reader.getByRole('button', { name: 'Previous page' });
  const next = reader.getByRole('button', { name: 'Next page' });
  const empty = reader.getByText('This page has no selectable text.');
  await expect(empty).toBeVisible();
  await expect(previous).toHaveCount(0);
  await expect(next).toBeVisible();
  await next.click();
  await expect(reader.getByText('First text page')).toBeVisible();
  await next.click();
  await expect(label(page)).toContainText('p. 3 / 5');
  await expect(empty).toBeVisible();
  await next.click();
  await expect(reader.getByText('Second text page')).toBeVisible();
  await next.click();
  await expect(label(page)).toContainText('p. 5 / 5');
  await expect(empty).toBeVisible();
  await expect(next).toHaveCount(0);
  await previous.click();
  await previous.click();
  await expect(label(page)).toContainText('p. 3 / 5');
  await expect(empty).toBeVisible();
  await previous.click();
  await expect(reader.getByText('First text page')).toBeVisible();
  await previous.click();
  await expect(empty).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(reader.getByText('First text page')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(empty).toBeVisible();

  await showToolbar(page);
  await page.getByRole('button', { name: 'Reading settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Reading settings' });
  const rtl = settings.getByRole('radio', { name: 'Right to left' });
  await rtl.click();
  await expect(rtl).toHaveAttribute('aria-checked', 'true');
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await next.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(reader.getByText('First text page')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(empty).toBeVisible();
  await reader.getByRole('button', { name: 'Show page' }).click();
  await expect(page.locator('iqra-pager [data-slot="cur"] canvas')).toBeVisible();
  await expect(label(page)).toContainText('p. 1 / 5');
});

/** Pages forward with the arrow key, one turn at a time (a key pressed during the 220 ms slide is ignored). */
async function readTo(page: Page, from: number, to: number): Promise<void> {
  for (let p = from + 1; p <= to; p++) {
    await page.keyboard.press('ArrowRight');
    await expectPage(page, p);
  }
}

/**
 * Runs a full sync pass. syncNow() shares a pass that is already running (the one at startup, or a debounced
 * one), and that pass may have read Drive or the local database before the caller's latest change, so a second
 * call is what guarantees a pass that started after it.
 */
async function sync(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const engine = (window as unknown as E2eWindow).__iqraSync;
    await engine.syncNow();
    await engine.syncNow();
  });
}

/** Opens the side drawer from the toolbar: Contents & notes, or Search. */
async function openPanel(page: Page, name: 'Contents' | 'Search'): Promise<void> {
  await showToolbar(page);
  await page.getByRole('button', { name: name === 'Contents' ? 'Contents & notes' : 'Search', exact: true }).click();
  await expect(page.locator('iqra-drawer .panel.open')).toBeVisible();
}

test.describe('reader', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext();
    page = await openDevice(context);
  });

  test.afterEach(async () => {
    await context.close();
  });

  test('opens and paints the page', async () => {
    await openBook(page);
    await expect(page.locator('.r-top .chapter')).toContainText('Chapter 1');
    // Text on a mostly empty page covers well under 1 % of the canvas, so compare against the paper colour instead.
    await expect
      .poll(() =>
        page.locator('canvas').evaluateAll((canvases) =>
          Math.max(
            0,
            ...(canvases as HTMLCanvasElement[]).map((c) => {
              const ctx = c.getContext('2d');
              if (!ctx || c.width === 0) return 0;
              const d = ctx.getImageData(0, 0, c.width, c.height).data;
              const [r, g, b] = [d[0], d[1], d[2]];
              let inked = 0;
              for (let i = 0; i < d.length; i += 4) {
                if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) > 60) inked++;
              }
              return inked / (d.length / 4);
            }),
          ),
        ),
      )
      .toBeGreaterThan(0.001);
  });

  test('turns pages with the keyboard and a mouse swipe', async () => {
    await openBook(page);
    await page.keyboard.press('ArrowRight');
    await expectPage(page, 2);
    await page.keyboard.press('ArrowLeft');
    await expectPage(page, 1);

    // Dragging left more than a quarter of the width commits the next page.
    const box = (await page.locator('main.stage').boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, y, { steps: 8 });
    await page.mouse.up();
    await expectPage(page, 2);
  });

  test('the header and toolbar stay visible when the page is tapped; there is no bottom bar or slider', async () => {
    await openBook(page);
    const box = (await page.locator('main.stage').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(450);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.r-top')).toBeVisible();
    await expect(page.getByRole('toolbar', { name: 'Reader tools' })).toBeVisible();
    await expect(page.locator('.r-bottom, input[type="range"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Contents & notes' })).toBeVisible();
  });

  test('realistic PDF turns fold the paper without moving the viewport', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openBook(page);
    await showToolbar(page);
    await page.getByRole('button', { name: 'Reading settings' }).click();
    const sheet = page.getByRole('dialog', { name: 'Reading settings' });
    const curl = sheet.getByRole('radio', { name: 'Realistic turn' });
    await curl.click();
    await expect(curl).toHaveAttribute('aria-checked', 'true');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    const track = page.locator('iqra-pager .track');
    const paper = track.locator('.slot[data-slot="cur"] .crop-frame');
    await expect(paper.locator('canvas')).toBeVisible();
    const box = (await paper.boundingBox())!;
    const x = box.x + box.width - 8;
    const y = box.y + box.height / 2;
    const stationary = await track.evaluate((element) => getComputedStyle(element).transform);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 130, y - 35, { steps: 6 });
    await expect(paper).toHaveCSS('clip-path', /polygon/);
    await expect(track.locator('.fold-back')).toBeVisible();
    await expect(track).toHaveCSS('transform', stationary);
    await expect(paper).toHaveCSS('transform', 'none');
    await expect(track.locator('.slot[data-slot="next"]')).toHaveCSS('clip-path', /inset/);
    await page.mouse.up();
    await expectPage(page, 2);
  });

  test('the toolbar is a horizontal strip centred at the bottom, with zoom in it and no right-edge bar or zoom pair', async () => {
    await openBook(page);
    await showToolbar(page);
    const bar = page.getByRole('toolbar', { name: 'Reader tools' });
    await expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
    await expect(bar).not.toHaveClass(/away/);
    await expect(page.getByRole('button', { name: 'Progress mode' })).toHaveCount(0);
    await expect(page.locator('.zoompair')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zoom out' })).toBeVisible();
    const box = (await bar.boundingBox())!;
    const first = (await page.getByRole('button', { name: 'Contents & notes' }).boundingBox())!;
    const last = (await page.getByRole('button', { name: 'Full screen' }).boundingBox())!;
    const stage = (await page.locator('main.stage').boundingBox())!;
    const view = page.viewportSize()!;
    // Centred horizontally, hugging the bottom, in one row, and the page uses the full width.
    await expect.poll(async () => Math.round(((await bar.boundingBox())!.y + (await bar.boundingBox())!.height))).toBeGreaterThan(view.height - 24);
    expect(Math.abs(first.x + (last.x + last.width - first.x) / 2 - view.width / 2)).toBeLessThan(12);
    expect(Math.abs(first.y - last.y)).toBeLessThan(2);
    expect(box.y).toBeGreaterThan(view.height / 2);
    expect(stage.x).toBeCloseTo(0, 0);
    expect(stage.x + stage.width).toBeCloseTo(view.width, 0);
    // Zoom lives in the bar.
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Reading settings' }).click();
    await expect(page.locator('iqra-pager .viewport')).toHaveClass(/zoomed/);
    await expect(page.locator('iqra-reading-settings-sheet .stepper')).toHaveCount(0);
    await expect(page.locator('iqra-reading-settings-sheet #rs-view')).toHaveCount(0);
  });

  test('the toolbar hides 3 s after the mouse leaves the bottom edge and a mouse near the edge brings it back', async () => {
    await openBook(page);
    const bar = page.getByRole('toolbar', { name: 'Reader tools' });
    await showToolbar(page);
    await expect(bar).not.toHaveClass(/away/);
    await page.waitForTimeout(3500);
    await expect(bar).not.toHaveClass(/away/);
    await page.mouse.move(400, 200);
    await page.waitForTimeout(2000);
    await expect(bar).not.toHaveClass(/away/);
    await expect(bar).toHaveClass(/away/, { timeout: 3000 });
    // The header stays.
    await expect(page.locator('.r-top')).toBeVisible();
    await showToolbar(page);
    await expect(bar).not.toHaveClass(/away/);
  });

  test('the toolbar stays while a button has keyboard focus, but not the focus a click leaves', async () => {
    await openBook(page);
    const bar = page.getByRole('toolbar', { name: 'Reader tools' });
    // A modifier key press makes the next focus a keyboard focus (:focus-visible), as Tab would.
    await page.keyboard.press('Shift');
    await page.getByRole('button', { name: 'Search', exact: true }).focus();
    await page.waitForTimeout(3600);
    await expect(bar).not.toHaveClass(/away/);
    await page.getByRole('button', { name: 'Search', exact: true }).blur();
    await expect(bar).toHaveClass(/away/, { timeout: 5000 });
    await showToolbar(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.mouse.move(400, 200);
    await expect(bar).toHaveClass(/away/, { timeout: 6000 });
  });

  test('touch: a tap on the page shows the toolbar, it hides after 3 s, and nothing scrolls sideways at 390 px', async ({ browser }) => {
    const touch = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 780 } });
    try {
      const tp = await openDevice(touch);
      await addBook(tp);
      await bookCard(tp).tap();
      await expectPage(tp, 1);
      const bar = tp.getByRole('toolbar', { name: 'Reader tools' });
      await expect(bar).toHaveClass(/away/, { timeout: 5000 });
      const stage = (await tp.locator('main.stage').boundingBox())!;
      await tp.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height * 0.7);
      await expect(bar).not.toHaveClass(/away/);
      await expect(bar).toHaveClass(/away/, { timeout: 5000 });
      expect(await tp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } finally {
      await touch.close();
    }
  });

  test('touch, zoomed in: a drag in the page pans it; past a side edge on screen it turns the page and keeps the zoom', async ({ browser }) => {
    const touch = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 780 } });
    try {
      const tp = await openDevice(touch);
      await addBook(tp);
      await bookCard(tp).tap();
      await expectPage(tp, 1);
      const stage = (await tp.locator('main.stage').boundingBox())!;
      await tp.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height * 0.7);
      await tp.getByRole('button', { name: 'Zoom in' }).click();
      await tp.getByRole('button', { name: 'Zoom in' }).click();
      await expect(tp.locator('iqra-pager .viewport')).toHaveClass(/zoomed/);
      const pan = tp.locator('iqra-pager .pan');
      await expect.poll(() => pan.evaluate((p) => p.scrollWidth > p.clientWidth + 20)).toBe(true);
      const cdp = await touch.newCDPSession(tp);
      const swipe = async (fromX: number, toX: number) => {
        const y = stage.y + stage.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y }] });
        for (let i = 1; i <= 8; i++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fromX + ((toX - fromX) * i) / 8, y }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      // Away from the edges the drag pans the page and never turns it.
      await pan.evaluate((p) => (p.scrollLeft = (p.scrollWidth - p.clientWidth) / 2));
      const before = await pan.evaluate((p) => p.scrollLeft);
      await swipe(300, 120);
      await expect.poll(() => pan.evaluate((p) => p.scrollLeft)).toBeGreaterThan(before + 50);
      await expectPage(tp, 1);
      // At the right edge, pulling on turns to the next page, which opens at its top left, still zoomed.
      // The zoom may still be settling: keep scrolling to the right edge until the browser leaves that drag to the pager.
      await expect.poll(() => pan.evaluate((p) => {
        p.scrollLeft = p.scrollWidth;
        return getComputedStyle(p).touchAction;
      })).toBe('pan-left pan-y');
      await swipe(300, 80);
      await expectPage(tp, 2);
      await expect(tp.locator('iqra-pager .viewport')).toHaveClass(/zoomed/);
      await expect.poll(() => pan.evaluate((p) => [p.scrollLeft, p.scrollTop])).toEqual([0, 0]);
      // At the left edge, pulling back returns to page 1, at its bottom right.
      await expect.poll(() => pan.evaluate((p) => getComputedStyle(p).touchAction)).toBe('pan-right pan-y');
      await swipe(80, 300);
      await expectPage(tp, 1);
      await expect.poll(() => pan.evaluate((p) => p.scrollLeft + p.clientWidth >= p.scrollWidth - 1)).toBe(true);
    } finally {
      await touch.close();
    }
  });

  test('touch, zoomed in with realistic turns: pulling past a side edge zooms out and the same drag curls the page', async ({ browser }) => {
    const touch = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 780 } });
    try {
      const tp = await openDevice(touch);
      await addBook(tp);
      await bookCard(tp).tap();
      await expectPage(tp, 1);
      const stage = (await tp.locator('main.stage').boundingBox())!;
      await tp.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height * 0.7);
      await tp.getByRole('button', { name: 'Reading settings' }).click();
      const sheet = tp.getByRole('dialog', { name: 'Reading settings' });
      await sheet.getByRole('radio', { name: 'Realistic turn' }).click();
      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(sheet).toBeHidden();
      await tp.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height * 0.7);
      await tp.getByRole('button', { name: 'Zoom in' }).click();
      await tp.getByRole('button', { name: 'Zoom in' }).click();
      const pan = tp.locator('iqra-pager .pan');
      await expect.poll(() => pan.evaluate((p) => p.scrollWidth > p.clientWidth + 20)).toBe(true);
      // The zoom may still be settling: keep scrolling to the right edge until the browser leaves that drag to the pager.
      await expect.poll(() => pan.evaluate((p) => {
        p.scrollLeft = p.scrollWidth;
        return getComputedStyle(p).touchAction;
      })).toBe('pan-left pan-y');
      const cdp = await touch.newCDPSession(tp);
      const y = stage.y + stage.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 340, y }] });
      // A steady finger: the page zooms out gently (about half a second), then the rest of the drag curls the sheet.
      for (let i = 1; i <= 20; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 340 - i * 15, y }] });
        await tp.waitForTimeout(40);
      }
      await expect(tp.locator('iqra-pager .viewport')).not.toHaveClass(/zoomed/);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expectPage(tp, 2);
    } finally {
      await touch.close();
    }
  });

  test('the drawer opens below the header and Escape closes it', async () => {
    await openBook(page);
    await openPanel(page, 'Contents');
    const header = (await page.locator('.r-top').boundingBox())!;
    const view = page.viewportSize()!;
    // The panel slides in over 220 ms; measure where it comes to rest: the left edge on a wide screen.
    await expect
      .poll(async () => {
        const b = (await page.locator('iqra-drawer .panel').boundingBox())!;
        return Math.round(b.x);
      })
      .toBe(0);
    expect(view.width).toBeGreaterThanOrEqual(900);
    const drawer = (await page.locator('iqra-drawer .panel').boundingBox())!;
    expect(drawer.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
    await page.keyboard.press('Escape');
    await expect(page.locator('iqra-drawer .panel.open')).toHaveCount(0);
  });

  test('keyboard: B bookmarks, G goes to a page, / opens search, ? lists the shortcuts, R switches the reading mode', async () => {
    await openBook(page);
    await page.keyboard.press('b');
    await expect(page.getByRole('button', { name: 'Remove bookmark' })).toBeVisible();
    await expect(page.locator('.toast')).toContainText('Bookmarked');
    await page.keyboard.press('b');
    await expect(page.getByRole('button', { name: 'Bookmark this page' })).toBeVisible();

    await page.keyboard.press('g');
    const field = page.getByRole('spinbutton', { name: 'Go to page' });
    await expect(field).toBeFocused();
    await field.fill('9');
    await page.keyboard.press('Enter');
    await expectPage(page, 9);
    await page.keyboard.press('Alt+ArrowLeft');
    await expectPage(page, 1);

    await page.keyboard.press('/');
    await expect(page.getByRole('searchbox')).toBeFocused();
    // Typing a shortcut letter into the field types it.
    await page.keyboard.type('bar');
    await expect(page.getByRole('searchbox')).toHaveValue('bar');
    await expect(page.getByRole('button', { name: 'Remove bookmark' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('iqra-drawer .panel.open')).toHaveCount(0);

    await page.keyboard.press('r');
    await expect(page.locator('iqra-reflow-view')).toBeVisible();
    await page.keyboard.press('r');
    await expect(page.locator('iqra-pager')).toBeVisible();

    await page.keyboard.press('?');
    const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(help).toBeVisible();
    await expect(help).toContainText('Bookmark this page');
  });

  test('progress mode: the reading settings switch to marked mode, Mark page read then works, and the mark survives switching back', async () => {
    await openBook(page);
    const mark = page.locator('button[data-tool="mark"]');
    await expect(mark).toHaveAttribute('aria-disabled', 'true');
    const setMode = async (name: string) => {
      await showToolbar(page);
      await page.getByRole('button', { name: 'Reading settings' }).click();
      await page.getByRole('button', { name: 'Advanced settings' }).click();
      await page.getByRole('radio', { name }).click();
      await page.getByRole('button', { name: 'Close' }).click();
    };
    await setMode('Pages I mark as read');
    await expect(page.locator('.toast')).toContainText('Now tracking by marked pages');
    await expect(mark).not.toHaveAttribute('aria-disabled', 'true');
    await showToolbar(page);
    await mark.click();
    await expect(mark).toHaveAttribute('aria-pressed', 'true');

    await setMode('Last page reached');
    await expect(mark).toHaveAttribute('aria-disabled', 'true');
    await setMode('Pages I mark as read');
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
  });

  test('hovering an icon button shows its label and shortcut after a short delay', async () => {
    await openBook(page);
    await showToolbar(page);
    await page.getByRole('button', { name: 'Bookmark this page' }).hover();
    const tip = page.getByRole('tooltip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Bookmark this page');
    await expect(tip).toContainText('B');
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
  });

  test('scrolling mode updates the page label while scrolling', async () => {
    await openBook(page);
    await showToolbar(page);
    await page.getByRole('button', { name: 'Reading settings' }).click();
    await page.getByRole('radio', { name: 'Scroll vertically' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('iqra-scroller')).toBeVisible();

    const box = (await page.locator('main.stage').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 2500);
        const text = (await label(page).textContent()) ?? '';
        return Number(/p\.\s*(\d+)\s*\//.exec(text)?.[1] ?? 0);
      }, { intervals: [150] })
      .toBeGreaterThan(5);
  });

  test('contents jump records history: Back and Alt+ArrowRight', async () => {
    await openBook(page);
    await openPanel(page, 'Contents');
    // The real PDF outline: three chapters.
    const rows = page.locator('.row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Chapter 1');
    await rows.filter({ hasText: 'Chapter 3' }).click();
    await expectPage(page, 9);

    const back = page.getByRole('button', { name: 'Back', exact: true });
    await expect(back).toBeEnabled();
    await back.click();
    await expectPage(page, 1);
    await page.keyboard.press('Alt+ArrowRight');
    await expectPage(page, 9);
  });

  test('reader drawer keeps Notes controls in two rails on a narrow screen', async () => {
    await openBook(page);
    await page.setViewportSize({ width: 320, height: 780 });
    await openPanel(page, 'Contents');
    await page.locator('iqra-drawer .tabs').getByRole('tab', { name: 'Notes', exact: true }).click();
    const notes = page.locator('iqra-notes-tab');
    for (const selector of ['.actions', '.chips']) {
      const rail = notes.locator(selector);
      await expect(rail).toHaveCSS('flex-wrap', 'nowrap');
      await expect(rail).toHaveCSS('overflow-x', 'auto');
      await expect(rail).toHaveCSS('scrollbar-width', 'none');
    }
    await notes.getByRole('button', { name: 'Areas', exact: true }).click();
    await expect(notes.getByRole('button', { name: 'Areas', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a finished book returns to page one after confirming a reread', async () => {
    await openBook(page);
    await label(page).click();
    const goTo = page.getByRole('spinbutton', { name: 'Go to page' });
    await goTo.fill('12');
    await goTo.press('Enter');
    await expectPage(page, 12);
    await page.getByRole('link', { name: 'Back to library' }).click();
    // Closing a finished book offers its subject once; skip it.
    const subject = page.getByRole('dialog', { name: 'What genre is this book?' });
    await subject.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(subject).toBeHidden();
    const celebration = page.getByRole('dialog').filter({ has: page.getByTestId('badge-celebration') });
    await expect(celebration).toContainText('Journey Begins');
    await celebration.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('tab', { name: 'Finished' }).click();
    await bookCard(page).getByRole('button', { name: 'Book actions: Outline Book' }).click();
    await page.getByRole('button', { name: 'Edit book info' }).click();
    const details = page.getByRole('dialog');
    await details.getByRole('button', { name: 'Reading', exact: true }).click();
    await details.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(details.getByRole('heading', { name: 'Reset reading progress?' })).toBeVisible();
    await details.getByRole('button', { name: 'Reset progress' }).click();
    await expect(details).toBeHidden();
    await page.getByRole('tab', { name: /^Reading\b/ }).click();
    await bookCard(page).locator('button.book').click();
    await expectPage(page, 1);
  });

  test('contents: summary badges say Add summary with no text, and writing one fills the badge', async () => {
    await openBook(page);
    await openPanel(page, 'Contents');
    const drawer = page.locator('iqra-drawer');
    await expect(drawer.getByText('+ Summary')).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: 'Write a summary' })).toBeVisible();
    const badges = drawer.getByRole('button', { name: 'Add summary' });
    await expect(badges).toHaveCount(3);
    await badges.nth(1).click();
    const dialog = page.getByRole('dialog', { name: /Summary/ });
    await dialog.getByRole('textbox', { name: 'Summary' }).fill('Second chapter in brief');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await openPanel(page, 'Contents');
    await expect(drawer.getByRole('button', { name: 'Summary written' })).toHaveCount(1);
    await expect(drawer.getByRole('button', { name: 'Add summary' })).toHaveCount(2);
  });

  test('search finds a page and tapping the hit jumps there', async () => {
    await openBook(page);
    await openPanel(page, 'Search');
    await page.getByRole('searchbox').fill('page 9');
    const hit = page.locator('.hit').filter({ hasText: 'p. 9' });
    await expect(hit).toHaveCount(1);
    await hit.click();
    await expectPage(page, 9);
  });

  test('reading mode shows the text and toggles back to the page', async () => {
    await openBook(page);
    await openPanel(page, 'Contents');
    await page.locator('.row').filter({ hasText: 'Chapter 3' }).click();
    await expectPage(page, 9);

    await showToolbar(page);
    await page.getByRole('button', { name: 'Reading mode' }).click();
    await expect(page.locator('iqra-reflow-view p').filter({ hasText: 'Chapter 3, page 9' })).toBeVisible();
    await showToolbar(page);
    await page.getByRole('button', { name: 'Page view' }).click();
    await expect(page.locator('iqra-pager')).toBeVisible();
    await expectPage(page, 9);
  });

  test('the page survives a reload', async () => {
    await openBook(page);
    await readTo(page, 1, 7);
    // Saved 800 ms after the last change.
    await page.waitForTimeout(1200);

    await page.reload();
    await expectPage(page, 7);

    // Leaving and reopening lands in the same place.
    await page.getByRole('link', { name: 'Back to library' }).click();
    await page.getByRole('tab', { name: /Reading/ }).click();
    await bookCard(page).click();
    await expectPage(page, 7);
  });

  test('a book whose stored file is not a PDF shows the error with Retry and Back', async () => {
    await addBook(page);
    // Replace the stored blob with junk, as a damaged download would be.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('iqra');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('bookFiles', 'readwrite');
            const store = tx.objectStore('bookFiles');
            const cursor = store.openCursor();
            cursor.onsuccess = () => {
              const c = cursor.result;
              if (!c) return;
              c.update({ ...c.value, blob: new Blob(['not a pdf']) });
            };
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await bookCard(page).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('This book couldn’t be opened.');
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(alert.getByRole('link', { name: 'Back to library' })).toBeVisible();
    await alert.getByRole('link', { name: 'Back to library' }).click();
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  });
});

/** Selects the whole text of the first span of the current page's text layer, as a long-press or drag would. */
async function selectFirstSpan(page: Page): Promise<void> {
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
}

function selectionToolbar(page: Page): Locator {
  return page.getByRole('toolbar', { name: 'Highlight' });
}

/** Selects the first span and saves it with the given highlight color. */
async function highlightFirstSpan(page: Page, color: 'Yellow' | 'Green' | 'Blue' | 'Pink'): Promise<void> {
  await selectFirstSpan(page);
  await selectionToolbar(page).getByRole('button', { name: color }).click();
  await expect(highlightMarks(page)).not.toHaveCount(0);
}

/** The rects the highlight layer draws, one element per rect. */
function highlightMarks(page: Page): Locator {
  return page.locator('iqra-highlight-layer [data-id]');
}

test.describe('annotations', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext();
    page = await openDevice(context);
    await openBook(page);
  });

  test.afterEach(async () => {
    await context.close();
  });

  test('text layer: selecting text shows the toolbar', async () => {
    await selectFirstSpan(page);
    const bar = selectionToolbar(page);
    await expect(bar).toBeVisible();
    for (const name of ['Yellow', 'Green', 'Blue', 'Pink', 'Note', 'Copy']) {
      await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
    }
  });

  test('text layer: dragging the mouse across text selects it', async () => {
    const box = (await page.locator('[data-slot="cur"] .text-layer span[data-item]').first().boundingBox())!;
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(selectionToolbar(page)).toBeVisible();
  });

  test('text layer: clicking blank paper dismisses the selection without leaving the page', async () => {
    await selectFirstSpan(page);
    await expect(selectionToolbar(page)).toBeVisible();
    const blank = await page.locator('[data-slot="cur"] .text-layer').evaluate((layer) => {
      const box = layer.getBoundingClientRect();
      for (let y = box.top + 8; y < Math.min(box.bottom, innerHeight) - 8; y += 24) {
        for (let x = box.left + 8; x < Math.min(box.right, innerWidth) - 8; x += 24) {
          if (document.elementFromPoint(x, y) === layer) return { x, y };
        }
      }
      throw new Error('No blank paper is visible');
    });
    await page.mouse.click(blank.x, blank.y);
    await expect(selectionToolbar(page)).toBeHidden();
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('');
    await expectPage(page, 1);
  });

  test('highlight: picking green saves, survives reload, and is drawn', async () => {
    await highlightFirstSpan(page, 'Green');
    await expect(highlightMarks(page).first()).toHaveAttribute('style', /--hl-green/);

    await page.reload();
    await expectPage(page, 1);
    await expect(highlightMarks(page).first()).toHaveAttribute('style', /--hl-green/);
  });

  test('a partial-word highlight aligns with the selected glyphs', async () => {
    const span = page.locator('[data-slot="cur"] .text-layer span[data-item]').first();
    const selected = await span.evaluate((el) => {
      const range = document.createRange();
      range.setStart(el.firstChild!, 1);
      range.setEnd(el.firstChild!, 6);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      return range.getBoundingClientRect().toJSON() as { left: number; right: number };
    });
    await selectionToolbar(page).getByRole('button', { name: 'Green' }).click();
    const mark = highlightMarks(page).first();
    await expect(mark).toBeVisible();
    const box = (await mark.boundingBox())!;
    expect(Math.abs(box.x - selected.left)).toBeLessThan(1);
    expect(Math.abs(box.x + box.width - selected.right)).toBeLessThan(1);
  });

  test('highlight: Undo from the toast removes it', async () => {
    await highlightFirstSpan(page, 'Yellow');
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(highlightMarks(page)).toHaveCount(0);
  });

  test('note: tapping a highlight opens its note sheet and saving adds a note button', async () => {
    await highlightFirstSpan(page, 'Blue');
    const marker = page.getByRole('button', { name: 'Open note', exact: true });
    await expect(marker).toHaveCount(0);

    const box = (await highlightMarks(page).first().boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Note' }).fill('remember the opening');
    // The body saves 400 ms after typing stops; the dot appears once it has.
    await expect(marker).toHaveCount(1);

    await page.reload();
    await expectPage(page, 1);
    await expect(marker).toHaveCount(1);
  });

  test('area: drag a rectangle, pick a color, it is drawn; Esc cancels the tool', async () => {
    const tool = page.getByRole('button', { name: 'Highlight an area' });
    await tool.click();
    await expect(tool).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(tool).toHaveAttribute('aria-pressed', 'false');

    await tool.click();
    const canvas = (await page.locator('[data-slot="cur"] canvas').boundingBox())!;
    await page.mouse.move(canvas.x + canvas.width * 0.2, canvas.y + canvas.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(canvas.x + canvas.width * 0.6, canvas.y + canvas.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await selectionToolbar(page).getByRole('button', { name: 'Pink' }).click();
    await expect(highlightMarks(page)).toHaveCount(1);
    await expect(highlightMarks(page).first()).toHaveAttribute('style', /--hl-pink/);
  });

  test('selection toolbar sits just below the selected text', async () => {
    await selectFirstSpan(page);
    const bar = selectionToolbar(page);
    await expect(bar).toBeVisible();
    const sel = await page.evaluate(() => {
      const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
      return { bottom: r.bottom, top: r.top };
    });
    const box = (await bar.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(sel.bottom + 4);
    expect(box.y).toBeLessThanOrEqual(sel.bottom + 14);
  });

  test('right-click opens the page menu inside the window; Add side note writes a note on the page', async () => {
    const view = page.viewportSize()!;
    // Near the bottom-right corner of the page area, so the menu has to be pulled back inside the window.
    await page.mouse.click(view.width - 70, view.height - 12, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Page actions' });
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
    await menu.getByRole('menuitem', { name: 'Add side note on p. 1' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Side note' }).fill('a side thought');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await openPanel(page, 'Contents');
    await page.getByRole('tab', { name: 'Notes' }).click();
    await expect(page.locator('iqra-drawer')).toContainText('a side thought');
  });

  test('right-click on selected text offers the colours, and Escape closes the menu', async () => {
    await selectFirstSpan(page);
    const span = (await page.locator('[data-slot="cur"] .text-layer span[data-item]').first().boundingBox())!;
    await page.mouse.click(span.x + 4, span.y + span.height / 2, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Page actions' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Green' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });

  test('right-click on the header leaves the browser menu alone', async () => {
    const prevented = await page.evaluate(() => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      document.querySelector('.r-top')!.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(prevented).toBe(false);
  });

  test('undo and redo: Ctrl+Z removes a just-made highlight and Ctrl+Shift+Z brings it back', async () => {
    await highlightFirstSpan(page, 'Green');
    await page.keyboard.press('Control+z');
    await expect(highlightMarks(page)).toHaveCount(0);
    await expect(page.locator('.toast')).toContainText('Undid highlight');
    await page.keyboard.press('Control+Shift+z');
    await expect(highlightMarks(page).first()).toHaveAttribute('style', /--hl-green/);
  });

  test('area tool: a chip says it is on, right-click cancels it and removes the chip', async () => {
    const tool = page.getByRole('button', { name: 'Highlight an area' });
    await tool.click();
    await expect(page.getByRole('status').filter({ hasText: 'Area highlight on' })).toBeVisible();
    const canvas = (await page.locator('[data-slot="cur"] canvas').boundingBox())!;
    await page.mouse.click(canvas.x + 40, canvas.y + 40, { button: 'right' });
    await expect(tool).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('menu', { name: 'Page actions' })).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Area highlight on' })).toBeHidden();
  });

  test('bookmark: toggling lists it in the Bookmarks tab and tapping it jumps', async () => {
    await page.getByRole('button', { name: 'Bookmark this page' }).click();
    await expect(page.getByRole('button', { name: 'Remove bookmark' })).toBeVisible();
    await readTo(page, 1, 3);

    await openPanel(page, 'Contents');
    await page.getByRole('tab', { name: 'Bookmarks' }).click();
    const row = page.locator('.row.bm');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('p. 1');
    await row.click();
    await expectPage(page, 1);
  });

  test('reading mode: the saved highlight shows as a mark', async () => {
    await highlightFirstSpan(page, 'Green');
    await showToolbar(page);
    await page.getByRole('button', { name: 'Reading mode' }).click();
    await expect(page.locator('iqra-reflow-view mark.hl-green')).toHaveCount(1);
  });

  test('notes hub: search finds the note and tapping it opens the book at the page with the flash', async () => {
    await readTo(page, 1, 2);
    await selectFirstSpan(page);
    await selectionToolbar(page).getByRole('button', { name: 'Note', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Note' }).fill('zebra crossing');
    const marker = page.getByRole('button', { name: 'Open note', exact: true });
    await expect(marker).toHaveCount(1);
    const underline = page.locator('iqra-highlight-layer .underline').first();
    expect(await underline.evaluate((mark) => {
      const line = getComputedStyle(mark, '::after');
      return parseFloat(line.top) > mark.getBoundingClientRect().height && line.height === '1px';
    })).toBe(true);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await marker.click();
    await expect(dialog.getByRole('textbox', { name: 'Note' })).toHaveValue('zebra crossing');
    await dialog.getByRole('button', { name: 'Close' }).click();

    await page.goto('/notes');
    await page.getByRole('searchbox').fill('zebra');
    const row = page.locator('iqra-notes-page .card').filter({ hasText: 'zebra crossing' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: 'Open in book' }).click();
    await expectPage(page, 2);
    await expect(page.locator('iqra-highlight-layer .flash').first()).toBeVisible();
  });

  test('notes hub: after opening at an annotation, a reload or Back keeps the reader\'s own page', async () => {
    await readTo(page, 1, 2);
    await selectFirstSpan(page);
    await selectionToolbar(page).getByRole('button', { name: 'Note', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Note' }).fill('keep my place');
    const marker = page.getByRole('button', { name: 'Open note', exact: true });
    await expect(marker).toHaveCount(1);
    const header = (await dialog.locator('.head').boundingBox())!;
    const x = header.x + header.width / 2;
    const y = header.y + header.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 4 });
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect.poll(async () => (await dialog.locator('.head').boundingBox())!.y).toBeCloseTo(header.y, 0);
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 95 }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(dialog).toBeHidden();
    const glyph = (await marker.locator('svg').boundingBox())!;
    const underline = (await page.locator('iqra-highlight-layer .underline').first().boundingBox())!;
    expect(glyph.width).toBeCloseTo(10, 0);
    expect(glyph.height).toBeCloseTo(10, 0);
    expect(underline.y - (glyph.y + glyph.height)).toBeCloseTo(1, 0);
    expect(glyph.x + glyph.width / 2).toBeCloseTo(underline.x + underline.width / 2, 0);
    await marker.hover();
    await expect(page.getByRole('tooltip')).toHaveText('keep my place');

    await page.goto('/notes');
    await page.getByRole('searchbox').fill('keep my place');
    await page.locator('iqra-notes-page .card').filter({ hasText: 'keep my place' }).getByRole('button', { name: 'Open in book' }).click();
    await expectPage(page, 2);
    // The open-at-annotation parameters are consumed and removed from the address.
    await expect(page).not.toHaveURL(/[?&](page|a)=/);

    // Read on, leave (which saves the place), and come back through history and through a reload.
    await readTo(page, 2, 4);
    // The back arrow steps back to the page the book was opened from (the Notes hub), not always to the Library.
    await page.getByRole('link', { name: 'Back to library' }).click();
    await expect(page.getByRole('searchbox')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/notes');
    await page.goForward();
    await expectPage(page, 4);
    await page.reload();
    await expectPage(page, 4);
  });
});

async function useScrolling(page: Page): Promise<void> {
  await showToolbar(page);
  await page.getByRole('button', { name: 'Reading settings' }).click();
  await page.getByRole('radio', { name: 'Scroll vertically' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('iqra-scroller')).toBeVisible();
}

test.describe('reader geometry', () => {
  let context: BrowserContext;
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    context = await browser.newContext({ viewport: { width: 1280, height: 600 } });
    page = await openDevice(context);
  });

  test.afterEach(async () => {
    await context.close();
  });

  test('swipe mode: a page taller than the window scrolls so its bottom is reachable', async () => {
    await page.locator('input[type="file"]').setInputFiles([SAMPLE]);
    await page.getByRole('tab', { name: /To read/ }).click();
    await page.locator('[data-grid="main"] li').filter({ hasText: 'Sample Book' }).click();
    await expect(page.locator('.r-top .pg')).toContainText('p. 1 / 5');

    const slot = page.locator('[data-slot="cur"]');
    const canvas = slot.locator('canvas');
    await expect(canvas).toBeVisible();
    const sizes = await slot.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);

    // The lower edge starts below the fold, and the mouse wheel brings it into view above the window bottom.
    const edgeBefore = (await canvas.boundingBox())!;
    const slotBox = (await slot.boundingBox())!;
    expect(edgeBefore.y + edgeBefore.height).toBeGreaterThan(slotBox.y + slotBox.height);
    await page.mouse.move(slotBox.x + slotBox.width / 2, slotBox.y + slotBox.height / 2);
    await page.mouse.wheel(0, 5000);
    await expect.poll(() => slot.evaluate((el) => el.scrollTop >= el.scrollHeight - el.clientHeight - 1)).toBe(true);
    // The page height is fractional (1813.33 px) and scrollTop is not, so the edge may sit up to a pixel or two low.
    const edge = (await canvas.boundingBox())!;
    expect(edge.y + edge.height).toBeLessThanOrEqual(slotBox.y + slotBox.height + 2);
    expect(edge.y + edge.height).toBeGreaterThan(slotBox.y + slotBox.height - 4);

    // Turning the page puts the new page back at its top.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.r-top .pg')).toContainText('p. 2 / 5');
    await expect.poll(() => page.locator('[data-slot="cur"]').evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('scroll mode: the place survives reopening without drifting', async () => {
    await openBook(page);
    await useScrolling(page);
    const viewport = page.locator('iqra-scroller .viewport');
    const box = (await viewport.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // Page 3 starts near 2 x (page height + gap); scroll into the middle of it.
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 700);
        const text = (await label(page).textContent()) ?? '';
        return Number(/p\.\s*(\d+)\s*\//.exec(text)?.[1] ?? 0);
      })
      .toBeGreaterThanOrEqual(3);
    const pageEl = page.locator('iqra-scroller .page[data-page="3"]');
    const h = (await pageEl.boundingBox())!.height;
    for (let i = 0; i < 20; i++) {
      const b = (await pageEl.boundingBox())!;
      const middle = b.y + h / 2;
      const line = (await page.locator('.r-top').boundingBox())!;
      const delta = line.y + line.height - middle;
      if (Math.abs(delta) < 40) break;
      await page.mouse.wheel(0, -delta);
      await page.waitForTimeout(60);
    }
    await expectPageLabel(page, 3);
    await page.waitForTimeout(1300);
    const before = await viewport.evaluate((el) => el.scrollTop);

    for (let round = 0; round < 2; round++) {
      await page.reload();
      await expectPageLabel(page, 3);
      await expect
        .poll(() => viewport.evaluate((el) => el.scrollTop), { message: `round ${round}` })
        .toBeGreaterThan(before - 2);
      const after = await viewport.evaluate((el) => el.scrollTop);
      expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
      // Give the position time to be saved again from the restored place.
      await page.waitForTimeout(1300);
    }
  });

  test('swipe mode: the page stays put across resize, full screen and rotation sizes', async () => {
    await openBook(page);
    for (let p = 2; p <= 5; p++) {
      await page.keyboard.press('ArrowRight');
      await expectPageLabel(page, p);
    }
    for (const size of [{ width: 700, height: 900 }, { width: 900, height: 500 }, { width: 1920, height: 1080 }, { width: 1280, height: 600 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(350);
      await expectPageLabel(page, 5);
    }
    // And the real thing: into full screen and back out.
    await showToolbar(page);
    await page.getByRole('button', { name: 'Full screen' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await page.waitForTimeout(400);
    await expectPageLabel(page, 5);
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await page.waitForTimeout(400);
    await expectPageLabel(page, 5);
  });

  test('scroll mode: the place stays anchored across resize, full screen and rotation sizes', async () => {
    await openBook(page);
    await useScrolling(page);
    const viewport = page.locator('iqra-scroller .viewport');
    const pageEl = page.locator('iqra-scroller .page[data-page="5"]');
    await expect(pageEl).toBeAttached();
    await viewport.evaluate((el) => {
      const p = el.querySelector<HTMLElement>('.page[data-page="5"]')!;
      el.scrollTop = p.offsetTop + p.offsetHeight * 0.4;
    });
    await expectPageLabel(page, 5);
    await page.waitForTimeout(400);
    const fraction = () =>
      viewport.evaluate((el) => {
        const p = el.querySelector<HTMLElement>('.page[data-page="5"]')!;
        return (el.scrollTop - p.offsetTop) / p.offsetHeight;
      });
    const before = await fraction();
    expect(before).toBeGreaterThan(0.3);
    for (const size of [{ width: 700, height: 900 }, { width: 900, height: 500 }, { width: 1920, height: 1080 }, { width: 1280, height: 600 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(500);
      await expectPageLabel(page, 5);
      expect(Math.abs((await fraction()) - before)).toBeLessThan(0.03);
    }
  });

  test('scroll mode: reopening without moving does not stamp a newer position', async () => {
    await openBook(page);
    await useScrolling(page);
    const box = (await page.locator('iqra-scroller .viewport').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(1500);
    const stamp = () =>
      page.evaluate(
        () =>
          new Promise<number[]>((resolve) => {
            const open = indexedDB.open('iqra');
            open.onsuccess = () => {
              const all = open.result.transaction('positions').objectStore('positions').getAll();
              all.onsuccess = () => resolve((all.result as { updatedAt: number }[]).map((p) => p.updatedAt));
            };
          }),
      );
    const before = await stamp();
    expect(before).toHaveLength(1);
    await page.reload();
    await expect(page.locator('iqra-scroller')).toBeVisible();
    await page.waitForTimeout(1800);
    expect(await stamp()).toEqual(before);
    // A real scroll does write.
    const box2 = (await page.locator('iqra-scroller .viewport').boundingBox())!;
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
    await page.mouse.wheel(0, 900);
    await expect.poll(async () => (await stamp())[0], { timeout: 5000 }).toBeGreaterThan(before[0]);
  });

  test('a jumped-to page and reading-mode text start below the header and end above the window bottom', async () => {
    await openBook(page);
    await useScrolling(page);
    await openPanel(page, 'Contents');
    await page.locator('.row').filter({ hasText: 'Chapter 3' }).click();
    await expectPageLabel(page, 9);
    const topBar = (await page.locator('.r-top').boundingBox())!;
    const barBottom = topBar.y + topBar.height;
    const target = page.locator('iqra-scroller .page[data-page="9"]');
    await expect.poll(async () => (await target.boundingBox())!.y).toBeGreaterThanOrEqual(barBottom - 1);
    await expect.poll(async () => (await target.boundingBox())!.y).toBeLessThan(barBottom + 40);

    await showToolbar(page);
    await page.getByRole('button', { name: 'Reading mode' }).click();
    const first = page.locator('iqra-reflow-view article p').first();
    await expect(first).toBeVisible();
    await expect.poll(async () => (await first.boundingBox())!.y).toBeGreaterThanOrEqual(barBottom - 1);
    const next = page.locator('iqra-reflow-view .nav.next');
    await next.scrollIntoViewIfNeeded();
    const view = page.viewportSize()!;
    await expect.poll(async () => {
      const b = (await next.boundingBox())!;
      return b.y + b.height <= view.height + 1;
    }).toBe(true);
  });

  test('a short final page can be reached from a printed PDF link and a wrapped Contents title', async () => {
    const pdf = await PDFDocument.load(await readFile(OUTLINE));
    const first = pdf.getPage(0);
    const last = pdf.getPage(11);
    last.setSize(420, 120);
    const chapterTitle = 'Chapter 3 with a long title that must wrap so the reader can see every word before choosing it';
    const outlines = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
    const chapter = outlines.lookup(PDFName.of('Last'), PDFDict);
    chapter.set(PDFName.of('Title'), PDFHexString.fromText(chapterTitle));
    chapter.set(PDFName.of('Dest'), pdf.context.obj([last.ref, PDFName.of('Fit')]));
    first.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [38, 514, 290, 553], Dest: [last.ref, PDFName.of('Fit')],
    }))]));
    await page.locator('input[type="file"]').setInputFiles({
      name: 'linked-contents.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await page.getByRole('tab', { name: /To read/ }).click();
    await bookCard(page).click();
    await expectPage(page, 1);
    const link = page.getByRole('button', { name: 'Go to linked page' });
    await link.click();
    await expectPage(page, 12);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expectPage(page, 1);

    await useScrolling(page);
    await openPanel(page, 'Contents');
    const row = page.getByRole('button', { name: new RegExp(chapterTitle) });
    const title = row.locator('.title');
    expect(await title.evaluate((el) => el.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight))).toBe(true);
    await row.click();
    await expectPage(page, 12);
    const viewport = page.locator('iqra-scroller .viewport');
    await expect.poll(async () => Math.abs(
      (await page.locator('iqra-scroller .page[data-page="12"]').boundingBox())!.y - (await viewport.boundingBox())!.y,
    )).toBeLessThanOrEqual(2);
  });
});

async function expectPageLabel(page: Page, n: number): Promise<void> {
  await expect(page.locator('.r-top .pg')).toContainText(`p. ${n} / 12`);
}

test('two devices: the newest position wins and Back returns to the older one', async ({ browser }) => {
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  try {
    const a = await openDevice(contextA);
    const b = await openDevice(contextB);

    // Device A adds the book and publishes it.
    await addBook(a);
    await sync(a);
    const afterAdd = await a.evaluate(() => (window as unknown as E2eWindow).__iqraDrive.exportState());

    // Device B pulls it, downloads it and reads to page 2.
    await b.evaluate((s) => (window as unknown as E2eWindow).__iqraDrive.importState(s), afterAdd);
    await sync(b);
    await b.getByRole('tab', { name: /To read/ }).click();
    await bookCard(b).click();
    await b.getByRole('button', { name: 'Download to this device' }).click();
    await expectPage(b, 1);
    await b.keyboard.press('ArrowRight');
    await expectPage(b, 2);
    await b.waitForTimeout(1200);
    await b.getByRole('link', { name: 'Back to library' }).click();
    await sync(b);
    const bState = await b.evaluate(() => (window as unknown as E2eWindow).__iqraDrive.exportState());

    // Device A learns B's position, then reads on to page 10 and publishes.
    await a.evaluate((s) => (window as unknown as E2eWindow).__iqraDrive.importState(s), bState);
    await sync(a);
    // B's reading moved the book to the Reading shelf.
    await a.getByRole('tab', { name: /Reading/ }).click();
    await bookCard(a).click();
    // A has no position of its own yet, so it opens where B stopped.
    await expectPage(a, 2);
    await readTo(a, 2, 10);
    await a.waitForTimeout(1200);
    await a.getByRole('link', { name: 'Back to library' }).click();
    await sync(a);
    const aState = await a.evaluate(() => (window as unknown as E2eWindow).__iqraDrive.exportState());

    // Device B takes A's state and opens the book: it lands on page 10 and offers the way back.
    await b.evaluate((s) => (window as unknown as E2eWindow).__iqraDrive.importState(s), aState);
    await sync(b);
    await b.getByRole('tab', { name: /Reading/ }).click();
    await bookCard(b).click();
    await expectPage(b, 10);
    const toast = b.locator('.toast');
    await expect(toast).toContainText('Synced from your other device · Back to p. 2');
    await toast.getByRole('button', { name: 'Back', exact: true }).click();
    await expectPage(b, 2);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
