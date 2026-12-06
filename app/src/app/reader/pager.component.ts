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
import type { PageRenderer } from './pdf-session';
import { SelectionService } from './selection.service';
import { annotationsByPage } from './annotations-by-page';

const SWIPE_MAX_ZOOM = 1.05;
const ANIMATION_MS = PAGE_CURL_MS;
const TAP_MAX_MOVE_PX = 6;
const TAP_MAX_MS = 300;
const EDGE_RESISTANCE = 0.3;
const KEY_SCROLL_PX = 60;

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
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up($event)"
      (pointercancel)="cancel($event)"
    >
      @if (zoomed()) {
        <div #pan class="pan">
          <iqra-page-view
            [renderer]="renderer()"
            [page]="page()"
            [fitWidthPx]="width()"
            [zoom]="zoom()"
            [theme]="theme()"
            [annotations]="onPage(page())"
            [flashId]="flashId()"
            [areaTool]="tool() === 'area'"
            (areaDrawn)="areaDrawn.emit($event)"
            (annotationTap)="annotationTap.emit($event)"
            (linkJump)="linkJump.emit($event)"
            (rendered)="alignLink()"
            (pageTap)="tap.emit()"
          />
        </div>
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
                <iqra-page-view
                  [renderer]="renderer()"
                  [page]="slot.page"
                  [withText]="slot.role === 'cur'"
                  [fold]="slot.role === 'cur' ? fold() : null"
                  [fitWidthPx]="width()"
                  [zoom]="zoom()"
                  [theme]="theme()"
                  [annotations]="onPage(slot.page)"
                  [flashId]="flashId()"
                  [areaTool]="tool() === 'area'"
                  (areaDrawn)="areaDrawn.emit($event)"
                  (annotationTap)="annotationTap.emit($event)"
                  (linkJump)="linkJump.emit($event)"
                  (rendered)="slot.role === 'cur' && alignLink()"
                  (pageTap)="tap.emit()"
                />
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
    /* Zoomed: the browser may pan but never pinch-zooms the whole app (that is the directive's job). */
    .viewport.zoomed { touch-action: pan-x pan-y; }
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
    .pan { box-sizing: border-box; width: 100%; height: 100%; overflow: auto; touch-action: pan-x pan-y; }
  `,
})
export class PagerComponent implements OnDestroy {
  readonly renderer = input.required<PageRenderer>();
  readonly page = input.required<number>();
  readonly zoom = input<number>(1);
  readonly rtl = input<boolean>(false);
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
    // Switching between the zoomed and unzoomed templates destroys the element that got the pointer's up/cancel.
    effect(() => {
      this.zoomed();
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
    this.observer?.disconnect();
    this.stopFold?.();
  }

  alignNextRender(): void {
    this.aligned = undefined;
    afterNextRender(() => this.alignLink(), { injector: this.injector });
  }

  protected alignLink(): void {
    const page = this.page();
    const offset = this.placeOffset();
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
    if (!this.start || this.zoomed() || e.pointerId !== this.primaryId || this.activeIds.size > 1) return;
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

  protected up(e: PointerEvent): void {
    this.activeIds.delete(e.pointerId);
    const s = this.start;
    if (e.pointerId !== this.primaryId) return;
    this.start = undefined;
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
    if (this.zoomed() || !wasDragging) {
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
      const pan = this.pan()?.nativeElement;
      if (pan) pan.scrollTop = pan.scrollLeft = 0;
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
