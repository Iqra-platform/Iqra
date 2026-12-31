import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { COPY } from './copy';
import { SheetStack } from './sheet-stack.service';
import { icon } from './icons';

const DIALOG_MIN_WIDTH = 720;
const DISMISS_DISTANCE = 72;
let nextId = 0;
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

@Component({
  selector: 'f-sheet',
  template: `
    <div class="scrim" [class.open]="open()" [style.z-index]="layer()" (click)="closed.emit()"></div>
    <div
      #panel
      class="panel"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="titleId"
      [attr.aria-hidden]="open() ? null : 'true'"
      [attr.inert]="open() ? null : ''"
      [class.open]="open()"
      [class.tall]="tall()"
      [class.dialog]="wide()"
      [class.roomy]="roomyDesktop()"
      [class.dragging]="dragging()"
      [style.--sheet-drag]="dragY() + 'px'"
      [style.z-index]="layer() + 1"
      (pointerdown)="startPointer($event)" (pointermove)="movePointer($event)"
      (pointerup)="endPointer($event)" (pointercancel)="cancelPointer($event)" (lostpointercapture)="cancelPointer($event)"
      (touchstart)="startTouch($event)" (touchmove)="moveTouch($event)"
      (touchend)="finishDrag()" (touchcancel)="cancelDrag()"
    >
      <div class="sheet-top" [class.desktop-swipe]="desktopSwipeToClose()">
        <div class="grab" aria-hidden="true"></div>
        <header class="head" [class.compact]="hideTitle()">
          <div class="heading">
            <h3 [id]="titleId" [class.sr-only]="hideTitle()">{{ title() }}</h3>
            <ng-content select="[sheet-title-action]" />
          </div>
          <button type="button" class="close" [attr.aria-label]="closeLabel" (click)="closed.emit()">
            <span [innerHTML]="closeIcon"></span>
          </button>
        </header>
      </div>
      <div class="body">
        <ng-content />
      </div>
      <footer class="foot">
        <ng-content select="[sheet-foot]" />
      </footer>
    </div>
  `,
  styles: `
    .scrim, .panel { transition-duration: var(--motion-sheet); }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 30;
      background: color-mix(in srgb, #000 36%, transparent);
      opacity: 0;
      pointer-events: none;
      transition-property: opacity;
    }
    .scrim.open { opacity: 1; pointer-events: auto; }

    .panel {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 31;
      display: flex;
      flex-direction: column;
      max-height: 90vh;
      background: var(--surface);
      color: var(--fg);
      border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
      padding-bottom: env(safe-area-inset-bottom, 0px);
      transform: translateY(100%);
      visibility: hidden;
      transition-property: transform, visibility;
    }
    .panel.open { transform: none; visibility: visible; }
    .panel.tall { height: 86vh; }

    .panel.dialog {
      top: 50%;
      bottom: auto;
      left: 50%;
      right: auto;
      width: min(480px, calc(100vw - 32px));
      max-height: 80vh;
      border-radius: var(--radius-card);
      box-shadow: var(--shadow);
      transform: translate(-50%, -50%) scale(0.98);
      opacity: 0;
      transition-property: transform, opacity, visibility;
    }
    :host-context([data-wide-web]) .panel.dialog.roomy {
      width: min(640px, calc(100vw - 48px));
      max-height: 85dvh;
    }
    :host-context([data-wide-web]) .panel.dialog.roomy.tall {
      width: min(760px, calc(100vw - 48px));
    }
    .panel.dialog.open { transform: translate(-50%, -50%); opacity: 1; }
    .panel.open.dragging { transform: translateY(var(--sheet-drag)); }
    .panel.dialog.open.dragging { transform: translate(-50%, calc(-50% + var(--sheet-drag))); }
    .panel.dialog .grab { display: none; }
    .panel.dragging { transition-duration: 0s; }
    .sheet-top { display: flow-root; flex: none; }
    .panel:not(.dialog) .sheet-top, .sheet-top.desktop-swipe { cursor: grab; }
    .panel.dialog .sheet-top.desktop-swipe { touch-action: none; }

    .grab {
      width: 38px;
      height: 4px;
      margin: 8px auto 2px;
      border-radius: 4px;
      background: var(--line);
      flex: none;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 10px 10px var(--gutter);
    }
    .head.compact { padding: 8px 10px 0 var(--gutter); }
    .heading { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .head h3 { margin: 0; font-size: 17px; font-weight: 600; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
      overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
    }
    .close {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      flex: none;
      border: 0;
      border-radius: var(--radius-control);
      background: none;
    }
    .close:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
    .body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior-y: contain;
      padding: 0 var(--gutter) 16px;
    }
    .foot {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 10px 14px 14px;
      border-top: 1px solid var(--line);
    }
    .foot:empty { display: none; }
  `,
})
export class SheetComponent {
  readonly open = input(false);
  readonly title = input('');
  readonly hideTitle = input(false);
  readonly tall = input(false);
  readonly roomyDesktop = input(false);
  readonly desktopSwipeToClose = input(false);
  readonly closed = output<void>();

  protected readonly titleId = `sheet-title-${nextId++}`;
  protected readonly closeLabel = COPY.common.close;
  protected readonly closeIcon: SafeHtml;
  protected readonly wide = signal(window.innerWidth >= DIALOG_MIN_WIDTH);
  protected readonly dragY = signal(0);
  protected readonly dragging = signal(false);
  private drag: { x: number; y: number; pointerId?: number } | undefined;
  private readonly stack = inject(SheetStack);
  private readonly dismiss = () => this.closed.emit();
  protected readonly layer = () => 30 + 2 * Math.max(0, this.stack.indexOf(this.dismiss));

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly injector = inject(Injector);

  constructor() {
    // Icon markup is a static constant from icons.ts, so bypassing the sanitizer is safe.
    this.closeIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('x', 20));

    effect((onCleanup) => {
      if (this.open()) {
        onCleanup(this.stack.add(this.dismiss));
        afterNextRender(() => this.focusFirstInBody(), { injector: this.injector });
      } else {
        this.resetDrag();
      }
    });
  }

  protected startPointer(event: PointerEvent): void {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
    if (this.canStart(event.target)) {
      this.drag = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    }
  }

  protected movePointer(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId) return;
    if (this.moveDrag(event.clientX, event.clientY)) {
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
      event.preventDefault();
    }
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
    if (!this.canStart(event.target)) return;
    const touch = event.touches[0];
    this.drag = { x: touch.clientX, y: touch.clientY };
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

  private canStart(target: EventTarget | null): boolean {
    if (!this.open() || !this.stack.isTop(this.dismiss) || !(target instanceof Element)) return false;
    if (this.wide() && !(this.desktopSwipeToClose() && target.closest('.sheet-top'))) return false;
    if (target.closest('button, a, input, textarea, select, label, summary, [contenteditable], [tabindex], [role="button"]')) return false;
    const panel = this.panel().nativeElement;
    for (let element: Element | null = target; element && element !== panel; element = element.parentElement) {
      if (element.scrollTop > 0) return false;
    }
    return true;
  }

  private moveDrag(x: number, y: number): boolean {
    if (!this.drag) return false;
    const down = y - this.drag.y;
    const across = Math.abs(x - this.drag.x);
    if (!this.dragging()) {
      if (Math.max(Math.abs(down), across) < 8) return false;
      if (down <= across) {
        this.resetDrag();
        return false;
      }
      this.dragging.set(true);
    }
    this.dragY.set(Math.max(0, down));
    return true;
  }

  protected finishDrag(): void {
    const dismiss = this.dragY() >= DISMISS_DISTANCE;
    this.resetDrag();
    if (dismiss) this.dismiss();
  }

  protected cancelDrag(): void {
    this.resetDrag();
  }

  private resetDrag(): void {
    this.drag = undefined;
    this.dragging.set(false);
    this.dragY.set(0);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.stack.isTop(this.dismiss)) this.dismiss();
  }

  @HostListener('window:resize')
  protected onResize(): void {
    this.wide.set(window.innerWidth >= DIALOG_MIN_WIDTH);
  }

  private focusFirstInBody(): void {
    const body = this.panel().nativeElement.querySelector('.body');
    body?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }
}
