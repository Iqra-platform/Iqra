import { Directive, ElementRef, inject, input, output } from '@angular/core';

/** Which way the finger moved, in reading direction: toward the start edge or the end edge of the line. */
export type SwipeSide = 'start' | 'end';

const LOCK_PX = 10;
const TRIGGER_RATIO = 0.32;
const TRIGGER_MAX_PX = 120;

/**
 * Horizontal swipe on a touch card. It sets `--swipe-x` (px) and `data-swipe` on the host while dragging so the card can
 * slide over its action layer, and emits `swiped` once the drag passes the threshold. Vertical drags scroll the page as
 * usual (the host gets `touch-action: pan-y`), and mouse pointers are ignored so text stays selectable on desktop.
 */
@Directive({
  selector: '[iqraSwipeActions]',
  host: {
    '[style.touch-action]': "enabled() ? 'pan-y' : null",
    '(pointerdown)': 'down($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'up($event)',
    '(pointercancel)': 'reset()',
  },
})
export class SwipeActionsDirective {
  readonly enabled = input(true, { alias: 'iqraSwipeActions' });
  readonly swiped = output<SwipeSide>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private start: { x: number; y: number; id: number } | null = null;
  private horizontal = false;
  private dx = 0;

  protected down(e: PointerEvent): void {
    if (!this.enabled() || e.pointerType === 'mouse' || !e.isPrimary) return;
    this.start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    this.horizontal = false;
    this.dx = 0;
  }

  protected move(e: PointerEvent): void {
    if (!this.start || e.pointerId !== this.start.id) return;
    const dx = e.clientX - this.start.x;
    const dy = e.clientY - this.start.y;
    if (!this.horizontal) {
      if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx)) return this.reset();
      if (Math.abs(dx) < LOCK_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      // Touch pointers are already captured by the touched element, so no capture call is needed.
      this.horizontal = true;
    }
    this.dx = dx;
    this.host.style.setProperty('--swipe-x', `${dx}px`);
    this.host.dataset['swipe'] = this.side(dx);
    this.host.dataset['swipeArmed'] = this.passed(dx) ? 'true' : 'false';
  }

  protected up(e: PointerEvent): void {
    if (!this.start || e.pointerId !== this.start.id) return;
    const dx = this.dx;
    const fire = this.horizontal && this.passed(dx);
    this.reset();
    if (fire) this.swiped.emit(this.side(dx));
  }

  protected reset(): void {
    this.start = null;
    this.horizontal = false;
    this.dx = 0;
    this.host.style.removeProperty('--swipe-x');
    delete this.host.dataset['swipe'];
    delete this.host.dataset['swipeArmed'];
  }

  private passed(dx: number): boolean {
    return Math.abs(dx) >= Math.min(TRIGGER_MAX_PX, this.host.clientWidth * TRIGGER_RATIO);
  }

  /** Moving right is toward the end in left-to-right text and toward the start in right-to-left text. */
  private side(dx: number): SwipeSide {
    const rtl = getComputedStyle(this.host).direction === 'rtl';
    return (dx > 0) !== rtl ? 'end' : 'start';
  }
}
