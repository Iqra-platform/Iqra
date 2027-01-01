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
import { COPY } from '../../ui/copy';
import { SheetComponent } from '../../ui/sheet.component';
import { ViewportLayout } from '../../core/viewport-layout';
import type { BookSubject } from '../../core/models';
import type { FilterValue } from './library-state';

interface SubjectOption {
  id: BookSubject;
  name: string;
}

const RATING_STEPS: readonly (number | null)[] = [null, 5, 6, 7, 8, 9];
const DROPDOWN_MAX_WIDTH = 360;

function copyOf(value: FilterValue): FilterValue {
  return { ...value, subjects: [...value.subjects], tags: [...value.tags] };
}

function toggled<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/**
 * The Filter sheet (mobile) or anchored dropdown popover (wide web).
 * Edits a draft that starts from `value` each time it opens.
 * Show books commits the draft; closing without it discards it.
 */
@Component({
  selector: 'iqra-filter-sheet',
  imports: [SheetComponent, NgTemplateOutlet],
  template: `
    <ng-template #filterBody>
      @if (subjects().length > 0) {
        <h4 class="label">{{ filterCopy.genres }}</h4>
        <div class="genre-rail scroll-rail" role="group" [attr.aria-label]="filterCopy.genres" data-testid="filter-subjects">
          @for (subject of subjects(); track subject.id) {
            <button type="button" class="chip" [attr.aria-pressed]="draft().subjects.includes(subject.id)"
              (click)="toggleSubject(subject.id)">{{ subject.name }}</button>
          }
        </div>
      }
      @if (tags().length > 0) {
        <h4 class="label">{{ filterCopy.tags }}</h4>
        <div class="chips">
          @for (tag of tags(); track tag) {
            <button
              type="button"
              class="chip"
              [attr.aria-pressed]="draft().tags.includes(tag)"
              (click)="toggleTag(tag)"
            >#{{ tag }}</button>
          }
        </div>
      }

      <h4 class="label">{{ filterCopy.minRating }}</h4>
      <div class="chips">
        @for (step of ratingSteps; track step) {
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="draft().minRating === step"
            (click)="setRating(step)"
          >{{ step === null ? filterCopy.any : step + '+' }}</button>
        }
      </div>

      <div class="switch-row">
        <span id="filter-downloaded-label">{{ filterCopy.downloadedOnly }}</span>
        <button
          type="button"
          role="switch"
          class="switch"
          aria-labelledby="filter-downloaded-label"
          [attr.aria-checked]="draft().downloadedOnly"
          (click)="toggleDownloaded()"
        ></button>
      </div>

      <div class="switch-row">
        <span id="filter-favorites-label">{{ filterCopy.favoritesOnly }}</span>
        <button type="button" role="switch" class="switch" aria-labelledby="filter-favorites-label"
          [attr.aria-checked]="draft().favoritesOnly" (click)="toggleFavorites()"></button>
      </div>
    </ng-template>

    <ng-template #filterFoot>
      <div class="foot">
        <button type="button" class="btn-ghost" (click)="reset()">{{ filterCopy.reset }}</button>
        <span class="spacer"></span>
        <button type="button" class="btn-primary" (click)="commit()">{{ filterCopy.apply }}</button>
      </div>
    </ng-template>

    @if (useDropdown()) {
      @if (open()) {
        <div
          #popover
          class="popover"
          role="dialog"
          [attr.aria-label]="filterCopy.title"
          data-testid="filter-popover"
          [style.top.px]="pos().top"
          [style.left.px]="pos().left"
          [style.width.px]="pos().width"
          [style.max-height.px]="pos().maxHeight"
        >
          <div class="pop-head">{{ filterCopy.title }}</div>
          <div class="pop-body">
            <ng-container [ngTemplateOutlet]="filterBody" />
          </div>
          <div class="pop-foot">
            <ng-container [ngTemplateOutlet]="filterFoot" />
          </div>
        </div>
      }
    } @else {
      <f-sheet [roomyDesktop]="true" [open]="open()" [title]="filterCopy.title" (closed)="closed.emit()">
        <ng-container [ngTemplateOutlet]="filterBody" />
        <div sheet-foot class="sheet-foot-wrap">
          <ng-container [ngTemplateOutlet]="filterFoot" />
        </div>
      </f-sheet>
    }
  `,
  styles: `
    .popover {
      position: fixed;
      z-index: 45;
      display: flex;
      flex-direction: column;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    .pop-head {
      padding: 12px 14px 8px;
      border-bottom: 1px solid var(--line);
      font-size: 13.5px;
      font-weight: 700;
      color: var(--fg);
    }
    .pop-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 0 14px 12px;
    }
    .pop-foot {
      padding: 10px 14px;
      border-top: 1px solid var(--line);
      background: var(--surface-2);
    }
    .sheet-foot-wrap { width: 100%; }
    .label {
      margin: 12px 0 7px;
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip {
      max-width: 100%;
      min-height: 36px;
      padding: 5px 12px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg);
      font-size: 12.5px;
      font-weight: 500;
      overflow-wrap: anywhere;
      cursor: pointer;
      transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .chip:hover { background: var(--surface-2); border-color: var(--line-strong); }
    .chip[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); font-weight: 600; }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 14px;
      font-size: 13.5px;
    }
    /* The button is 40px tall for touch; the 26px track is drawn inside it. */
    .switch {
      position: relative;
      flex: none;
      width: 44px;
      height: 40px;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
    }
    .switch::before {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 7px;
      height: 26px;
      border-radius: 999px;
      background: var(--line);
      transition: background 0.2s;
    }
    .switch::after {
      content: '';
      position: absolute;
      top: 10px;
      inset-inline-start: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--surface);
      box-shadow: 0 1px 3px color-mix(in srgb, var(--fg) 25%, transparent);
      transition: transform 0.2s;
    }
    .switch[aria-checked='true']::before { background: var(--accent); }
    .switch[aria-checked='true']::after { transform: translateX(18px); }
    .switch[aria-checked='true']:dir(rtl)::after { transform: translateX(-18px); }
    .foot { display: flex; align-items: center; gap: 8px; width: 100%; }
    .spacer { flex: 1; }
    .btn-primary, .btn-ghost {
      min-height: 36px;
      border: 0;
      border-radius: 999px;
      padding: 7px 16px;
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .btn-primary { background: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow-sm); }
    .btn-primary:hover { filter: brightness(1.06); }
    .btn-ghost { background: none; color: var(--muted); }
    .btn-ghost:hover { background: var(--surface-2); color: var(--fg); }
  `,
})
export class FilterSheetComponent {
  readonly open = input(false);
  readonly anchor = input<HTMLElement | null>(null);
  readonly value = input.required<FilterValue>();
  readonly tags = input<string[]>([]);
  /** The subjects to offer: only those some book has. */
  readonly subjects = input<SubjectOption[]>([]);
  readonly apply = output<FilterValue>();
  readonly closed = output<void>();

  private readonly wideWeb = inject(ViewportLayout).wideWeb;
  private readonly popover = viewChild<ElementRef<HTMLElement>>('popover');

  protected readonly useDropdown = computed(() => this.wideWeb() && !!this.anchor());
  protected readonly pos = signal({ top: 0, left: 0, width: DROPDOWN_MAX_WIDTH, maxHeight: 520 });
  protected readonly filterCopy = COPY.filter;
  protected readonly ratingSteps = RATING_STEPS;
  protected readonly draft = signal<FilterValue>({ subjects: [], favoritesOnly: false, tags: [], minRating: null, downloadedOnly: false });

  constructor() {
    // Each opening starts from the applied filters, so an abandoned draft leaves no trace.
    // Tracks only the open state. A change to `value` while open must not discard the draft.
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.draft.set(copyOf(this.value()));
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
    const width = Math.min(DROPDOWN_MAX_WIDTH, Math.max(240, window.innerWidth - 24));
    const rtl = getComputedStyle(el).direction === 'rtl';
    const wanted = rtl ? rect.right - width : rect.left;
    const left = Math.max(12, Math.min(wanted, window.innerWidth - width - 12));
    const top = Math.min(rect.bottom + 6, Math.max(12, window.innerHeight - 160));
    const maxHeight = Math.max(220, window.innerHeight - top - 16);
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

  protected toggleFavorites(): void {
    this.draft.update((d) => ({ ...d, favoritesOnly: !d.favoritesOnly }));
  }

  protected toggleSubject(id: BookSubject): void {
    this.draft.update((d) => ({ ...d, subjects: toggled(d.subjects, id) }));
  }

  protected toggleTag(tag: string): void {
    this.draft.update((d) => ({ ...d, tags: toggled(d.tags, tag) }));
  }

  protected setRating(step: number | null): void {
    this.draft.update((d) => ({ ...d, minRating: step }));
  }

  protected toggleDownloaded(): void {
    this.draft.update((d) => ({ ...d, downloadedOnly: !d.downloadedOnly }));
  }

  protected reset(): void {
    this.draft.set({ subjects: [], favoritesOnly: false, tags: [], minRating: null, downloadedOnly: false });
  }

  protected commit(): void {
    this.apply.emit(copyOf(this.draft()));
  }
}
