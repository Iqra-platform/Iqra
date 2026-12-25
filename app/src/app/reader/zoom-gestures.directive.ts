import { Directive, HostListener, OnDestroy, inject, input, output } from '@angular/core';
import { isReaderKeyIgnored } from './keys';
import { SelectionService } from './selection.service';
import { pinchZoom, toggleFit, wheelZoom, zoomIn, zoomOut } from './zoom';

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_PX = 30;
const TAP_MAX_MOVE_PX = 6;
const WHEEL_SETTLE_MS = 140;

type View = 'page' | 'reflow';

export interface ZoomPreview {
  /** Absolute target zoom during the active gesture. */
  zoom: number;
  /** Relative scale factor = zoom / baseZoom. */
  scale: number;
  /** Pinch midpoint or cursor coordinates at gesture start (viewport client coords). */
  startX: number;
  startY: number;
  /** Current pinch midpoint or cursor coordinates (viewport client coords). */
  clientX: number;
  clientY: number;
}

export interface ZoomCommit {
  zoom: number;
  startX?: number;
  startY?: number;
  clientX?: number;
  clientY?: number;
}

/** Pinch, ctrl+wheel, double-tap and Ctrl+=/-/0 zooming for the container it is placed on. */
@Directive({ selector: '[iqraZoomGestures]' })
export class ZoomGesturesDirective implements OnDestroy {
  readonly zoom = input<number>(1);
  readonly view = input<View>('page');
  readonly lastCustomZoom = input<number>(1);
  /** True while a drawing tool owns the pointer: no pinch and no double-tap zoom. */
  readonly suspended = input(false);
  readonly zoomPreview = output<ZoomPreview | null>();
  readonly zoomCommit = output<ZoomCommit>();
  readonly zoomChange = output<number>();

  private readonly selection = inject(SelectionService, { optional: true });
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinch: {
    startZoom: number;
    startDist: number;
    startX: number;
    startY: number;
    lastZoom: number;
    lastX: number;
    lastY: number;
  } | undefined;
  private wheelGesture: {
    baseZoom: number;
    targetZoom: number;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    timer: ReturnType<typeof setTimeout>;
  } | undefined;
  private pendingPreview: ZoomPreview | undefined;
  private frame: number | ReturnType<typeof setTimeout> | undefined;
  private press: { id: number; x: number; y: number } | undefined;
  private lastTap: { x: number; y: number; t: number } | undefined;

  ngOnDestroy(): void {
    this.cancelFrame();
    this.clearWheelTimer();
  }

  private dist(): number {
    const [a, b] = [...this.touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private midpoint(): { x: number; y: number } {
    const [a, b] = [...this.touches.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private cancelFrame(): void {
    if (this.frame === undefined) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame as number);
    clearTimeout(this.frame as ReturnType<typeof setTimeout>);
    this.frame = undefined;
    this.pendingPreview = undefined;
  }

  private clearWheelTimer(): void {
    if (!this.wheelGesture) return;
    clearTimeout(this.wheelGesture.timer);
    this.wheelGesture = undefined;
  }

  private emitPreviewThrottled(preview: ZoomPreview): void {
    this.pendingPreview = preview;
    if (this.frame !== undefined) return;
    const flush = () => {
      this.frame = undefined;
      if (this.pendingPreview !== undefined) this.zoomPreview.emit(this.pendingPreview);
      this.pendingPreview = undefined;
    };
    this.frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(flush) : setTimeout(flush, 16);
  }

  private commit(commit: ZoomCommit): void {
    this.zoomCommit.emit(commit);
    this.zoomChange.emit(commit.zoom);
  }

  private endPinch(): void {
    const p = this.pinch;
    if (!p) return;
    this.pinch = undefined;
    this.cancelFrame();
    this.zoomPreview.emit(null);
    if (Math.abs(p.lastZoom - p.startZoom) > 0.001) {
      this.commit({ zoom: p.lastZoom, startX: p.startX, startY: p.startY, clientX: p.lastX, clientY: p.lastY });
    }
  }

  private flushWheel(): void {
    const w = this.wheelGesture;
    if (!w) return;
    this.wheelGesture = undefined;
    this.cancelFrame();
    this.zoomPreview.emit(null);
    if (Math.abs(w.targetZoom - w.baseZoom) > 0.001) {
      this.commit({ zoom: w.targetZoom, startX: w.startX, startY: w.startY, clientX: w.clientX, clientY: w.clientY });
    }
  }

  @HostListener('pointerdown', ['$event'])
  protected down(e: PointerEvent): void {
    // While text is selected, touches belong to the selection (handles, taps): no pinch and no double-tap zoom.
    if (this.suspended() || this.selection?.active()) {
      this.press = undefined;
      this.lastTap = undefined;
      return;
    }
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        if (this.wheelGesture) this.flushWheel();
        const mid = this.midpoint();
        const startZoom = this.zoom();
        this.pinch = {
          startZoom,
          startDist: Math.max(1, this.dist()),
          startX: mid.x,
          startY: mid.y,
          lastZoom: startZoom,
          lastX: mid.x,
          lastY: mid.y,
        };
        this.press = undefined;
        this.lastTap = undefined;
        return;
      }
    }
    this.press = this.touches.size > 1 ? undefined : { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  @HostListener('pointermove', ['$event'])
  protected move(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (t) {
      t.x = e.clientX;
      t.y = e.clientY;
    }
    if (this.pinch && this.touches.size >= 2) {
      const target = pinchZoom(this.pinch.startZoom, this.pinch.startDist, this.dist());
      const mid = this.midpoint();
      this.pinch.lastZoom = target;
      this.pinch.lastX = mid.x;
      this.pinch.lastY = mid.y;
      this.emitPreviewThrottled({
        zoom: target,
        scale: target / this.pinch.startZoom,
        startX: this.pinch.startX,
        startY: this.pinch.startY,
        clientX: mid.x,
        clientY: mid.y,
      });
    }
  }

  @HostListener('pointerup', ['$event'])
  protected up(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.endPinch();
    const p = this.press;
    this.press = undefined;
    if (!p || p.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_MAX_MOVE_PX) {
      this.lastTap = undefined;
      return;
    }
    const now = performance.now();
    const prev = this.lastTap;
    if (prev && now - prev.t <= DOUBLE_TAP_MS && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= DOUBLE_TAP_PX) {
      this.lastTap = undefined;
      const target = toggleFit(this.zoom(), this.lastCustomZoom());
      this.commit({ zoom: target, startX: e.clientX, startY: e.clientY, clientX: e.clientX, clientY: e.clientY });
    } else {
      this.lastTap = { x: e.clientX, y: e.clientY, t: now };
    }
  }

  @HostListener('pointercancel', ['$event'])
  protected cancel(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.endPinch();
    this.press = undefined;
  }

  @HostListener('wheel', ['$event'])
  protected wheel(e: WheelEvent): void {
    if (!e.ctrlKey || e.deltaY === 0) return;
    e.preventDefault();
    if (this.view() === 'reflow') {
      const target = e.deltaY < 0 ? zoomIn(this.zoom(), 'reflow') : zoomOut(this.zoom(), 'reflow');
      this.commit({ zoom: target });
      return;
    }
    const baseZoom = this.wheelGesture?.baseZoom ?? this.zoom();
    const current = this.wheelGesture?.targetZoom ?? this.zoom();
    const startX = this.wheelGesture?.startX ?? e.clientX;
    const startY = this.wheelGesture?.startY ?? e.clientY;
    const targetZoom = wheelZoom(current, e.deltaY, e.deltaMode, 'page');
    if (this.wheelGesture) clearTimeout(this.wheelGesture.timer);
    const timer = setTimeout(() => this.flushWheel(), WHEEL_SETTLE_MS);
    this.wheelGesture = {
      baseZoom,
      targetZoom,
      startX,
      startY,
      clientX: e.clientX,
      clientY: e.clientY,
      timer,
    };
    this.emitPreviewThrottled({
      zoom: targetZoom,
      scale: targetZoom / baseZoom,
      startX,
      startY,
      clientX: e.clientX,
      clientY: e.clientY,
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected key(e: KeyboardEvent): void {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || isReaderKeyIgnored(e)) return;
    let target: number;
    if (e.key === '=' || e.key === '+') {
      target = zoomIn(this.zoom(), this.view());
    } else if (e.key === '-') {
      target = zoomOut(this.zoom(), this.view());
    } else if (e.key === '0') {
      target = 1;
    } else {
      return;
    }
    e.preventDefault();
    if (this.wheelGesture) {
      this.clearWheelTimer();
      this.cancelFrame();
      this.zoomPreview.emit(null);
    }
    this.commit({ zoom: target });
  }
}
