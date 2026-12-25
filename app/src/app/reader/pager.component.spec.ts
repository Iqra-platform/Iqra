import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageRenderer, PageSize } from './pdf-session';
import { PagerComponent } from './pager.component';
import { SelectionService } from './selection.service';

class FakeRenderer implements PageRenderer {
  numPages = 10;
  /** When true, pages paint at once (so their text layers are asked for) and the pages given a text layer are recorded. */
  paints = false;
  textPages: number[] = [];
  async pageSize(): Promise<PageSize> {
    return { widthPt: 500, heightPt: 700 };
  }
  renderPage(_p: number, _c: HTMLCanvasElement, _w: number, signal: AbortSignal): Promise<void> {
    if (this.paints) return Promise.resolve();
    return new Promise<void>((_, reject) =>
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))),
    );
  }
  renderTextLayer(page: number): Promise<void> {
    this.textPages.push(page);
    return Promise.resolve();
  }
  async textItems() {
    return [];
  }
  async pageText() {
    return '';
  }
}

@Component({
  imports: [PagerComponent],
  template: `<iqra-pager
    [renderer]="renderer"
    [page]="page()"
    [zoom]="zoom()"
    [liveZoom]="liveZoom()"
    [rtl]="rtl()"
    [curl]="curl()"
    theme="paper"
    (pageChange)="changes.push($event)"
    (zoomChange)="zooms.push($event)"
    (tap)="taps = taps + 1"
    [tool]="tool()"
  />`,
})
class HostComponent {
  renderer = new FakeRenderer();
  page = signal(5);
  zoom = signal(1);
  liveZoom = signal<{ zoom: number; scale: number; startX: number; startY: number; clientX: number; clientY: number } | null>(null);
  rtl = signal(false);
  curl = signal(false);
  tool = signal<'none' | 'area'>('none');
  changes: number[] = [];
  zooms: number[] = [];
  taps = 0;
}

function pointer(type: string, x: number, y = 0, id = 1): Event {
  const init = { clientX: x, clientY: y, pointerId: id, isPrimary: id === 1, bubbles: true, cancelable: true };
  if (typeof PointerEvent !== 'undefined') return new PointerEvent(type, init);
  const e = new MouseEvent(type, init);
  Object.defineProperty(e, 'pointerId', { value: id });
  return e;
}

describe('PagerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;
  let now = 0;

  const track = () => el.querySelector('.track') as HTMLElement;
  const viewport = () => el.querySelector('.viewport') as HTMLElement;

  /** Drags from x=200 by dx over dtMs. */
  async function drag(dx: number, dtMs: number, dy = 0) {
    const t = viewport();
    now = 1000;
    t.dispatchEvent(pointer('pointerdown', 200, 100));
    now = 1000 + dtMs / 2;
    t.dispatchEvent(pointer('pointermove', 200 + dx / 2, 100 + dy / 2));
    now = 1000 + dtMs;
    t.dispatchEvent(pointer('pointermove', 200 + dx, 100 + dy));
    t.dispatchEvent(pointer('pointerup', 200 + dx, 100 + dy));
    fixture.detectChanges();
  }

  const settle = () => new Promise((r) => setTimeout(r, 300));

  beforeEach(async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => vi.restoreAllMocks());

  it('gives a text layer only to the current page: the two neighbours are pictures until they are turned to', async () => {
    const fx = TestBed.createComponent(HostComponent);
    fx.componentInstance.renderer.paints = true;
    fx.detectChanges();
    await fx.whenStable();
    fx.detectChanges();
    await vi.waitFor(() => expect(fx.componentInstance.renderer.textPages.length).toBeGreaterThan(0));
    await settle();
    expect(new Set(fx.componentInstance.renderer.textPages)).toEqual(new Set([5]));
    fx.destroy();
  });

  it('a long left drag goes to the next page', async () => {
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([6]);
  });

  it('rtl: dragging left goes to the previous page, right to the next', async () => {
    host.rtl.set(true);
    fixture.detectChanges();
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([4]);
    await drag(120, 400);
    await settle();
    expect(host.changes).toEqual([4, 6]);
  });

  it('curls in the direction of the gesture and commits the logical next page in either direction', async () => {
    let frameTime = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((paint) =>
      window.setTimeout(() => paint(frameTime += 32), 0),
    );
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((frame) => window.clearTimeout(frame));
    host.curl.set(true);
    for (const rtl of [false, true]) {
      host.rtl.set(rtl);
      fixture.detectChanges();
      const delta = rtl ? 130 : -130;
      const t = viewport();
      const paper = track().querySelector('.slot[data-slot="cur"] iqra-page-view')!;
      vi.spyOn(paper, 'getBoundingClientRect').mockReturnValue(new DOMRect(35, 0, 360, 500));
      vi.spyOn(t, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 450));
      now = 1000;
      t.dispatchEvent(pointer('pointerdown', 200, 100));
      now += 300;
      t.dispatchEvent(pointer('pointermove', 200 + delta, 110));
      fixture.detectChanges();
      expect(track().classList.contains('curl')).toBe(true);
      expect(paper.querySelector<HTMLElement>('.crop-frame')?.style.clipPath).toContain('polygon');
      expect(paper.querySelector('.fold-back')).not.toBeNull();
      expect(track().dataset['turnSide']).toBe(rtl ? 'right' : 'left');
      expect(track().style.getPropertyValue('--paper-bounds')).toBe('inset(0px 5px 0px 35px)');
      t.dispatchEvent(pointer('pointerup', 200 + delta, 110));
      await settle();
    }
    expect(host.changes).toEqual([6, 6]);
  });

  it('does not turn the page while the area tool is active', async () => {
    host.tool.set('area');
    fixture.detectChanges();
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([]);
    host.tool.set('none');
    fixture.detectChanges();
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([6]);
  });

  it('arrow and page keys do not turn the page while the area tool is active', () => {
    host.tool.set('area');
    fixture.detectChanges();
    for (const key of ['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', ' ']) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    expect(host.changes).toEqual([]);
  });

  it('a short slow drag stays and the track returns to 0', async () => {
    await drag(-40, 400);
    await settle();
    expect(host.changes).toEqual([]);
    expect(track().style.transform).toContain('-400px');
  });

  it('does not page past the first or last page', async () => {
    host.page.set(1);
    fixture.detectChanges();
    await drag(120, 400);
    await settle();
    host.page.set(10);
    fixture.detectChanges();
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([]);
  });

  it('a second pointer cancels the swipe: no track movement and no page turn (pinch)', async () => {
    const t = viewport();
    now = 1000;
    t.dispatchEvent(pointer('pointerdown', 200, 100, 1));
    t.dispatchEvent(pointer('pointermove', 150, 100, 1));
    fixture.detectChanges();
    expect(track().style.transform).toContain('-450px');
    t.dispatchEvent(pointer('pointerdown', 300, 100, 2));
    fixture.detectChanges();
    expect(track().style.transform).toContain('-400px');
    // Fingers spread apart far more than a quarter of the width.
    now = 1100;
    t.dispatchEvent(pointer('pointermove', 20, 100, 1));
    t.dispatchEvent(pointer('pointermove', 380, 100, 2));
    fixture.detectChanges();
    expect(track().style.transform).toContain('-400px');
    t.dispatchEvent(pointer('pointerup', 20, 100, 1));
    t.dispatchEvent(pointer('pointerup', 380, 100, 2));
    await settle();
    expect(host.changes).toEqual([]);
    // A fresh single-finger swipe works again afterwards.
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([6]);
  });

  it('a stale pointer id left behind does not turn later swipes into pinches', async () => {
    // A second finger goes down and its up never arrives (its element was destroyed).
    viewport().dispatchEvent(pointer('pointerdown', 100, 100, 1));
    viewport().dispatchEvent(pointer('pointerdown', 300, 100, 2));
    viewport().dispatchEvent(pointer('pointerup', 100, 100, 1));
    await drag(-120, 400);
    await settle();
    expect(host.changes).toEqual([6]);
  });

  /** Zooms in on a page twice the screen's width, scrolled to scrollLeft. */
  function zoomIn(scrollLeft: number) {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(800);
    host.zoom.set(2);
    fixture.detectChanges();
    const pan = el.querySelector('.pan') as HTMLElement;
    Object.defineProperty(pan, 'scrollLeft', { configurable: true, value: scrollLeft });
    pan.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    return pan;
  }

  it('keeps a touch-action that forbids browser pinch-zoom in every state', () => {
    expect(getComputedStyle(viewport()).touchAction).toBe('pan-y');
    const pan = zoomIn(200);
    expect(getComputedStyle(viewport()).touchAction).toBe('pan-x pan-y');
    expect(getComputedStyle(pan).touchAction).toBe('pan-x pan-y');
  });

  it('zoomed in with a side edge on screen, leaves the drag past that edge to the pager', () => {
    let pan = zoomIn(400);
    expect(getComputedStyle(pan).touchAction).toBe('pan-left pan-y');
    Object.defineProperty(pan, 'scrollLeft', { configurable: true, value: 0 });
    pan.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    pan = el.querySelector('.pan') as HTMLElement;
    expect(getComputedStyle(pan).touchAction).toBe('pan-right pan-y');
  });

  it('every slot scrolls vertically so a tall page is reachable, and the current one is focusable', () => {
    const slot = el.querySelector('[data-slot="cur"]') as HTMLElement;
    expect(getComputedStyle(slot).overflowY).toBe('auto');
    expect(slot.getAttribute('tabindex')).toBe('0');
  });

  it('does not page when zoomed in away from the side edges', async () => {
    zoomIn(200);
    await drag(-200, 200);
    await settle();
    expect(host.changes).toEqual([]);
  });

  it('zoomed in at the right edge, pulling on slides the next page in beside it and keeps the zoom', async () => {
    zoomIn(400);
    expect(el.querySelector('.neighbor[data-side="right"]')).not.toBeNull();
    await drag(-200, 200);
    await settle();
    expect(host.changes).toEqual([6]);
    expect(host.zooms).toEqual([]);
  });

  it('zoomed in at the left edge of a right-to-left book, pulling on goes to the next page', async () => {
    host.rtl.set(true);
    zoomIn(0);
    await drag(200, 200);
    await settle();
    expect(host.changes).toEqual([6]);
  });

  it('zoomed in, a short pull past the edge springs back', async () => {
    zoomIn(400);
    await drag(-20, 400);
    await settle();
    expect(host.changes).toEqual([]);
    expect((el.querySelector('.pan') as HTMLElement).style.transform).toBe('');
  });

  it('zoomed in with page curl, pulling past the edge zooms out to take the sheet', async () => {
    host.curl.set(true);
    zoomIn(400);
    const t = viewport();
    now = 1000;
    t.dispatchEvent(pointer('pointerdown', 300, 100));
    t.dispatchEvent(pointer('pointermove', 280, 100));
    expect(host.zooms).toEqual([1]);
  });

  it('arrow keys page, swapped for rtl', async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(host.changes).toEqual([6]);
    host.rtl.set(true);
    fixture.detectChanges();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(host.changes).toEqual([6, 4]);
  });

  it('space and shift+space page; ignored in inputs', async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await settle();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', shiftKey: true, bubbles: true }));
    await settle();
    expect(host.changes).toEqual([6, 4]);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    await settle();
    input.remove();
    expect(host.changes).toEqual([6, 4]);
  });

  it('arrow keys still turn the page with a toolbar button focused', async () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    button.dispatchEvent(e);
    button.remove();
    await settle();
    expect(host.changes).toEqual([6]);
  });

  it('Space on a focused button neither turns the page nor is default-prevented', async () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    button.dispatchEvent(e);
    button.remove();
    await settle();
    expect(e.defaultPrevented).toBe(false);
    expect(host.changes).toEqual([]);
  });

  it('ignores every key inside a dialog', async () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const inner = document.createElement('span');
    dialog.appendChild(inner);
    document.body.appendChild(dialog);
    for (const key of ['ArrowRight', ' ', 'PageDown']) {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      inner.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
    dialog.remove();
    await settle();
    expect(host.changes).toEqual([]);
  });

  it('a short quick press is a tap, once', async () => {
    await drag(2, 100);
    expect(host.taps).toBe(1);
    expect(host.changes).toEqual([]);
  });

  it('a drag is not a tap', async () => {
    await drag(-120, 100);
    expect(host.taps).toBe(0);
  });

  it('rtl puts the next slot on the left', async () => {
    const roles = () => Array.from(el.querySelectorAll('[data-slot]')).map((s) => s.getAttribute('data-slot'));
    expect(roles()).toEqual(['prev', 'cur', 'next']);
    host.rtl.set(true);
    fixture.detectChanges();
    expect(roles()).toEqual(['next', 'cur', 'prev']);
  });

  it('applies GPU liveZoom transform without flipping to the zoomed template mid-pinch', async () => {
    const pageEl = el.querySelector('.slot[data-slot="cur"] iqra-page-view') as HTMLElement;
    expect(pageEl).not.toBeNull();
    host.liveZoom.set({ zoom: 2, scale: 2, startX: 200, startY: 300, clientX: 210, clientY: 310 });
    fixture.detectChanges();
    expect(el.querySelector('.pan')).toBeNull();
    const after = el.querySelector('.slot[data-slot="cur"] iqra-page-view') as HTMLElement;
    expect(after).toBe(pageEl);
    expect(after.classList.contains('zoom-preview')).toBe(true);
    expect(after.style.transform).toContain('scale(2)');

    host.liveZoom.set(null);
    fixture.detectChanges();
    expect(after.classList.contains('zoom-preview')).toBe(false);
    expect(after.style.transform).toBe('');
  });

  it('prepares and applies focal scroll on zoom commit', async () => {
    const pager = fixture.debugElement.children[0].componentInstance as PagerComponent;
    const vp = viewport();
    const pageEl = el.querySelector('.slot[data-slot="cur"] iqra-page-view') as HTMLElement;
    vi.spyOn(vp, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    vi.spyOn(pageEl, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));

    pager.prepareZoomCommit({ zoom: 2, startX: 200, startY: 280, clientX: 200, clientY: 280 });
    host.zoom.set(2);
    fixture.detectChanges();
    const pan = el.querySelector('.pan') as HTMLElement;
    const zoomedPage = pan.querySelector('iqra-page-view') as HTMLElement;
    Object.defineProperty(zoomedPage, 'offsetWidth', { configurable: true, value: 800 });
    Object.defineProperty(zoomedPage, 'offsetHeight', { configurable: true, value: 1120 });
    Object.defineProperty(zoomedPage, 'offsetLeft', { configurable: true, value: 0 });
    Object.defineProperty(zoomedPage, 'offsetTop', { configurable: true, value: 0 });
    (pager as unknown as { zoomedRendered: () => void }).zoomedRendered();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(pan.scrollLeft).toBeCloseTo(200, 0);
    expect(pan.scrollTop).toBeCloseTo(280, 0);
  });

  it('clips transformed zoom previews inside .slot-clip and .pan-clip', () => {
    const slotClip = el.querySelector('.slot[data-slot="cur"] .slot-clip') as HTMLElement;
    expect(slotClip).not.toBeNull();
    expect(getComputedStyle(slotClip).overflow).toBe('hidden');

    host.zoom.set(2);
    fixture.detectChanges();
    const panClip = el.querySelector('.pan .pan-clip') as HTMLElement;
    expect(panClip).not.toBeNull();
    expect(getComputedStyle(panClip).overflow).toBe('hidden');
  });

  it('keeps off-center zoom-out preview centered horizontally and clamps zoom-in translation to bounds', () => {
    const vp = viewport();
    const pageEl = el.querySelector('.slot[data-slot="cur"] iqra-page-view') as HTMLElement;
    vi.spyOn(vp, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    vi.spyOn(pageEl, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));

    host.liveZoom.set({ zoom: 0.7, scale: 0.7, startX: 40, startY: 200, clientX: 40, clientY: 200 });
    fixture.detectChanges();
    expect(pageEl.style.transform).toContain('translate3d(60px,');

    host.liveZoom.set(null);
    fixture.detectChanges();
    host.liveZoom.set({ zoom: 2, scale: 2, startX: 390, startY: 200, clientX: 500, clientY: 200 });
    fixture.detectChanges();
    const m = pageEl.style.transform.match(/translate3d\(([^p]+)px,/);
    expect(Number(m?.[1])).toBeLessThanOrEqual(0);
    expect(Number(m?.[1])).toBeGreaterThanOrEqual(-400);
  });

  it('prepareZoomCommit uses untransformed previewOrigin even when pageEl rect is still scaled', () => {
    const pager = fixture.debugElement.children[0].componentInstance as PagerComponent;
    const vp = viewport();
    const pageEl = el.querySelector('.slot[data-slot="cur"] iqra-page-view') as HTMLElement;
    vi.spyOn(vp, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    const rectSpy = vi.spyOn(pageEl, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 560));

    host.liveZoom.set({ zoom: 2, scale: 2, startX: 100, startY: 140, clientX: 100, clientY: 140 });
    fixture.detectChanges();
    // Simulate a transformed bounding rect still in DOM at commit time.
    rectSpy.mockReturnValue(new DOMRect(-100, -140, 800, 1120));

    pager.prepareZoomCommit({ zoom: 2, startX: 100, startY: 140, clientX: 100, clientY: 140 });
    const pending = (pager as unknown as { pendingZoomScroll?: { fx: number; fy: number } }).pendingZoomScroll;
    expect(pending?.fx).toBeCloseTo(0.25, 3);
    expect(pending?.fy).toBeCloseTo(0.25, 3);
  });
});

describe('PagerComponent with a selection', () => {
  it('ignores a horizontal swipe while a selection is active', async () => {
    const active = signal(true);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [{ provide: SelectionService, useValue: { active } }],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.componentInstance;
    const viewport = fixture.nativeElement.querySelector('.viewport') as HTMLElement | null;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const vp = (viewport ?? (fixture.nativeElement as HTMLElement).querySelector('.viewport')) as HTMLElement;
    const swipe = async () => {
      vp.dispatchEvent(pointer('pointerdown', 200, 100));
      vp.dispatchEvent(pointer('pointermove', 80, 100));
      vp.dispatchEvent(pointer('pointerup', 80, 100));
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 300));
    };
    await swipe();
    expect(host.changes).toEqual([]);
    active.set(false);
    await swipe();
    expect(host.changes).toEqual([6]);
    vi.restoreAllMocks();
  });
});
