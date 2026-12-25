import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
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
import { animateFold, foldAt, foldPaper, PAGE_CURL_MS, prefersReducedMotion, type FoldPaper, type FoldPoint } from './page-curl';
import { resolveSwipe } from './gestures';
import { isReaderKeyIgnored } from './keys';
import { PageViewComponent, type PageTheme } from './page-view.component';
import { cropForPage, NO_CROP, type ResolvedCrop } from './margin-crop';
import type { PageRenderer } from './pdf-session';
import { SelectionService } from './selection.service';
import { annotationsByPage } from './annotations-by-page';
import type { ZoomCommit, ZoomPreview } from './zoom-gestures.directive';

const SWIPE_MAX_ZOOM = 1.05;
const ANIMATION_MS = PAGE_CURL_MS;
const TAP_MAX_MOVE_PX = 6;
const TAP_MAX_MS = 300;
const EDGE_RESISTANCE = 0.3;
const KEY_SCROLL_PX = 60;
/** How long the page takes to zoom out before a zoomed-in curl takes hold of the sheet. */
const ZOOM_OUT_MS = 480;
/** The gap between a zoomed-in page and its neighbour as they slide together. */
const PAGE_GAP_PX = 12;

type Side = 'left' | 'right';
/** A page drawn beside the zoomed-in one while it is pulled past its edge, or while it lands. */
interface Neighbor { page: number; side: Side; x: number; y: number }

interface Slot {
  role: 'prev' | 'cur' | 'next';
  page: number | null;
}

@Component({
  selector: 'iqra-pager',
  imports: [PageViewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #viewport
      class="viewport"
      dir="ltr"
      [class.zoomed]="zoomed()"
      [style.touch-action]="zoomed() ? panTouch() : null"
      [style.--turn-time]="animationMs + 'ms'"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up($event)"
      (pointercancel)="cancel($event)"
    >
      @if (zoomed()) {
        <div #pan class="pan" [class.settling]="animating()" [style.touch-action]="panTouch()" [style.transform]="stageTransform()">
          <div class="pan-clip">
            <iqra-page-view
              [class.zoom-preview]="zoomPreviewing()"
              [style.transform]="previewTransform()"
              [renderer]="renderer()"
              [page]="page()"
              [fitWidthPx]="width()"
              [zoom]="zoom()"
              [crop]="cropForPage(crop(), page())"
              [theme]="theme()"
              [annotations]="onPage(page())"
              [flashId]="flashId()"
              [areaTool]="tool() === 'area'"
              [paragraphSelect]="paragraphSelect()"
              [rtl]="rtl()"
              [forced]="forced()"
              (areaDrawn)="areaDrawn.emit($event)"
              (annotationTap)="annotationTap.emit($event)"
              (linkJump)="linkJump.emit($event)"
              (rendered)="zoomedRendered()"
              (pageTap)="tap.emit()"
            />
          </div>
        </div>
        @for (n of neighbors(); track n.page) {
          <div class="neighbor" [class.settling]="animating()" [attr.data-side]="n.side" [style.transform]="'translate3d(' + n.x + 'px,' + n.y + 'px,0)'">
            <iqra-page-view [renderer]="renderer()" [page]="n.page" [withText]="false" [fitWidthPx]="width()" [zoom]="zoom()" [crop]="cropForPage(crop(), n.page)" [theme]="theme()" [annotations]="onPage(n.page)" />
          </div>
        }
      } @else {
        <div
          class="track"
          [class.curl]="curlEnabled()"
          [class.settling]="animating()"
          [attr.data-turn-side]="curlSide()"
          [style.--slot-width]="width() + 'px'"
          [style.--paper-bounds]="paper()?.clip"
          [style.--turn-time]="animationMs + 'ms'"
          [style.transform]="'translate3d(' + ((curlEnabled() ? 0 : offset()) - width()) + 'px,0,0)'"
          [style.touch-action]="'pan-y'"
        >
          @for (slot of slots(); track slot.page ?? slot.role) {
            <div class="slot" [attr.data-slot]="slot.role" [attr.tabindex]="slot.role === 'cur' ? 0 : -1" [style.width.px]="width()">
              @if (slot.page !== null) {
                <div class="slot-clip">
                  <iqra-page-view
                    [class.zoom-preview]="slot.role === 'cur' && zoomPreviewing()"
                    [style.transform]="slot.role === 'cur' ? previewTransform() : null"
                    [class.zoom-out]="slot.role === 'cur' && zoomOutFrom() !== null"
                    [style.--zoom-from]="slot.role === 'cur' ? zoomOutFrom() : null"
                    [style.transform-origin]="slot.role === 'cur' ? zoomOutOrigin() : null"
                    [renderer]="renderer()"
                    [page]="slot.page"
                    [withText]="slot.role === 'cur'"
                    [fold]="slot.role === 'cur' ? fold() : null"
                    [fitWidthPx]="width()"
                    [zoom]="zoom()"
                    [crop]="cropForPage(crop(), slot.page)"
                    [theme]="theme()"
                    [annotations]="onPage(slot.page)"
                    [flashId]="flashId()"
                    [areaTool]="tool() === 'area'"
                    [paragraphSelect]="slot.role === 'cur' && paragraphSelect()"
                    [rtl]="rtl()"
                    [forced]="forced()"
                    (areaDrawn)="areaDrawn.emit($event)"
                    (annotationTap)="annotationTap.emit($event)"
                    (linkJump)="linkJump.emit($event)"
                    (rendered)="slot.role === 'cur' && alignLink()"
                    (pageTap)="tap.emit()"
                  />
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; }
    .viewport { position: relative; width: 100%; height: 100%; overflow: hidden; user-select: none; touch-action: pan-y; }
    /*
     * Zoomed: the browser may pan but never pinch-zooms the whole app (that is the directive's job). Where the page's side
     * edge is on screen, the browser leaves the drag past it to the pager, which turns the page (see panTouch).
     */
    .neighbor { position: absolute; top: 0; left: 0; z-index: 1; pointer-events: none; will-change: transform; box-shadow: 0 0 10px rgb(0 0 0 / .18); }
    .viewport.zoomed { background: color-mix(in srgb, var(--fg, #000) 8%, transparent); }
    .pan.settling, .neighbor.settling { transition: transform var(--turn-time) ease-out; }
    /* Slow and gentle, like a camera pulling back, before the curl takes over. */
    iqra-page-view.zoom-preview { transform-origin: 0 0; will-change: transform; }
    .zoom-out { animation: zoom-out 480ms cubic-bezier(.33, 0, .2, 1); /* ZOOM_OUT_MS */ }
    @keyframes zoom-out { from { scale: var(--zoom-from); } to { scale: 1; } }
    .track { display: flex; height: 100%; will-change: transform; }
    .track.settling { transition: transform var(--turn-time) ease-out; }
    .track.curl .slot[data-slot="cur"] { position: relative; z-index: 1; }
    .track.curl[data-turn-side="left"] .slot:last-child { transform: translateX(calc(-1 * var(--slot-width))); clip-path: var(--paper-bounds); }
    .track.curl[data-turn-side="right"] .slot:first-child { transform: translateX(var(--slot-width)); clip-path: var(--paper-bounds); }
    /* A page taller than the viewport scrolls inside its slot. */
    .slot {
      flex: none; box-sizing: border-box; height: 100%; display: flex; align-items: flex-start; justify-content: center;
      overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; outline: none;
    }
    .slot-clip {
      position: relative; display: flex; align-items: flex-start; justify-content: center;
      min-width: 100%; min-height: 100%; overflow: hidden;
    }
    .pan { box-sizing: border-box; width: 100%; height: 100%; overflow: auto; }
    .pan-clip { position: relative; min-width: 100%; min-height: 100%; width: max-content; overflow: hidden; }
  `,
})
export class PagerComponent implements OnDestroy {
  readonly renderer = input.required<PageRenderer>();
  readonly page = input.required<number>();
  readonly zoom = input<number>(1);
  readonly crop = input<ResolvedCrop>(NO_CROP);
  readonly liveZoom = input<ZoomPreview | null>(null);
  readonly rtl = input<boolean>(false);
  readonly forced = input(false);
  readonly paragraphSelect = input(false);
  readonly curl = input(false);
  readonly theme = input<PageTheme>('paper');
  readonly pageChange = output<number>();
  readonly zoomChange = output<number>();
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly annotationTap = output<Annotation>();
  readonly linkJump = output<Place>();
  readonly placeOffset = input(0);
  /** The active drawing tool; anything but 'none' turns the swipe off. */
  readonly tool = input<'none' | 'area'>('none');
  readonly areaDrawn = output<{ page: number; rect: Rect }>();
  readonly tap = output<void>();

  protected readonly cropForPage = cropForPage;

  private readonly byPage = computed(() => annotationsByPage(this.annotations()));
  protected onPage(page: number): Annotation[] {
    return this.byPage().get(page) ?? [];
  }
  private readonly selection = inject(SelectionService, { optional: true });

  protected readonly animationMs = ANIMATION_MS;
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly pan = viewChild<ElementRef<HTMLElement>>('pan');

  protected readonly width = signal(0);
  protected readonly offset = signal(0);
  protected readonly animating = signal(false);
  protected readonly paper = signal<{ fold: FoldPaper; clip: string } | null>(null);
  private readonly foldDelta = signal<FoldPoint>({ x: 0, y: 0 });
  private stopFold: (() => void) | undefined;
  protected readonly curlEnabled = computed(() => this.curl() && !prefersReducedMotion());
  protected readonly fold = computed(() => {
    const paper = this.paper();
    return paper && this.curlEnabled() ? foldAt(paper.fold, this.foldDelta()) : null;
  });
  protected readonly curlSide = computed(() => {
    if (!this.fold()) return null;
    return this.paper()?.fold.pickup.x === 0 ? 'right' : 'left';
  });
  protected readonly zoomed = computed(() => this.zoom() > SWIPE_MAX_ZOOM);
  protected readonly zoomPreviewing = computed(() => this.liveZoom() !== null);
  private previewOrigin: {
    ox: number;
    oy: number;
    startX: number;
    startY: number;
    pageLeftInVp: number;
    pageTopInVp: number;
    baseW: number;
    baseH: number;
    vpW: number;
    vpH: number;
  } | undefined;
  private pendingZoomScroll: { fx: number; fy: number; screenX: number; screenY: number } | undefined;
  protected readonly previewTransform = computed(() => {
    const p = this.liveZoom();
    if (!p) return null;
    if (!this.previewOrigin || this.previewOrigin.startX !== p.startX || this.previewOrigin.startY !== p.startY) {
      const pageEl = this.currentPageEl();
      const rect = pageEl?.getBoundingClientRect();
      const scrollEl = this.pan()?.nativeElement ?? this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"]');
      const vpRect = (scrollEl ?? this.viewport().nativeElement).getBoundingClientRect();
      this.previewOrigin = {
        ox: rect ? p.startX - rect.left : 0,
        oy: rect ? p.startY - rect.top : 0,
        startX: p.startX,
        startY: p.startY,
        pageLeftInVp: rect ? rect.left - vpRect.left : 0,
        pageTopInVp: rect ? rect.top - vpRect.top : 0,
        baseW: rect?.width ?? 0,
        baseH: rect?.height ?? 0,
        vpW: scrollEl?.clientWidth || vpRect.width,
        vpH: scrollEl?.clientHeight || vpRect.height,
      };
    }
    const o = this.previewOrigin;
    const rawTx = (p.clientX - p.startX) + o.ox * (1 - p.scale);
    const rawTy = (p.clientY - p.startY) + o.oy * (1 - p.scale);
    let tx = rawTx;
    let ty = rawTy;
    if (o.vpW > 0 && o.baseW > 0) {
      const targetW = o.baseW * p.scale;
      const targetH = o.baseH * p.scale;
      const desiredLeftInVp = targetW <= o.vpW
        ? (o.vpW - targetW) / 2
        : Math.min(0, Math.max(o.vpW - targetW, o.pageLeftInVp + rawTx));
      tx = desiredLeftInVp - o.pageLeftInVp;
      const desiredTopInVp = targetH <= o.vpH
        ? 0
        : Math.min(0, Math.max(o.vpH - targetH, o.pageTopInVp + rawTy));
      ty = desiredTopInVp - o.pageTopInVp;
    }
    return `translate3d(${tx}px,${ty}px,0) scale(${p.scale})`;
  });

  /** Which side edges of the zoomed-in page are on screen. */
  private readonly edges = signal<{ left: boolean; right: boolean }>({ left: false, right: false });
  /**
   * The browser pans a zoomed-in page, except in the direction past an edge that is on screen: that drag is the
   * pager's, to turn the page. (pan-right lets the browser scroll right, i.e. a finger moving left.)
   */
  protected readonly panTouch = computed(() => {
    const { left, right } = this.edges();
    if (left && right) return 'pan-y';
    if (left) return 'pan-right pan-y';
    if (right) return 'pan-left pan-y';
    return 'pan-x pan-y';
  });
  /** How far the zoomed-in page has been pulled past its edge, and where it slides to when it turns. */
  private readonly dragX = signal(0);
  private readonly dragY = signal(0);
  /** The page's top relative to the screen when the pull started; the neighbour lines up with it. */
  private readonly dragTop = signal(0);
  protected readonly stageTransform = computed(() =>
    this.dragX() || this.dragY() ? `translate3d(${this.dragX()}px,${this.dragY()}px,0)` : null);
  /** The page just turned to, held on screen until the zoomed-in view has drawn it. */
  private readonly landed = signal<Neighbor | null>(null);
  /** Where the next zoomed-in page opens: its side next to the page left behind, at its top or (going back) bottom. */
  private landing: { left: 'start' | 'end'; top: 'top' | 'bottom' } | undefined;
  private landedTimer: ReturnType<typeof setTimeout> | undefined;
  /** dragX when the finger lifted: the neighbour's place before it slides on. */
  private dragXAtRelease = 0;
  /** The side edge a zoomed-in drag is pulling past. */
  private edgeSide: Side | undefined;
  /** A zoomed-in curl: the page zooms out first, then the same drag takes the sheet. */
  private handoff: { until: number } | undefined;
  protected readonly zoomOutFrom = signal<number | null>(null);
  protected readonly zoomOutOrigin = signal<string | null>(null);

  /** The pages beside a zoomed-in page whose edge is on screen, ready to slide in with it (swipe mode only). */
  protected readonly neighbors = computed<Neighbor[]>(() => {
    const landed = this.landed();
    if (landed) return [landed];
    if (!this.zoomed() || this.curlEnabled()) return [];
    const { left, right } = this.edges();
    const out: Neighbor[] = [];
    const y = this.dragTop() + this.dragY();
    const n = this.renderer().numPages;
    const add = (side: Side, page: number, x: number) => {
      if (page >= 1 && page <= n) out.push({ page, side, x: x + this.dragX(), y });
    };
    if (left) add('left', this.page() + (this.rtl() ? 1 : -1), -this.width() * this.zoom() - PAGE_GAP_PX);
    if (right) add('right', this.page() + (this.rtl() ? -1 : 1), this.width() + PAGE_GAP_PX);
    return out;
  });

  /** Prev/cur/next in left-to-right DOM order; an rtl book mirrors it so the next page sits on the left. */
  protected readonly slots = computed<Slot[]>(() => {
    const p = this.page();
    const n = this.renderer().numPages;
    const slot = (role: Slot['role'], page: number): Slot => ({ role, page: page >= 1 && page <= n ? page : null });
    const prev = slot('prev', p - 1);
    const cur = slot('cur', p);
    const next = slot('next', p + 1);
    return this.rtl() ? [next, cur, prev] : [prev, cur, next];
  });

  private start: { x: number; y: number; t: number } | undefined;
  /** Pointers currently down; a second one means a pinch, which never moves the track or turns the page. */
  private readonly activeIds = new Set<number>();
  private primaryId: number | undefined;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private dragging = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private observer: ResizeObserver | undefined;
  private aligned: Place | undefined;

  constructor() {
    effect(() => {
      if (!this.liveZoom()) this.previewOrigin = undefined;
    });
    effect(() => {
      this.zoom();
      if (this.pendingZoomScroll) {
        afterNextRender(() => this.applyPendingZoomScroll(), { injector: this.injector });
      }
    });
    // Switching between the zoomed and unzoomed templates destroys the element that got the pointer's up/cancel.
    effect(() => {
      this.zoomed();
      // A zoomed-in curl zooms out on purpose and keeps its drag going.
      if (this.handoff) return;
      this.activeIds.clear();
      this.start = undefined;
      this.dragging = false;
      this.resetFold();
    });
    // A newly shown page starts at its top, and the current page's slot takes keyboard focus so ArrowUp/ArrowDown scroll it.
    effect(() => {
      this.page();
      afterNextRender(
        () => {
          const root = this.host.nativeElement;
          root.querySelectorAll<HTMLElement>('.slot').forEach((el) => (el.scrollTop = 0));
          const active = document.activeElement;
          if (active === null || active === document.body || root.contains(active)) {
            root.querySelector<HTMLElement>('.slot[data-slot="cur"]')?.focus({ preventScroll: true });
          }
        },
        { injector: this.injector },
      );
    });
    effect(() => {
      this.page();
      this.placeOffset();
      this.alignNextRender();
    });
    // Track which side edges of the zoomed-in page are on screen; only a change re-renders.
    effect((onCleanup) => {
      const pan = this.pan()?.nativeElement;
      if (!pan) {
        this.edges.set({ left: false, right: false });
        return;
      }
      const read = () => this.measureEdges(pan);
      pan.addEventListener('scroll', read, { passive: true });
      read();
      onCleanup(() => pan.removeEventListener('scroll', read));
    });
    afterNextRender(() => {
      const el = this.viewport().nativeElement;
      const measure = () => {
        const w = el.clientWidth;
        if (w === untracked(() => this.width())) return;
        // A page taller than the window scrolls inside its slot; keep the same part of it in view when the width changes.
        const cur = this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"]');
        const frac = cur && cur.scrollHeight > cur.clientHeight ? cur.scrollTop / cur.scrollHeight : undefined;
        this.width.set(w);
        if (frac !== undefined) {
          afterNextRender(
            () => {
              const now = this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"]');
              if (now) now.scrollTop = frac * now.scrollHeight;
            },
            { injector: this.injector },
          );
        }
      };
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        this.observer = new ResizeObserver(measure);
        this.observer.observe(el);
      }
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    clearTimeout(this.landedTimer);
    this.observer?.disconnect();
    this.stopFold?.();
  }

  alignNextRender(): void {
    this.aligned = undefined;
    afterNextRender(() => this.alignLink(), { injector: this.injector });
  }

  private measureEdges(pan: HTMLElement): void {
    const left = pan.scrollLeft <= 1;
    const right = pan.scrollLeft + pan.clientWidth >= pan.scrollWidth - 1;
    const now = this.edges();
    if (now.left !== left || now.right !== right) this.edges.set({ left, right });
  }

  private currentPageEl(): HTMLElement | null {
    return this.pan()?.nativeElement.querySelector<HTMLElement>('iqra-page-view')
      ?? this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"] iqra-page-view');
  }

  /** Captures the focal point on the current page before a committed zoom changes layout. */
  prepareZoomCommit(commit: ZoomCommit): void {
    if (commit.clientX === undefined || commit.clientY === undefined) {
      this.pendingZoomScroll = undefined;
      return;
    }
    const vpRect = this.viewport().nativeElement.getBoundingClientRect();
    const o = this.previewOrigin;
    if (o && o.baseW > 0 && o.baseH > 0) {
      this.pendingZoomScroll = {
        fx: Math.min(1, Math.max(0, o.ox / o.baseW)),
        fy: Math.min(1, Math.max(0, o.oy / o.baseH)),
        screenX: commit.clientX - vpRect.left,
        screenY: commit.clientY - vpRect.top,
      };
      return;
    }
    const pageEl = this.currentPageEl();
    if (!pageEl) return;
    const pageRect = pageEl.getBoundingClientRect();
    if (pageRect.width <= 0 || pageRect.height <= 0) return;
    const startX = commit.startX ?? commit.clientX;
    const startY = commit.startY ?? commit.clientY;
    this.pendingZoomScroll = {
      fx: Math.min(1, Math.max(0, (startX - pageRect.left) / pageRect.width)),
      fy: Math.min(1, Math.max(0, (startY - pageRect.top) / pageRect.height)),
      screenX: commit.clientX - vpRect.left,
      screenY: commit.clientY - vpRect.top,
    };
  }

  private applyPendingZoomScroll(): boolean {
    const pending = this.pendingZoomScroll;
    if (!pending) return false;
    const container = this.pan()?.nativeElement
      ?? this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"]');
    const pageEl = container?.querySelector<HTMLElement>('iqra-page-view');
    if (!container || !pageEl) return false;
    const pageW = pageEl.offsetWidth || pageEl.getBoundingClientRect().width;
    const pageH = pageEl.offsetHeight || pageEl.getBoundingClientRect().height;
    if (pageH <= 0) return false;
    container.scrollLeft = Math.max(0, pageEl.offsetLeft + pending.fx * pageW - pending.screenX);
    container.scrollTop = Math.max(0, pageEl.offsetTop + pending.fy * pageH - pending.screenY);
    this.pendingZoomScroll = undefined;
    if (this.zoomed()) this.measureEdges(container);
    return true;
  }

  /** The zoomed-in page has drawn: open it where it should land, then let go of the page held over it. */
  protected zoomedRendered(): void {
    if (!this.applyPendingZoomScroll()) this.alignLink();
    const pan = this.pan()?.nativeElement;
    if (pan) this.measureEdges(pan);
    if (!this.landing && this.landed()) this.clearLanded();
  }

  private clearLanded(): void {
    clearTimeout(this.landedTimer);
    this.landed.set(null);
  }

  protected alignLink(): void {
    if (this.applyPendingZoomScroll()) return;
    const page = this.page();
    const offset = this.placeOffset();
    const pan = this.pan()?.nativeElement;
    const land = this.landing;
    if (land && pan) {
      if (!(pan.querySelector('iqra-page-view')?.getBoundingClientRect().height ?? 0)) return;
      pan.scrollLeft = land.left === 'end' ? pan.scrollWidth : 0;
      pan.scrollTop = land.top === 'bottom' ? pan.scrollHeight : 0;
      this.landing = undefined;
      this.aligned = { page, offset };
      return;
    }
    if (this.aligned?.page === page && this.aligned.offset === offset) return;
    const viewport = this.pan()?.nativeElement ??
      this.host.nativeElement.querySelector<HTMLElement>('.slot[data-slot="cur"]');
    const height = viewport?.querySelector('iqra-page-view')?.getBoundingClientRect().height ?? 0;
    if (viewport && (height > 0 || offset === 0)) {
      viewport.scrollTop = height * offset;
      this.aligned = { page, offset };
    }
  }

  private hasPage(dir: 1 | -1): boolean {
    const target = this.page() + dir;
    return target >= 1 && target <= this.renderer().numPages;
  }

  protected down(e: PointerEvent): void {
    if (this.animating()) return;
    // A new primary pointer starts a fresh gesture: ids left behind by a destroyed element must not count.
    if (e.isPrimary) this.activeIds.clear();
    this.activeIds.add(e.pointerId);
    this.resetFold();
    if (this.activeIds.size > 1) {
      // A second finger: this is a pinch, not a swipe.
      this.start = undefined;
      this.dragging = false;
      this.offset.set(0);
      return;
    }
    this.primaryId = e.pointerId;
    if (this.tool() !== 'none') {
      this.start = undefined;
      this.dragging = false;
      return;
    }
    // A drag that begins while text is selected, or a mouse drag that starts on text, selects; it never swipes.
    if (this.selection?.active() || (e.pointerType === 'mouse' && this.onText(e))) {
      this.start = undefined;
      this.dragging = false;
      return;
    }
    this.start = { x: e.clientX, y: e.clientY, t: performance.now() };
    this.dragging = false;
    if (!this.zoomed()) {
      try {
        (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
      } catch {
        // Capture is an optimisation; synthetic or already-released pointers can throw.
      }
    }
  }

  protected move(e: PointerEvent): void {
    if (!this.start || e.pointerId !== this.primaryId || this.activeIds.size > 1) return;
    if (this.zoomed()) {
      this.zoomedMove(e);
      return;
    }
    if (this.handoff) {
      // The page is still zooming out; then the drag starts over from here and takes the sheet.
      if (performance.now() < this.handoff.until) return;
      this.handoff = undefined;
      this.zoomOutFrom.set(null);
      this.start = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.dragging = false;
      return;
    }
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    if (!this.dragging) {
      if (Math.abs(dx) <= TAP_MAX_MOVE_PX || (!this.curlEnabled() && Math.abs(dy) > Math.abs(dx))) return;
      this.dragging = true;
    }
    // Moving right reveals the left slot: the previous page in ltr, the next one in rtl.
    const revealsNext = this.rtl() ? dx > 0 : dx < 0;
    const blocked = !this.hasPage(revealsNext ? 1 : -1);
    if (this.curlEnabled()) {
      if (blocked) this.resetFold();
      else {
        this.prepareFold(dx, this.start.y);
        this.foldDelta.set({ x: dx, y: dy });
      }
      return;
    }
    this.offset.set(blocked ? dx * EDGE_RESISTANCE : dx);
  }

  /**
   * A zoomed-in drag the browser left to the pager: it pulls past a side edge that is on screen. In swipe mode the page
   * and its neighbour follow the finger; in curl mode the page zooms out and the same drag curls the sheet.
   */
  private zoomedMove(e: PointerEvent): void {
    const start = this.start!;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const pan = this.pan()?.nativeElement;
    if (!pan || this.animating()) return;
    if (!this.edgeSide) {
      if (Math.abs(dx) <= TAP_MAX_MOVE_PX || Math.abs(dy) > Math.abs(dx)) return;
      const side: Side = dx > 0 ? 'left' : 'right';
      this.measureEdges(pan);
      if (!this.edges()[side] || !this.hasPage(this.dirOf(side))) return;
      this.edgeSide = side;
      try {
        this.viewport().nativeElement.setPointerCapture?.(e.pointerId);
      } catch {
        // Capture is an optimisation.
      }
      if (this.curlEnabled()) {
        this.startZoomOut(pan, side, e.clientY);
        return;
      }
      this.dragTop.set(-pan.scrollTop);
    }
    this.dragX.set(this.edgeSide === 'left' ? Math.max(0, dx) : Math.min(0, dx));
  }

  /** Moving left reveals the page on the right: the next one in a left-to-right book. */
  private dirOf(side: Side): 1 | -1 {
    return (side === 'left') === this.rtl() ? 1 : -1;
  }

  private startZoomOut(pan: HTMLElement, side: Side, clientY: number): void {
    const top = pan.getBoundingClientRect().top;
    const y = pan.scrollHeight ? ((pan.scrollTop + clientY - top) / pan.scrollHeight) * 100 : 50;
    this.handoff = { until: performance.now() + ZOOM_OUT_MS };
    this.edgeSide = undefined;
    this.zoomOutFrom.set(this.zoom());
    this.zoomOutOrigin.set(`${side === 'left' ? 0 : 100}% ${y.toFixed(1)}%`);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.zoomOutFrom.set(null), ZOOM_OUT_MS);
    this.zoomChange.emit(1);
  }

  /** Lets go of a zoomed-in pull: the two pages slide on together, or the page springs back. */
  private finishEdge(side: Side, dx: number, dy: number, dtMs: number): void {
    const pan = this.pan()?.nativeElement;
    const width = this.width();
    const dir = this.dirOf(side);
    const result = resolveSwipe({ dx, dy, dtMs, width, zoom: 1, rtl: this.rtl() });
    const wanted = result === (dir === 1 ? 'next' : 'prev');
    clearTimeout(this.timer);
    this.animating.set(true);
    if (!pan || !wanted || !this.hasPage(dir)) {
      this.dragX.set(0);
      this.timer = setTimeout(() => this.animating.set(false), ANIMATION_MS);
      return;
    }
    const neighbor = this.neighbors().find((n) => n.side === side);
    const viewHeight = pan.clientHeight;
    const height = this.viewport().nativeElement.querySelector(`.neighbor[data-side="${side}"] iqra-page-view`)?.getBoundingClientRect().height
      || pan.scrollHeight;
    // The pages move on together, sideways and up or down at once: to the top of the next page, or the bottom of the last.
    const toBottom = dir === -1 && height > viewHeight;
    const tx = side === 'left' ? width + PAGE_GAP_PX : -width - PAGE_GAP_PX;
    const ty = -this.dragTop() + (toBottom ? viewHeight - height : 0);
    this.dragX.set(tx);
    this.dragY.set(ty);
    const target = this.page() + dir;
    this.timer = setTimeout(() => {
      if (neighbor) this.landed.set({ ...neighbor, x: neighbor.x - this.dragXAtRelease + tx, y: this.dragTop() + ty });
      this.landing = { left: side === 'left' ? 'end' : 'start', top: toBottom ? 'bottom' : 'top' };
      this.animating.set(false);
      this.dragX.set(0);
      this.dragY.set(0);
      this.dragTop.set(0);
      clearTimeout(this.landedTimer);
      this.landedTimer = setTimeout(() => this.clearLanded(), 1000);
      this.pageChange.emit(target);
    }, ANIMATION_MS);
  }
  protected up(e: PointerEvent): void {
    this.activeIds.delete(e.pointerId);
    const s = this.start;
    if (e.pointerId !== this.primaryId) return;
    this.start = undefined;
    this.handoff = undefined;
    const side = this.edgeSide;
    this.edgeSide = undefined;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const dtMs = performance.now() - s.t;
    const wasDragging = this.dragging;
    this.dragging = false;

    if (Math.abs(dx) < TAP_MAX_MOVE_PX && Math.abs(dy) < TAP_MAX_MOVE_PX && dtMs < TAP_MAX_MS) {
      this.offset.set(0);
      this.resetFold();
      // A tap on a page is the page view's to interpret (highlight, word, or bars); it re-emits through pageTap.
      if (!(e.target as Element | null)?.closest?.('iqra-page-view')) this.tap.emit();
      return;
    }
    if (this.zoomed()) {
      if (side) {
        this.dragXAtRelease = this.dragX();
        this.finishEdge(side, dx, dy, dtMs);
      }
      return;
    }
    if (!wasDragging) {
      this.offset.set(0);
      return;
    }

    const width = this.width();
    const result = resolveSwipe({ dx, dy, dtMs, width, zoom: this.zoom(), rtl: this.rtl() });
    const dir = result === 'next' ? 1 : result === 'prev' ? -1 : 0;
    if (dir === 0 || !this.hasPage(dir)) {
      this.settle(0);
      return;
    }
    // The next page's slot is on the right in ltr and on the left in rtl.
    const toLeft = this.rtl() ? dir === -1 : dir === 1;
    this.settle(toLeft ? -width : width, this.page() + dir);
  }

  private onText(e: PointerEvent): boolean {
    return !!(e.target as Element | null)?.closest?.('.text-layer [data-item]');
  }

  protected cancel(e: PointerEvent): void {
    this.activeIds.delete(e.pointerId);
    this.start = undefined;
    this.handoff = undefined;
    this.zoomOutFrom.set(null);
    if (this.edgeSide) {
      this.edgeSide = undefined;
      this.dragX.set(0);
    }
    this.dragging = false;
    this.resetFold();
    this.offset.set(0);
  }

  private prepareFold(dx: number, clientY?: number): FoldPaper | undefined {
    const fromRight = dx < 0;
    const current = this.paper()?.fold;
    if (current && (current.pickup.x !== 0) === fromRight) return current;
    const viewport = this.viewport().nativeElement.getBoundingClientRect();
    const page = this.host.nativeElement.querySelector('.slot[data-slot="cur"] iqra-page-view')?.getBoundingClientRect();
    if (!page?.height || !page.width) return undefined;
    const fold = foldPaper(page.width, page.height, clientY === undefined ? page.height : clientY - page.top, fromRight);
    const clip = 'inset(' + [
      page.top - viewport.top, viewport.right - page.right, viewport.bottom - page.bottom, page.left - viewport.left,
    ].map((edge) => Math.max(0, edge) + 'px').join(' ') + ')';
    this.paper.set({ fold, clip });
    return fold;
  }

  private resetFold(): void {
    this.stopFold?.();
    this.stopFold = undefined;
    this.paper.set(null);
    this.foldDelta.set({ x: 0, y: 0 });
  }

  /** Animates the track to `target`, then (for a page turn) emits the new page and resets the track. */
  private settle(target: number, nextPage?: number): void {
    clearTimeout(this.timer);
    if (this.curl()) {
      const paper = nextPage !== undefined ? this.prepareFold(target) : this.paper()?.fold;
      if (!paper || prefersReducedMotion()) {
        this.resetFold();
        if (nextPage !== undefined) this.pageChange.emit(nextPage);
        return;
      }
      this.animating.set(true);
      const end = { x: nextPage === undefined ? 0 : Math.sign(target) * 2 * paper.width, y: 0 };
      this.stopFold = animateFold(this.foldDelta(), end, (delta) => this.foldDelta.set(delta), () => {
        this.animating.set(false);
        this.resetFold();
        if (nextPage !== undefined) this.pageChange.emit(nextPage);
      });
      return;
    }
    this.animating.set(true);
    this.offset.set(target);
    this.timer = setTimeout(() => {
      this.animating.set(false);
      this.offset.set(0);
      if (nextPage !== undefined) this.pageChange.emit(nextPage);
    }, ANIMATION_MS);
  }

  /** Programmatic turn used by keys: slides like a swipe. */
  private turn(dir: 1 | -1): void {
    if (this.animating() || !this.hasPage(dir)) return;
    if (this.zoomed()) {
      // The new page opens at its top, on the side reading starts from.
      this.landing = { left: this.rtl() ? 'end' : 'start', top: 'top' };
      this.pageChange.emit(this.page() + dir);
      return;
    }
    const toLeft = this.rtl() ? dir === -1 : dir === 1;
    const width = this.width();
    this.settle(toLeft ? -width : width, this.page() + dir);
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if (isReaderKeyIgnored(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey || this.tool() !== 'none') return;
    const arrowNext = this.rtl() ? 'ArrowLeft' : 'ArrowRight';
    const arrowPrev = this.rtl() ? 'ArrowRight' : 'ArrowLeft';
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      if (this.zoomed()) {
        // Zoomed: arrows pan the page instead of turning it.
        this.pan()?.nativeElement.scrollBy?.({ left: e.key === 'ArrowRight' ? KEY_SCROLL_PX : -KEY_SCROLL_PX });
        e.preventDefault();
        return;
      }
      this.turn(e.key === arrowNext ? 1 : -1);
      e.preventDefault();
    } else if (e.key === 'PageDown') {
      this.turn(1);
      e.preventDefault();
    } else if (e.key === 'PageUp') {
      this.turn(-1);
      e.preventDefault();
    } else if (e.key === ' ') {
      this.turn(e.shiftKey ? -1 : 1);
      e.preventDefault();
    }
  }
}
