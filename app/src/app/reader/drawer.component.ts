import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { SheetStack } from '../ui/sheet-stack.service';
import { icon } from '../ui/icons';
import { CHROME_COPY } from './chrome-copy';

/** From this width the drawer docks beside the page without a scrim or a focus trap. */
export const DRAWER_DOCK_MIN_WIDTH = 900;
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let nextId = 0;

/**
 * A panel below the header. Wide screens dock a 380 px panel over the left page edge (the right edge, beside the
 * reader toolbar, in a right-to-left book); narrow ones slide it in from the right with a scrim and trap focus.
 */
@Component({
  selector: 'iqra-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scrim" [class.open]="open() && narrow()" (click)="closed.emit()"></div>
    <aside
      #panel
      class="panel"
      role="dialog"
      [attr.aria-modal]="narrow() ? 'true' : null"
      [attr.aria-labelledby]="titleId"
      [attr.aria-hidden]="open() ? null : 'true'"
      [attr.inert]="open() ? null : ''"
      [class.open]="open()"
      [class.left]="onLeft()"
      [class.dragging]="offset() !== null"
      [style.translate]="offset()"
      (pointerdown)="startPointer($event)" (pointermove)="movePointer($event)"
      (pointerup)="endPointer($event)" (pointercancel)="cancelPointer($event)" (lostpointercapture)="cancelPointer($event)"
      (touchstart)="startTouch($event)" (touchmove)="moveTouch($event)"
      (touchend)="finishDrag()" (touchcancel)="resetDrag()"
    >
      <header class="head">
        <h3 [id]="titleId">{{ title() }}</h3>
        <button type="button" class="close" [attr.aria-label]="chrome.closePanel" data-shortcut="Esc" (click)="closed.emit()">
          <span [innerHTML]="closeIcon"></span>
        </button>
      </header>
      <div class="body"><ng-content /></div>
    </aside>
  `,
  styles: `
    :host { display: contents; }
    .scrim { position: absolute; top: var(--reader-header-h, 52px); bottom: 0; left: 0; right: var(--reader-toolbar-w, 52px); z-index: 20; background: color-mix(in srgb, #000 36%, transparent); opacity: 0; pointer-events: none; transition: opacity 220ms; }
    .scrim.open { opacity: 1; pointer-events: auto; }
    .panel {
      position: absolute; top: var(--reader-header-h, 52px); bottom: 0; right: var(--reader-toolbar-w, 52px); z-index: 21;
      display: flex; flex-direction: column; box-sizing: border-box;
      width: min(88vw, 420px, calc(100vw - var(--reader-toolbar-w, 52px)));
      background: var(--surface); color: var(--fg); border-inline-start: 1px solid var(--line); box-shadow: var(--shadow);
      transform: translateX(105%); visibility: hidden; transition: transform 220ms cubic-bezier(.2, .8, .2, 1), translate 220ms ease-out, visibility 220ms;
    }
    .panel.dragging { transition: none; }
    .panel.open { transform: none; visibility: visible; }
    .panel.left { right: auto; left: 0; transform: translateX(-105%); border-inline-start: 0; border-inline-end: 1px solid var(--line); }
    .panel.left.open { transform: none; }
    @media (min-width: 900px) { .panel { width: 380px; } }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px 6px 8px var(--gutter); }
    .head h3 { margin: 0; font-size: 17px; font-weight: 600; }
    .close { display: grid; place-items: center; width: 40px; height: 40px; flex: none; padding: 0; border: 0; border-radius: var(--radius-control); background: none; color: inherit; cursor: pointer; }
    .close:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
    .close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .body { flex: 1; min-height: 0; overflow-y: auto; padding: 0 var(--gutter) 16px; }
    @media (prefers-reduced-motion: reduce) { .scrim, .panel { transition: none; } }
  `,
})
export class DrawerComponent {
  readonly open = input(false);
  readonly title = input('');
  /** Kept for callers; the docked panel is always on the left. */
  readonly rtl = input(false);
  readonly closed = output<void>();

  protected readonly chrome = CHROME_COPY;
  protected readonly titleId = `drawer-title-${nextId++}`;
  protected readonly closeIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('x', 20));
  protected readonly narrow = signal(window.innerWidth < DRAWER_DOCK_MIN_WIDTH);

  protected readonly onLeft = computed(() => !this.narrow());

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly injector = inject(Injector);
  private opener: HTMLElement | null = null;
  private readonly stack = inject(SheetStack);
  private readonly dismiss = () => this.closed.emit();
  protected readonly offset = signal<string | null>(null);
  private drag?: { x: number; y: number; pointerId?: number; canGoDown: boolean; axis?: 'x' | 'y' };
  private distance = 0;

  constructor() {
    effect((onCleanup) => {
      const open = this.open();
      untracked(() => {
        if (open) {
          onCleanup(this.stack.add(this.dismiss));
          this.opener = document.activeElement as HTMLElement | null;
          afterNextRender(() => this.focusFirst(), { injector: this.injector });
        } else if (this.opener) {
          this.resetDrag();
          // Give focus back to what opened the drawer, unless the user has already gone elsewhere.
          const el = this.opener;
          this.opener = null;
          const active = document.activeElement;
          if (el.isConnected && (!active || active === document.body || this.panel().nativeElement.contains(active))) el.focus();
        }
      });
    });
  }

  @HostListener('document:keydown.escape', ['$event'])
  protected onEscape(e: Event): void {
    if (!this.stack.isTop(this.dismiss) || e.defaultPrevented) return;
    this.closed.emit();
    e.preventDefault();
  }

  protected startPointer(event: PointerEvent): void {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
    this.startDrag(event.target, event.clientX, event.clientY, event.pointerId);
  }

  protected movePointer(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId || !this.moveDrag(event.clientX, event.clientY)) return;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  protected endPointer(event: PointerEvent): void {
    if (this.drag?.pointerId === event.pointerId) this.finishDrag();
  }

  protected cancelPointer(event: PointerEvent): void {
    if (this.drag?.pointerId === event.pointerId) this.resetDrag();
  }

  protected startTouch(event: TouchEvent): void {
    if (event.touches.length !== 1) {
      this.resetDrag();
      return;
    }
    const touch = event.touches[0];
    this.startDrag(event.target, touch.clientX, touch.clientY);
  }

  protected moveTouch(event: TouchEvent): void {
    if (!this.drag || this.drag.pointerId !== undefined) return;
    if (!event.cancelable || event.touches.length !== 1) {
      this.resetDrag();
      return;
    }
    const touch = event.touches[0];
    if (this.moveDrag(touch.clientX, touch.clientY)) event.preventDefault();
  }

  private startDrag(target: EventTarget | null, x: number, y: number, pointerId?: number): void {
    if (!this.narrow() || !this.stack.isTop(this.dismiss) || !(target instanceof Element) ||
        target.closest('button, a, input, textarea, select, label, summary, [contenteditable], [tabindex], [role="button"]')) return;
    const body = target.closest<HTMLElement>('.body');
    this.drag = { x, y, pointerId, canGoDown: !body || body.scrollTop <= 0 };
  }

  private moveDrag(x: number, y: number): boolean {
    const drag = this.drag;
    if (!drag) return false;
    const dx = x - drag.x;
    const dy = y - drag.y;
    if (!drag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return false;
      if (dx > Math.abs(dy)) drag.axis = 'x';
      else if (drag.canGoDown && dy > Math.abs(dx)) drag.axis = 'y';
      else {
        this.resetDrag();
        return false;
      }
    }
    this.distance = Math.max(0, drag.axis === 'x' ? dx : dy);
    this.offset.set(drag.axis === 'x' ? this.distance + 'px 0' : '0 ' + this.distance + 'px');
    return true;
  }

  protected finishDrag(): void {
    const close = this.distance >= 72;
    this.resetDrag();
    if (close) this.dismiss();
  }

  protected resetDrag(): void {
    this.drag = undefined;
    this.distance = 0;
    this.offset.set(null);
  }

  @HostListener('window:resize')
  protected onResize(): void {
    this.narrow.set(window.innerWidth < DRAWER_DOCK_MIN_WIDTH);
  }

  /** Narrow screens keep Tab inside the drawer while it is open. */
  @HostListener('document:keydown', ['$event'])
  protected onTab(ev: KeyboardEvent): void {
    if (ev.key !== 'Tab' || !this.open() || !this.narrow()) return;
    const items = Array.from(this.panel().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[hidden], [inert]'));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = !!active && this.panel().nativeElement.contains(active);
    if (ev.shiftKey && (active === first || !inside)) {
      last.focus();
      ev.preventDefault();
    } else if (!ev.shiftKey && (active === last || !inside)) {
      first.focus();
      ev.preventDefault();
    }
  }

  private focusFirst(): void {
    const body = this.panel().nativeElement.querySelector('.body');
    body?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }
}
