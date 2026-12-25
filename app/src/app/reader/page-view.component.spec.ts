import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { COPY } from '../ui/copy';
import type { Annotation, PageCrop } from '../core/models';
import { PageRenderer, PageSize } from './pdf-session';
import { PageViewComponent } from './page-view.component';
import type { TextItem } from './text';

interface Call {
  page: number;
  canvas: HTMLCanvasElement;
  cssWidthPx: number;
  signal: AbortSignal;
  resolve: () => void;
  reject: (e: unknown) => void;
}

class FakeRenderer implements PageRenderer {
  numPages = 10;
  calls: Call[] = [];
  size: PageSize = { widthPt: 500, heightPt: 700 };
  orderChoice?: () => 'rtl' | 'ltr' | undefined;
  paintCached?: (page: number, canvas: HTMLCanvasElement) => boolean;
  async pageSize(): Promise<PageSize> {
    return this.size;
  }
  renderPage(page: number, canvas: HTMLCanvasElement, cssWidthPx: number, signal: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.calls.push({ page, canvas, cssWidthPx, signal, resolve, reject });
      signal.addEventListener('abort', () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        reject(e);
      });
    });
  }
  async textItems(page: number): Promise<TextItem[]> {
    this.itemsAsked.push(page);
    return [];
  }
  async pageText() {
    return '';
  }
  textLayerFails = false;
  textLayers: { page: number; container: HTMLElement; signal: AbortSignal }[] = [];
  itemsAsked: number[] = [];
  renderTextLayer(page: number, container: HTMLElement, _w: number, signal: AbortSignal): Promise<void> {
    this.textLayers.push({ page, container, signal });
    return this.textLayerFails ? Promise.reject(new Error('no text')) : Promise.resolve();
  }
}

@Component({
  imports: [PageViewComponent],
  template: `<iqra-page-view
    [renderer]="renderer"
    [page]="page()"
    [fitWidthPx]="fit()"
    [zoom]="zoom()"
    [crop]="crop()"
    [theme]="theme()"
    [withText]="withText()"
    [paragraphSelect]="paragraphSelect()"
    [annotations]="anns()"
    (rendered)="done.push($event)"
    (annotationTap)="taps.push($event)"
    (pageTap)="pageTaps = pageTaps + 1"
  />`,
})
class HostComponent {
  renderer = new FakeRenderer();
  page = signal(1);
  fit = signal(400);
  zoom = signal(1);
  crop = signal<PageCrop>({ top: 0, right: 0, bottom: 0, left: 0 });
  withText = signal(true);
  paragraphSelect = signal(false);
  theme = signal<'paper' | 'sepia' | 'night'>('paper');
  done: number[] = [];
  anns = signal<Annotation[]>([]);
  taps: Annotation[] = [];
  pageTaps = 0;
}

describe('PageViewComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;

  async function settle() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    await settle();
  });

  it('renders at fitWidthPx times zoom', async () => {
    expect(host.renderer.calls).toHaveLength(1);
    expect(host.renderer.calls[0].page).toBe(1);
    expect(host.renderer.calls[0].cssWidthPx).toBe(400);

    host.zoom.set(2);
    await settle();
    await vi.waitFor(() => expect(host.renderer.calls).toHaveLength(2));
    expect(host.renderer.calls[1].cssWidthPx).toBe(800);
  });

  it('sizes the page box from the page aspect ratio', async () => {
    const box = el.querySelector('.box') as HTMLElement;
    expect(box.style.width).toBe('400px');
    expect(parseFloat(box.style.height)).toBeCloseTo(560, 0);
  });

  it('aborts the previous render when the page changes', async () => {
    const first = host.renderer.calls[0];
    host.page.set(2);
    await settle();
    expect(first.signal.aborted).toBe(true);
    expect(host.renderer.calls).toHaveLength(2);
    expect(host.renderer.calls[1].page).toBe(2);
  });

  it('only the last of several rapid page changes emits rendered', async () => {
    for (const p of [2, 3, 4, 5, 6]) {
      host.page.set(p);
      await settle();
    }
    for (const c of host.renderer.calls) c.resolve();
    await settle();
    expect(host.done).toEqual([6]);
  });

  it('shows a failure with Retry, which renders again', async () => {
    host.renderer.calls[0].reject(new Error('boom'));
    await settle();
    expect(el.textContent).toContain(COPY.reader.pageFailed);
    const retry = el.querySelector('button.retry') as HTMLButtonElement;
    expect(retry.textContent).toContain(COPY.reader.retry);
    retry.click();
    await settle();
    expect(host.renderer.calls).toHaveLength(2);
    host.renderer.calls[1].resolve();
    await settle();
    expect(el.textContent).not.toContain(COPY.reader.pageFailed);
    expect(host.done).toEqual([1]);
  });

  it('clears the failure overlay when a later render succeeds', async () => {
    host.renderer.calls[0].reject(new Error('boom'));
    await settle();
    expect(el.textContent).toContain(COPY.reader.pageFailed);
    host.zoom.set(2);
    await settle();
    await vi.waitFor(() => expect(host.renderer.calls).toHaveLength(2));
    host.renderer.calls[1].resolve();
    await settle();
    expect(el.textContent).not.toContain(COPY.reader.pageFailed);
  });

  it('ignores abort rejections', async () => {
    host.page.set(2);
    await settle();
    expect(el.textContent).not.toContain(COPY.reader.pageFailed);
  });

  it('aborts and zeroes the canvas on destroy', async () => {
    const call = host.renderer.calls[0];
    call.canvas.width = 300;
    call.canvas.height = 400;
    fixture.destroy();
    expect(call.signal.aborted).toBe(true);
    expect(call.canvas.width).toBe(0);
    expect(call.canvas.height).toBe(0);
  });

  it('applies the theme filter', async () => {
    const canvas = el.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.style.filter).toBe('');
    host.theme.set('night');
    await settle();
    expect(canvas.style.filter).toContain('invert(1)');
    host.theme.set('sepia');
    await settle();
    expect(canvas.style.filter).toContain('sepia(');
  });
  describe('taps on the text layer', () => {
    const highlight = {
      id: 'h1',
      bookId: 'b',
      type: 'highlight',
      page: 1,
      color: 'yellow',
      text: { page: 1, start: { item: 0, offset: 0 }, end: { item: 0, offset: 3 }, quote: 'abc', rects: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.1 }] },
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      deviceId: 'd',
      deleted: false,
    } as Annotation;

    function click(xFrac: number, yFrac: number) {
      const box = el.querySelector('.box') as HTMLElement;
      box.getBoundingClientRect = () => ({ left: 10, top: 20, width: 400, height: 560, right: 410, bottom: 580, x: 10, y: 20, toJSON: () => ({}) }) as DOMRect;
      const layer = el.querySelector('.text-layer') as HTMLElement;
      layer.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10 + 400 * xFrac, clientY: 20 + 560 * yFrac }));
    }

    beforeEach(async () => {
      host.anns.set([highlight]);
      await settle();
    });

    it('emits annotationTap for a collapsed selection over a highlight', () => {
      click(0.2, 0.15);
      expect(host.taps.map((a) => a.id)).toEqual(['h1']);
      expect(host.pageTaps).toBe(0);
    });

    it('emits pageTap elsewhere', () => {
      click(0.8, 0.8);
      expect(host.taps).toEqual([]);
      expect(host.pageTaps).toBe(1);
    });

    it('a page whose text layer failed still passes a tap through as pageTap', async () => {
      host.page.set(2);
      host.renderer.textLayerFails = true;
      await settle();
      host.renderer.calls[host.renderer.calls.length - 1].resolve();
      await settle();
      expect(el.querySelectorAll('.text-layer span')).toHaveLength(0);
      click(0.8, 0.8);
      expect(host.pageTaps).toBe(1);
      expect(host.taps).toEqual([]);
    });

    it('emits neither while text is selected', () => {
      const p = document.createElement('p');
      p.textContent = 'selected';
      el.appendChild(p);
      const range = document.createRange();
      range.selectNodeContents(p);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      click(0.2, 0.15);
      sel.removeAllRanges();
      expect(host.taps).toEqual([]);
      expect(host.pageTaps).toBe(0);
    });
  });
  describe('text layer on demand', () => {
    const paint = async () => {
      host.renderer.calls.at(-1)!.resolve();
      await settle();
    };

    it('lays a text layer once the page is painted', async () => {
      await paint();
      expect(host.renderer.textLayers).toHaveLength(1);
      expect(host.renderer.textLayers[0].page).toBe(1);
    });

    it('builds no text layer for a page that does not need one, but reads its words ahead', async () => {
      host.withText.set(false);
      host.page.set(2);
      await settle();
      await paint();
      expect(host.renderer.textLayers).toHaveLength(0);
      expect(host.renderer.itemsAsked).toContain(2);
    });

    it('adds the layer when the page becomes the one being read, without drawing the page again', async () => {
      host.withText.set(false);
      host.page.set(2);
      await settle();
      await paint();
      const draws = host.renderer.calls.length;
      host.withText.set(true);
      await settle();
      expect(host.renderer.textLayers).toHaveLength(1);
      expect(host.renderer.calls).toHaveLength(draws);
    });

    it('drops the layer (and stops building it) when the page no longer needs it', async () => {
      await paint();
      const layer = host.renderer.textLayers[0];
      layer.container.append(document.createElement('span'));
      host.withText.set(false);
      await settle();
      expect(layer.signal.aborted).toBe(true);
      expect(layer.container.children).toHaveLength(0);
    });

    it('zoom-only changes rescale --total-scale-factor without rebuilding or clearing text-layer spans', async () => {
      await paint();
      expect(host.renderer.textLayers).toHaveLength(1);
      const layer = el.querySelector('.text-layer') as HTMLElement;
      const span = document.createElement('span');
      span.dataset['item'] = '0';
      span.textContent = 'hello';
      layer.append(span);

      host.zoom.set(2);
      await settle();
      expect(parseFloat(layer.style.getPropertyValue('--total-scale-factor'))).toBeCloseTo(800 / 500, 3);
      expect(layer.querySelector('span[data-item="0"]')).toBe(span);

      await vi.waitFor(() => expect(host.renderer.calls).toHaveLength(2));
      await paint();
      expect(host.renderer.textLayers).toHaveLength(1);
      expect(layer.querySelector('span[data-item="0"]')).toBe(span);
    });

    it('rebuilds the text layer when orderChoice changes', async () => {
      const choice = signal<'rtl' | 'ltr' | undefined>(undefined);
      host.renderer.orderChoice = choice.asReadonly();
      host.page.set(2);
      await settle();
      await paint();
      const before = host.renderer.textLayers.length;

      choice.set('rtl');
      await settle();
      await paint();
      expect(host.renderer.textLayers.length).toBeGreaterThan(before);
    });
  });
  describe('copy', () => {
    function selectWords(words: string[]) {
      const layer = el.querySelector('.text-layer') as HTMLElement;
      words.forEach((w, i) => {
        const span = document.createElement('span');
        span.textContent = w;
        span.dataset['item'] = String(i * 2);
        layer.append(span);
      });
      const spans = layer.querySelectorAll('span');
      const range = document.createRange();
      range.setStart(spans[0].firstChild!, 0);
      range.setEnd(spans[spans.length - 1].firstChild!, words[words.length - 1].length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      return layer;
    }
    function copyEvent(layer: HTMLElement) {
      const store = new Map<string, string>();
      const data = { setData: (t: string, v: string) => store.set(t, v), getData: (t: string) => store.get(t) ?? '' };
      const e = new Event('copy', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'clipboardData', { value: data });
      layer.dispatchEvent(e);
      return { e, data };
    }

    it('copies the selected words with a space between them (the layer has no span for the gap)', () => {
      const layer = selectWords(['كلمة', 'أخرى', 'ثالثة']);
      const { e, data } = copyEvent(layer);
      expect(data.getData('text/plain')).toBe('كلمة أخرى ثالثة');
      expect(e.defaultPrevented).toBe(true);
      window.getSelection()?.removeAllRanges();
    });

    it('leaves a copy alone when nothing is selected', () => {
      const layer = el.querySelector('.text-layer') as HTMLElement;
      window.getSelection()?.removeAllRanges();
      const { e, data } = copyEvent(layer);
      expect(data.getData('text/plain')).toBe('');
      expect(e.defaultPrevented).toBe(false);
    });
  });

  it('paints the cached bitmap on mount so .box does not shimmer while renderPage is pending', async () => {
    const fx = TestBed.createComponent(HostComponent);
    fx.componentInstance.renderer.paintCached = vi.fn((_page: number, c: HTMLCanvasElement) => {
      c.width = 400;
      c.height = 600;
      return true;
    });
    fx.detectChanges();
    const box = fx.nativeElement.querySelector('.box') as HTMLElement;
    expect(fx.componentInstance.renderer.paintCached).toHaveBeenCalledWith(1, expect.anything());
    expect(box.classList.contains('shimmer')).toBe(false);
    expect(parseFloat(box.style.height)).toBeCloseTo(600, 0);
    expect(fx.componentInstance.renderer.calls).toHaveLength(1);
    fx.destroy();
  });

  it('renders smooth .sel-group overlay for active selections and clears it on collapse', async () => {
    document.body.appendChild(el);
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [new DOMRect(40, 50, 120, 14)] as unknown as DOMRectList;
    try {
      const layer = el.querySelector('.text-layer') as HTMLElement;
      const span = document.createElement('span');
      span.dataset['item'] = '0';
      span.textContent = 'Selected words';
      layer.append(span);
      vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));

      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.setBaseAndExtent(span.firstChild!, 0, span.firstChild!, 8);
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
      expect(layer.classList.contains('custom-sel')).toBe(true);
      expect(el.querySelectorAll('.sel-group .sel-fill')).toHaveLength(1);

      sel.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
      expect(layer.classList.contains('custom-sel')).toBe(false);
      expect(el.querySelector('.sel-group')).toBeNull();
    } finally {
      Range.prototype.getClientRects = origGetClientRects;
      window.getSelection()?.removeAllRanges();
      el.remove();
    }
  });

  it('renders highlighter .para-btn hidden by default with >= 24px offset, hides during mouse drag/selection, and persists after touch', async () => {
    document.body.appendChild(el);
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [new DOMRect(60, 40, 120, 14)] as unknown as DOMRectList;
    try {
      host.renderer.textItems = async () => [
        { str: 'First paragraph text here.', transform: [10, 0, 0, 10, 60, 700], width: 200, height: 12 },
      ];
      const box = el.querySelector('.box') as HTMLElement;
      const layer = el.querySelector('.text-layer') as HTMLElement;
      const span = document.createElement('span');
      span.dataset['item'] = '0';
      span.textContent = 'First paragraph text here.';
      layer.append(span);
      vi.spyOn(box, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));
      vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));
      vi.spyOn(span, 'getBoundingClientRect').mockReturnValue(new DOMRect(60, 40, 200, 14));

      host.renderer.calls.at(-1)!.resolve();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host.renderer.textLayers).toHaveLength(1);
      });
      await settle();
      expect(el.querySelector('.para-btn')).toBeNull();

      host.paragraphSelect.set(true);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(el.querySelector('.para-btn')).not.toBeNull();
      });
      const btn = el.querySelector<HTMLButtonElement>('.para-btn')!;
      expect(btn.querySelector('svg')).not.toBeNull();
      expect(btn.classList.contains('visible')).toBe(false);
      // Button center leaves >= 24px from paragraph start edge (60px -> 36px = 9% on 400px page).
      const pctMatch = btn.style.left.match(/([\d.]+)%/);
      expect(pctMatch).not.toBeNull();
      const centerX = (parseFloat(pctMatch![1]) / 100) * 400;
      expect(60 - centerX).toBeGreaterThanOrEqual(23.5);

      // Desktop hover shows then hides.
      const move = new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 46 });
      Object.defineProperty(move, 'pointerType', { value: 'mouse' });
      box.dispatchEvent(move);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(true);

      // Mouse pointerdown hides immediately.
      const down = new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 80, clientY: 46 });
      Object.defineProperty(down, 'pointerType', { value: 'mouse' });
      box.dispatchEvent(down);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(false);

      // Mouse pointermove while primary button is held stays hidden.
      const dragMove = new MouseEvent('pointermove', { bubbles: true, buttons: 1, clientX: 100, clientY: 46 });
      Object.defineProperty(dragMove, 'pointerType', { value: 'mouse' });
      box.dispatchEvent(dragMove);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(false);

      // Re-show on plain hover, then ensure active selection hides it via .selecting.
      const hoverAgain = new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 46 });
      Object.defineProperty(hoverAgain, 'pointerType', { value: 'mouse' });
      box.dispatchEvent(hoverAgain);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(true);

      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.setBaseAndExtent(span.firstChild!, 0, span.firstChild!, 5);
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
      expect(box.classList.contains('selecting')).toBe(true);
      expect(btn.classList.contains('visible')).toBe(false);
      sel.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
      expect(box.classList.contains('selecting')).toBe(false);

      const leave = new MouseEvent('pointerleave', { bubbles: false });
      Object.defineProperty(leave, 'pointerType', { value: 'mouse' });
      box.dispatchEvent(leave);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(false);

      // Touch persists until another paragraph is touched.
      const touch = new MouseEvent('pointerdown', { bubbles: true, clientX: 80, clientY: 46 });
      Object.defineProperty(touch, 'pointerType', { value: 'touch' });
      box.dispatchEvent(touch);
      fixture.detectChanges();
      expect(btn.classList.contains('visible')).toBe(true);

      btn.click();
      expect(window.getSelection()?.toString()).toBe('First paragraph text here.');
      window.getSelection()?.removeAllRanges();
    } finally {
      Range.prototype.getClientRects = origGetClientRects;
      window.getSelection()?.removeAllRanges();
      el.remove();
    }
  });

  it('keeps .text-layer user-select: none so empty gaps cannot anchor selection to the bottom of the page', () => {
    const layer = el.querySelector('.text-layer') as HTMLElement;
    expect(getComputedStyle(layer).userSelect).toBe('none');
  });

  it('crops via .crop-frame while keeping .box at full page dimensions and passing fullWidth to renderPage', async () => {
    host.crop.set({ top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 });
    await settle();
    await vi.waitFor(() => expect(host.renderer.calls.length).toBeGreaterThanOrEqual(2));

    const frame = el.querySelector('.crop-frame') as HTMLElement;
    const box = el.querySelector('.box') as HTMLElement;
    const fullW = 400 / 0.8;
    const fullH = fullW * (700 / 500);

    expect(parseFloat(frame.style.width)).toBeCloseTo(400, 1);
    expect(parseFloat(frame.style.height)).toBeCloseTo(fullH * 0.8, 1);
    expect(parseFloat(box.style.width)).toBeCloseTo(fullW, 1);
    expect(parseFloat(box.style.height)).toBeCloseTo(fullH, 1);
    expect(parseFloat(box.style.left)).toBeCloseTo(-fullW * 0.1, 1);
    expect(parseFloat(box.style.top)).toBeCloseTo(-fullH * 0.1, 1);
    expect(host.renderer.calls.at(-1)!.cssWidthPx).toBeCloseTo(fullW, 1);
  });
});
