import { Component, inject } from '@angular/core';
import { COPY } from './copy';
import { ToastService } from './toast.service';

@Component({
  selector: 'f-toast',
  template: `
    @if (toast.current(); as t) {
      <div class="toast" [class.error]="t.tone === 'error'" [attr.role]="t.tone === 'error' ? 'alert' : 'status'" aria-live="polite">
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
      transform: translateX(-50%);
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
}
