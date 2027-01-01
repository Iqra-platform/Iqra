import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SheetComponent } from '../../ui/sheet.component';
import { ViewportLayout } from '../../core/viewport-layout';
import { COPY } from '../../ui/copy';
import type { SortKey, LibraryState } from '../../books/library/library-query';
import { SORTS } from './library-state';

const MENU_WIDTH = 220;

/** The Sort sheet (mobile) or anchored dropdown menu (wide web): one row per sort key. The current key shows its direction. */
@Component({
  selector: 'iqra-sort-menu',
  imports: [SheetComponent, NgTemplateOutlet],
  template: `
    <ng-template #sortBody>
      <ul class="menu">
        @for (key of keys; track key) {
          <li>
            <button
              type="button"
              class="opt"
              [attr.role]="useDropdown() ? 'menuitem' : null"
              [attr.aria-current]="key === sort() ? 'true' : null"
              (click)="choose.emit(key)"
            >
              <span>{{ labels[key] }}</span>
              @if (key === sort()) {
                <span class="arrow" aria-hidden="true">{{ dir() === 'desc' ? '↓' : '↑' }}</span>
              }
            </button>
          </li>
        }
      </ul>
    </ng-template>

    @if (useDropdown()) {
      @if (open()) {
        <div
          #popover
          class="popover"
          role="menu"
          data-testid="sort-popover"
          [attr.aria-label]="copy.sortBy"
          [style.top.px]="pos().top"
          [style.left.px]="pos().left"
          [style.width.px]="pos().width"
          [style.max-height.px]="pos().maxHeight"
        >
          <ng-container [ngTemplateOutlet]="sortBody" />
        </div>
      }
    } @else {
      <f-sheet [roomyDesktop]="true" [open]="open()" [title]="copy.sortBy" (closed)="closed.emit()">
        <ng-container [ngTemplateOutlet]="sortBody" />
      </f-sheet>
    }
  `,
  styles: `
    .popover {
      position: fixed;
      z-index: 45;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow);
      overflow-y: auto;
    }
    .menu { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
    .opt {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      min-height: 44px;
      padding: 8px 12px;
      border: 0;
      border-radius: 10px;
      background: none;
      color: var(--fg);
      font-size: 14px;
      text-align: start;
      cursor: pointer;
      transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .popover .opt { min-height: 40px; padding: 7px 11px; font-size: 13.5px; }
    .opt:hover, .opt:focus-visible { background: var(--surface-2); }
    .opt[aria-current='true'] { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
    .arrow { font-size: 15px; font-variant-numeric: tabular-nums; }
  `,
})
export class SortMenuComponent {
  readonly open = input(false);
  readonly anchor = input<HTMLElement | null>(null);
  readonly sort = input.required<SortKey>();
  readonly dir = input.required<LibraryState['dir']>();
  readonly choose = output<SortKey>();
  readonly closed = output<void>();

  private readonly wideWeb = inject(ViewportLayout).wideWeb;
  private readonly popover = viewChild<ElementRef<HTMLElement>>('popover');

  protected readonly useDropdown = computed(() => this.wideWeb() && !!this.anchor());
  protected readonly pos = signal({ top: 0, left: 0, width: MENU_WIDTH, maxHeight: 360 });
  protected readonly copy = COPY.library;
  protected readonly labels = COPY.sort;
  protected readonly keys = SORTS;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        if (this.useDropdown()) this.place();
      });
    });
    const onResize = () => {
      if (this.open() && this.useDropdown()) this.place();
    };
    const onScroll = (event: Event) => {
      if (!this.open() || !this.useDropdown()) return;
      const target = event.target as Node | null;
      if (target && this.popover()?.nativeElement.contains(target)) return;
      this.place();
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, { capture: true });
    });
  }

  private place(): void {
    const el = this.anchor();
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(MENU_WIDTH, Math.max(180, window.innerWidth - 24));
    const rtl = getComputedStyle(el).direction === 'rtl';
    const wanted = rtl ? rect.right - width : rect.left;
    const left = Math.max(12, Math.min(wanted, window.innerWidth - width - 12));
    const top = Math.min(rect.bottom + 6, Math.max(12, window.innerHeight - 120));
    const maxHeight = Math.max(160, window.innerHeight - top - 16);
    this.pos.set({ top, left, width, maxHeight });
  }

  @HostListener('document:keydown.escape', ['$event'])
  protected onEscape(event: Event): void {
    if (!this.open() || !this.useDropdown()) return;
    event.stopPropagation();
    this.closed.emit();
    this.anchor()?.focus();
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onOutside(event: PointerEvent): void {
    if (!this.open() || !this.useDropdown()) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (this.popover()?.nativeElement.contains(target)) return;
    if (this.anchor()?.contains(target)) return;
    this.closed.emit();
  }
}
