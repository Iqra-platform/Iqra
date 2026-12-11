import { Component, inject, signal } from '@angular/core';
import { COPY } from './copy';
import { ToastService } from './toast.service';

@Component({
  selector: 'f-toast',
  template: `
    @if (toast.current(); as t) {
      <div
        class="toast"
        data-testid="toast"
        [class.error]="t.tone === 'error'"
        [class.dragging]="dragging()"
        [style.--dx.px]="dx()"
        [style.opacity]="1 - Math.min(Math.abs(dx()) / 240, 0.6)"
        [attr.role]="t.tone === 'error' ? 'alert' : 'status'"
        aria-live="polite"
        (pointerdown)="onDown($event)"
        (pointermove)="onMove($event)"
        (pointerup)="onUp()"
        (pointercancel)="reset()"
      >
        <span dir="auto">{{ t.message }}</span>
        @if (t.undo) {
          <button type="button" (click)="toast.undo()">{{ t.actionLabel ?? undoLabel }}</button>
        }
        @if (t.extra; as x) {
          <button type="button" data-testid="toast-extra" (click)="toast.runExtra()">{{ x.label }}</button>
        }
        @if (t.tone === 'error' && !t.undo && !t.extra) {
          <button type="button" data-testid="toast-close" (click)="toast.dismiss()">{{ closeLabel }}</button>
        }
      </div>
    }
  `,
  styles: `
    :host { display: contents; }
    .toast {
      position: fixed;
      left: 50%;
      bottom: calc(82px + env(safe-area-inset-bottom, 0px));
      transform: translateX(calc(-50% + var(--dx, 0px)));
      transition: transform 160ms ease-out, opacity 160ms ease-out;
      touch-action: pan-y;
      user-select: none;
      cursor: grab;
      z-index: 40;
      display: flex;
      align-items: center;
      gap: 10px;
      max-width: calc(100% - 32px);
      padding-block: 10px;
      padding-inline: 16px 10px;
      border-radius: var(--radius-control);
      background: var(--tool-bg);
      color: var(--tool-fg);
      font-size: 13.5px;
      white-space: nowrap;
      box-shadow: var(--shadow);
      animation: toast-in var(--motion-toast) ease-out;
    }
    .toast span {
      overflow: hidden;
      text-overflow: ellipsis;
      padding-inline-end: 6px;
    }
    .toast.error { align-items: flex-start; width: min(480px, calc(100% - 32px)); white-space: normal; line-height: 1.55; }
    .toast.error span { overflow: visible; padding-block: 8px; }
    .toast button {
      flex: none;
      min-width: 40px;
      min-height: 40px;
      padding: 4px 8px;
      border: 0;
      border-radius: 8px;
      background: none;
      color: var(--undo);
      font-weight: 600;
    }
    .toast.dragging { transition: none; cursor: grabbing; }
    @keyframes toast-in {
      from { opacity: 0; transform: translate(-50%, 6px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }
  `,
})
export class ToastComponent {
  protected readonly toast = inject(ToastService);
  protected readonly undoLabel = COPY.common.undo;
  protected readonly closeLabel = COPY.common.close;
  protected readonly Math = Math;

  /** How far the toast has been dragged sideways, in px. */
  protected readonly dx = signal(0);
  protected readonly dragging = signal(false);
  private startX: number | null = null;

  protected onDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.startX = event.clientX;
  }

  protected onMove(event: PointerEvent): void {
    if (this.startX === null) return;
    const dx = event.clientX - this.startX;
    if (!this.dragging() && Math.abs(dx) < DRAG_START_PX) return;
    if (!this.dragging()) {
      this.dragging.set(true);
      (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
    }
    this.dx.set(dx);
  }

  /** A drag past the threshold, either way, dismisses the toast; a shorter one springs back. */
  protected onUp(): void {
    const dismiss = this.dragging() && Math.abs(this.dx()) >= SWIPE_DISMISS_PX;
    this.reset();
    if (dismiss) this.toast.dismiss();
  }

  protected reset(): void {
    this.startX = null;
    this.dragging.set(false);
    this.dx.set(0);
  }
}

/** Movement before a press counts as a drag, so a tap on Undo still works. */
const DRAG_START_PX = 8;
/** Sideways distance that dismisses the toast. */
export const SWIPE_DISMISS_PX = 64;
