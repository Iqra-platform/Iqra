import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Annotation, Rect } from '../core/models';
import type { Place } from './jump-history';
import { PageViewComponent, type PageTheme } from './page-view.component';
import { cropForPage, NO_CROP, type ResolvedCrop } from './margin-crop';
import type { PageRenderer } from './pdf-session';
import { annotationsByPage } from './annotations-by-page';
import { placeAtTop, visibleRange } from './virtualize';
import { ZoomGesturesDirective, type ZoomCommit, type ZoomPreview } from './zoom-gestures.directive';

const GAP_PX = 12;
const TAP_MAX_MOVE_PX = 6;
const TAP_MAX_MS = 300;
const DEFAULT_RATIO = 1.414;

@Component({
  selector: 'iqra-scroller',
  imports: [PageViewComponent, ZoomGesturesDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #viewport
      class="viewport"
      dir="ltr"
      iqraZoomGestures
      [zoom]="zoom()"
      view="page"
      [lastCustomZoom]="lastCustomZoom()"
      [suspended]="tool() !== 'none'"
      (zoomPreview)="onZoomPreview($event)"
      (zoomCommit)="onZoomCommit($event)"
      (scroll)="onScroll()"
      (pointerdown)="down($event)"
      (pointerup)="up($event)"
      (pointercancel)="press = undefined"
    >
      <div class="stage" [style.width.px]="columnWidth()" [style.height.px]="totalHeight()">
        <div class="column" [class.zoom-preview]="previewing()" [style.transform]="previewTransform()" [style.width.px]="columnWidth()" [style.height.px]="totalHeight()">
          @for (box of boxes(); track box.index) {
            <div
              class="page"
              [attr.data-page]="box.index + 1"
              [style.top.px]="box.top"
              [style.left.px]="pageLeft()"
              [style.width.px]="pageWidth()"
              [style.height.px]="box.height"
            >
              @if (box.rendered) {
                <iqra-page-view
                  [renderer]="renderer()"
                  [page]="box.index + 1"
                  [withText]="box.textual"
                  [fitWidthPx]="fitWidth()"
                  [zoom]="zoom()"
                  [crop]="cropForPage(crop(), box.index + 1)"
                  [theme]="theme()"
                  [annotations]="onPage(box.index + 1)"
                  [flashId]="flashId()"
                  [areaTool]="tool() === 'area'"
                  [paragraphSelect]="paragraphSelect()"
                  [rtl]="rtl()"
                  [forced]="forced()"
                  (areaDrawn)="areaDrawn.emit($event)"
                  (annotationTap)="annotationTap.emit($event)"
                  (linkJump)="linkJump.emit($event)"
                  (pageTap)="tap.emit()"
                />
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; }
    .viewport { box-sizing: border-box; width: 100%; height: 100%; overflow: auto; overflow-anchor: none; overscroll-behavior: contain; scrollbar-gutter: stable; touch-action: pan-x pan-y; }
    .stage { position: relative; margin: 0 auto; overflow: hidden; }
    .column { position: relative; width: 100%; height: 100%; }
    .column.zoom-preview { transform-origin: 0 0; will-change: transform; }
    .page { position: absolute; }
  `,
})
export class ScrollerComponent implements OnDestroy {
  readonly renderer = input.required<PageRenderer>();
  readonly startPlace = input<Place>({ page: 1, offset: 0 });
  readonly zoom = input<number>(1);
  readonly crop = input<ResolvedCrop>(NO_CROP);
  readonly theme = input<PageTheme>('paper');
  readonly placeChange = output<Place>();
  readonly zoomChange = output<number>();
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly annotationTap = output<Annotation>();
  readonly linkJump = output<Place>();
  /** The active drawing tool; anything but 'none' turns pinch and tap handling off. */
  readonly tool = input<'none' | 'area'>('none');
  readonly paragraphSelect = input(false);
  readonly rtl = input(false);
  readonly forced = input(false);
  readonly areaDrawn = output<{ page: number; rect: Rect }>();
  readonly tap = output<void>();

  protected readonly cropForPage = cropForPage;

  private readonly byPage = computed(() => annotationsByPage(this.annotations()));
  protected onPage(page: number): Annotation[] {
    return this.byPage().get(page) ?? [];
  }

  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly injector = inject(Injector);

  protected readonly fitWidth = signal(0);
  private readonly viewportH = signal(0);
  private readonly scrollState = signal<{ top: number; zoom: number }>({ top: 0, zoom: 1 });
  /** Height / width per page; `undefined` until that page's own size has resolved. */
  private readonly ratios = signal<(number | undefined)[]>([]);
  private readonly defaultRatio = signal<number | undefined>(undefined);
  protected readonly lastCustomZoom = signal(1);
  protected readonly previewTransform = signal<string | null>(null);
  protected readonly previewing = computed(() => this.previewTransform() !== null);

  protected readonly pageWidth = computed(() => this.fitWidth() * this.zoom());
  protected readonly columnWidth = computed(() => Math.max(this.pageWidth(), this.fitWidth()));

  /** Pages narrower than the viewport (zoom < 1) are centred; wider ones overflow from the left. */
  protected readonly pageLeft = computed(() => (this.columnWidth() - this.pageWidth()) / 2);

  private readonly heights = computed(() => {
    const def = this.defaultRatio();
    const w = this.pageWidth();
    const ratios = this.ratios();
    const resolved = this.crop();
    const n = this.renderer().numPages;
    if (def === undefined) return [] as number[];
    return Array.from({ length: n }, (_, i) => {
      const c = cropForPage(resolved, i + 1);
      const cropScale = Math.max(0.4, 1 - c.top - c.bottom) / Math.max(0.4, 1 - c.left - c.right);
      return w * (ratios[i] ?? def) * cropScale;
    });
  });
  private readonly tops = computed(() => {
    const out: number[] = [];
    let y = 0;
    for (const h of this.heights()) {
      out.push(y);
      y += h + GAP_PX;
    }
    return out;
  });
  protected readonly totalHeight = computed(() => {
    const h = this.heights();
    return h.length === 0 ? 0 : this.tops()[h.length - 1] + Math.max(h[h.length - 1], this.viewportH());
  });
  private readonly range = computed(() => {
    const tops = this.tops();
    const heights = this.heights();
    const state = this.scrollState();
    const scrollTop = state.zoom === this.zoom() ? state.top : this.targetScrollTop(tops, heights);
    return visibleRange({
      scrollTop,
      viewportH: this.viewportH(),
      tops,
      heights,
      overscanPx: this.viewportH(),
    });
  });
  /** Pages within half a viewport of the screen get a text layer; the rest of the render window is picture only. */
  private readonly textRange = computed(() => {
    const tops = this.tops();
    const heights = this.heights();
    const state = this.scrollState();
    const scrollTop = state.zoom === this.zoom() ? state.top : this.targetScrollTop(tops, heights);
    return visibleRange({
      scrollTop,
      viewportH: this.viewportH(),
      tops,
      heights,
      overscanPx: this.viewportH() / 2,
    });
  });
  protected readonly boxes = computed(() => {
    const { first, last } = this.range();
    const text = this.textRange();
    const tops = this.tops();
    const heights = this.heights();
    return heights.map((height, index) => ({
      index,
      top: tops[index],
      height,
      rendered: index >= first && index <= last,
      textual: index >= text.first && index <= text.last,
    }));
  });

  private observer: ResizeObserver | undefined;
  private frame: number | ReturnType<typeof setTimeout> | undefined;
  private started = false;
  private ready = false;
  private initialJump: Place | undefined;
  private destroyed = false;
  /** The page under the viewport centre and the fraction down it; survives zoom and height changes. */
  private anchor: { index: number; frac: number } = { index: 0, frac: 0 };
  private gestureOrigin: {
    ox: number;
    oy: number;
    startX: number;
    startY: number;
    stageLeftInVp: number;
    stageTopInVp: number;
    vpW: number;
    vpH: number;
    topPad: number;
    basePageLeft: number;
    basePageW: number;
    baseTotalH: number;
  } | undefined;
  private pendingFocal: { index: number; frac: number; fx: number; screenX: number; screenY: number } | undefined;
  private pendingZoomRestore = false;
  private lastZoom: number | undefined;
  private lastCrop: ResolvedCrop | undefined;
  /**
   * While the viewport width changes (resize, full screen, rotation) the pages are re-laid out; the place at the top
   * of the content is held here, so it is put back afterwards instead of whatever the new layout happens to show.
   */
  private resizeAnchor: Place | undefined;
  private requested = new Set<number>();
  protected press: { id: number; x: number; y: number; t: number } | undefined;

  constructor() {
    afterNextRender(() => {
      const el = this.viewport().nativeElement;
      const measure = () => {
        const width = el.clientWidth;
        if (this.started && width !== untracked(() => this.fitWidth()) && this.resizeAnchor === undefined && untracked(() => this.heights().length) > 0) {
          // Read the place from the layout that is still on screen, before the new width changes any page height.
          const at = placeAtTop({ scrollTop: el.scrollTop, tops: untracked(() => this.tops()), heights: untracked(() => this.heights()) });
          this.resizeAnchor = { page: at.index + 1, offset: at.offset };
          afterNextRender(() => this.restoreResizeAnchor(), { injector: this.injector });
        }
        this.fitWidth.set(width);
        this.viewportH.set(el.clientHeight);
      };
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        this.observer = new ResizeObserver(measure);
        this.observer.observe(el);
      }
    });

    // Start-up: learn the default aspect from page 1 and the start page's own size, then jump to the start place.
    effect(() => {
      const renderer = this.renderer();
      const width = this.fitWidth();
      if (this.started || width <= 0) return;
      this.started = true;
      const place = untracked(() => this.startPlace());
      const startPage = Math.min(Math.max(1, place.page), renderer.numPages);
      void Promise.all([this.sizeOf(renderer, 1), this.sizeOf(renderer, startPage)]).then(([first, start]) => {
        if (this.destroyed) return;
        this.requested.add(1).add(startPage);
        this.defaultRatio.set(first ?? DEFAULT_RATIO);
        if (start !== undefined) this.ratios.update((r) => this.withRatio(r, startPage - 1, start));
        afterNextRender(() => {
          this.ready = true;
          this.scrollTo(this.initialJump ?? { page: startPage, offset: place.offset });
          this.initialJump = undefined;
        }, { injector: this.injector });
      });
    });

    // Resolve the real size of every page that enters the render range.
    effect(() => {
      const { first, last } = this.range();
      const renderer = untracked(() => this.renderer());
      for (let i = first; i <= last; i++) {
        if (this.requested.has(i + 1)) continue;
        this.requested.add(i + 1);
        void this.sizeOf(renderer, i + 1).then((ratio) => {
          if (ratio !== undefined && !this.destroyed) this.setRatio(i, ratio);
        });
      }
    });

    // Zoom keeps the viewport-centre anchor.
    effect(() => {
      const z = this.zoom();
      if (z > 1.05) this.lastCustomZoom.set(z);
      if (this.lastZoom !== undefined && this.lastZoom !== z && untracked(() => this.heights().length) > 0) {
        this.pendingZoomRestore = true;
        afterNextRender(() => this.restoreAnchor(), { injector: this.injector });
      }
      this.lastZoom = z;
    });

    // Margin crop changes keep the reader on the same page and offset.
    effect(() => {
      const c = this.crop();
      if (this.lastCrop !== undefined && this.lastCrop !== c && untracked(() => this.heights().length) > 0) {
        afterNextRender(() => this.restoreAnchor(), { injector: this.injector });
      }
      this.lastCrop = c;
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    if (this.frame !== undefined) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame as number);
      clearTimeout(this.frame as ReturnType<typeof setTimeout>);
    }
  }

  /** Scrolls so `place.page` is at the top, `place.offset` of the way down it. */
  scrollTo(place: Place): void {
    if (!this.ready) {
      this.initialJump = place;
      return;
    }
    const tops = this.tops();
    const heights = this.heights();
    const i = Math.min(Math.max(1, place.page), tops.length) - 1;
    if (i < 0) return;
    const el = this.viewport().nativeElement;
    el.scrollTop = tops[i] + Math.min(1, Math.max(0, place.offset)) * heights[i];
    this.sync();
  }

  /**
   * The space the top bar takes (padding on the viewport). Content coordinate c sits at viewport y = topPad + c - scrollTop,
   * so the reading line just below the bar is exactly c = scrollTop and the padding cancels out of scrollTo and the place.
   */
  private topPad(): number {
    const el = this.viewport().nativeElement;
    return typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(el).paddingTop) || 0 : 0;
  }

  private async sizeOf(renderer: PageRenderer, page: number): Promise<number | undefined> {
    try {
      const s = await renderer.pageSize(page);
      return s.heightPt / s.widthPt;
    } catch {
      return undefined;
    }
  }

  private withRatio(ratios: (number | undefined)[], i: number, ratio: number): (number | undefined)[] {
    const next = ratios.slice();
    next[i] = ratio;
    return next;
  }

  /** Records a page's real aspect; pages above the anchor shift the scroll position to keep the view still. */
  private setRatio(i: number, ratio: number): void {
    const before = this.heights()[i];
    this.ratios.update((r) => this.withRatio(r, i, ratio));
    const delta = this.heights()[i] - before;
    if (delta !== 0 && i < this.anchor.index) {
      afterNextRender(
        () => {
          this.viewport().nativeElement.scrollTop += delta;
          this.sync();
        },
        { injector: this.injector },
      );
    }
  }

  protected onZoomPreview(preview: ZoomPreview | null): void {
    if (!preview) {
      this.previewTransform.set(null);
      this.gestureOrigin = undefined;
      return;
    }
    const vp = this.viewport().nativeElement;
    const stage = vp.querySelector<HTMLElement>('.stage');
    if (!stage) return;
    if (!this.gestureOrigin || this.gestureOrigin.startX !== preview.startX || this.gestureOrigin.startY !== preview.startY) {
      const rect = stage.getBoundingClientRect();
      const vpRect = vp.getBoundingClientRect();
      this.gestureOrigin = {
        ox: preview.startX - rect.left,
        oy: preview.startY - rect.top,
        startX: preview.startX,
        startY: preview.startY,
        stageLeftInVp: rect.left - vpRect.left,
        stageTopInVp: rect.top - vpRect.top,
        vpW: vp.clientWidth || vpRect.width,
        vpH: vp.clientHeight || vpRect.height,
        topPad: this.topPad(),
        basePageLeft: this.pageLeft(),
        basePageW: this.pageWidth(),
        baseTotalH: this.totalHeight(),
      };
    }
    const o = this.gestureOrigin;
    const rawTx = (preview.clientX - preview.startX) + o.ox * (1 - preview.scale);
    const rawTy = (preview.clientY - preview.startY) + o.oy * (1 - preview.scale);
    let tx = rawTx;
    let ty = rawTy;
    if (o.vpW > 0 && o.basePageW > 0) {
      const targetPageW = o.basePageW * preview.scale;
      const desiredPageLeftInVp = targetPageW <= o.vpW
        ? (o.vpW - targetPageW) / 2
        : Math.min(0, Math.max(o.vpW - targetPageW, o.stageLeftInVp + rawTx + o.basePageLeft * preview.scale));
      tx = desiredPageLeftInVp - o.stageLeftInVp - o.basePageLeft * preview.scale;
      const targetTotalH = o.baseTotalH * preview.scale;
      const rawTopInVp = o.stageTopInVp + rawTy;
      const minTopInVp = Math.min(o.topPad, o.vpH - targetTotalH);
      const clampedTopInVp = Math.min(o.topPad, Math.max(minTopInVp, rawTopInVp));
      ty = clampedTopInVp - o.stageTopInVp;
    }
    this.previewTransform.set(`translate3d(${tx}px,${ty}px,0) scale(${preview.scale})`);
  }

  protected onZoomCommit(commit: ZoomCommit): void {
    this.previewTransform.set(null);
    this.gestureOrigin = undefined;
    const tops = this.tops();
    const heights = this.heights();
    if (commit.clientX !== undefined && commit.clientY !== undefined && tops.length > 0) {
      const el = this.viewport().nativeElement;
      const vpRect = el.getBoundingClientRect();
      const startX = commit.startX ?? commit.clientX;
      const startY = commit.startY ?? commit.clientY;
      const topPad = this.topPad();
      const at = placeAtTop({
        scrollTop: el.scrollTop + (startY - vpRect.top) - topPad,
        tops,
        heights,
      });
      const fx = Math.min(1, Math.max(0, (el.scrollLeft + (startX - vpRect.left) - this.pageLeft()) / Math.max(1, this.pageWidth())));
      this.pendingFocal = {
        index: at.index,
        frac: at.offset,
        fx,
        screenX: commit.clientX - vpRect.left,
        screenY: commit.clientY - vpRect.top,
      };
    }
    this.zoomChange.emit(commit.zoom);
  }

  private targetScrollTop(tops: number[], heights: number[]): number {
    const focal = this.pendingFocal;
    if (focal && focal.index < tops.length) {
      return Math.max(0, tops[focal.index] + focal.frac * heights[focal.index] + this.topPad() - focal.screenY);
    }
    const { index, frac } = this.anchor;
    if (index >= tops.length) return 0;
    return Math.max(0, tops[index] + frac * heights[index] - this.viewportH() / 2 + this.topPad());
  }

  private cancelFrame(): void {
    if (this.frame !== undefined) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame as number);
      clearTimeout(this.frame as ReturnType<typeof setTimeout>);
      this.frame = undefined;
    }
  }

  private restoreAnchor(): void {
    this.cancelFrame();
    this.pendingZoomRestore = false;
    if (this.destroyed) return;
    const tops = this.tops();
    const heights = this.heights();
    const el = this.viewport().nativeElement;
    const focal = this.pendingFocal;
    this.pendingFocal = undefined;
    if (focal && focal.index < tops.length) {
      el.scrollTop = Math.max(0, tops[focal.index] + focal.frac * heights[focal.index] + this.topPad() - focal.screenY);
      el.scrollLeft = Math.max(0, this.pageLeft() + focal.fx * this.pageWidth() - focal.screenX);
      this.sync();
      return;
    }
    const { index, frac } = this.anchor;
    if (index >= tops.length) return;
    el.scrollTop = Math.max(0, tops[index] + frac * heights[index] - el.clientHeight / 2 + this.topPad());
    this.sync();
  }

  private restoreResizeAnchor(): void {
    const place = this.resizeAnchor;
    this.resizeAnchor = undefined;
    if (place && !this.destroyed) this.scrollTo(place);
  }

  protected onScroll(): void {
    if (this.pendingZoomRestore || this.frame !== undefined) return;
    const flush = () => {
      this.frame = undefined;
      this.sync();
    };
    this.frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(flush) : setTimeout(flush, 16);
  }

  /** Reads the scroll position, updates the render window and anchor, and schedules a place report. */
  private sync(): void {
    if (!this.ready) return;
    const el = this.viewport().nativeElement;
    const top = el.scrollTop;
    this.scrollState.set({ top, zoom: this.zoom() });
    const tops = this.tops();
    const heights = this.heights();
    // A layout change is being undone: what is on screen now is not the reader's place.
    if (tops.length === 0 || this.resizeAnchor !== undefined) return;
    // The page under the viewport centre, for keeping the view still while zooming.
    const centre = placeAtTop({ scrollTop: top + el.clientHeight / 2 - this.topPad(), tops, heights });
    this.anchor = { index: centre.index, frac: centre.offset };
    // The reading line is the top of the content area, so the place is simply the content coordinate scrollTop.
    // Reported on every (animation-frame throttled) scroll, so the header follows the page while scrolling.
    const at = placeAtTop({ scrollTop: top, tops, heights });
    this.placeChange.emit({ page: at.index + 1, offset: at.offset });
  }

  protected down(e: PointerEvent): void {
    // A second finger (pinch) cancels the press so it cannot end as a tap.
    if (this.tool() !== 'none') {
      this.press = undefined;
      return;
    }
    this.press = this.press ? undefined : { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
  }

  protected up(e: PointerEvent): void {
    const p = this.press;
    this.press = undefined;
    if (!p || p.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_MAX_MOVE_PX && performance.now() - p.t < TAP_MAX_MS) {
      // A tap on a page is the page view's to interpret (highlight, word, or bars); it re-emits through pageTap.
      if (!(e.target as Element | null)?.closest?.('iqra-page-view')) this.tap.emit();
    }
  }
}
