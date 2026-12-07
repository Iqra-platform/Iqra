import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { translate } from '../core/app-language';
import { IconComponent } from './icon.component';
import type { IconName } from './icons';
import { SheetComponent } from './sheet.component';

export interface ViewOption<T extends string> {
  id: T;
  label: string;
  icon: IconName;
}
export interface SortOption<T extends string> {
  id: T;
  label: string;
  hint?: string;
}

export const VIEW_SORT_COPY = {
  title: translate('View and sort', 'العرض والترتيب'),
  view: translate('View', 'العرض'),
  sort: translate('Sort', 'الترتيب'),
  button: (current: string) => translate(`Sort: ${current}`, `الترتيب: ${current}`),
} as const;

/** The View and sort sheet that Notes and Review share: a two-way view switch over a list of orders. */
@Component({
  selector: 'iqra-view-sort-sheet',
  imports: [SheetComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <f-sheet [open]="open()" [title]="copy.title" (closed)="closed.emit()">
      @if (views().length > 1) {
        <p class="label" id="vs-view">{{ copy.view }}</p>
        <div class="seg" role="radiogroup" aria-labelledby="vs-view">
          @for (v of views(); track v.id) {
            <button type="button" role="radio" [attr.aria-checked]="view() === v.id" [class.on]="view() === v.id"
              [attr.data-testid]="'view-' + v.id" (click)="view.set(v.id)">
              <f-icon [name]="v.icon" [size]="18" />{{ v.label }}
            </button>
          }
        </div>
      }
      <p class="label" id="vs-sort">{{ copy.sort }}</p>
      <div class="set-list" role="radiogroup" aria-labelledby="vs-sort">
        @for (s of sorts(); track s.id) {
          <button type="button" class="set-row" role="radio" [attr.aria-checked]="sort() === s.id"
            [attr.data-testid]="'sort-' + s.id" (click)="pick(s.id)">
            <span class="set-text">
              <span class="set-title">{{ s.label }}</span>
              @if (s.hint) { <span class="set-desc">{{ s.hint }}</span> }
            </span>
            @if (sort() === s.id) { <f-icon class="tick" name="check" [size]="20" /> }
          </button>
        }
      </div>
    </f-sheet>
  `,
  styles: `
    .label { margin: 4px 2px 8px; font-size: 13px; font-weight: 600; color: var(--muted); }
    .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 3px; margin-bottom: 14px; border-radius: var(--radius-control); background: var(--surface-2); }
    .seg button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 42px; border: 0; border-radius: calc(var(--radius-control) - 3px); background: none; color: var(--muted); font: 14px var(--ui); cursor: pointer; }
    .seg button.on { background: var(--surface); color: var(--fg); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / 8%); }
    .seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .set-row[aria-checked='true'] .set-title { font-weight: 600; }
    .tick { color: var(--accent); }
  `,
})
export class ViewSortSheet<V extends string, S extends string> {
  protected readonly copy = VIEW_SORT_COPY;
  readonly open = input(false);
  readonly views = input<readonly ViewOption<V>[]>([]);
  readonly sorts = input.required<readonly SortOption<S>[]>();
  readonly view = model<V>();
  readonly sort = model.required<S>();
  readonly closed = output<void>();

  protected pick(s: S): void {
    this.sort.set(s);
    this.closed.emit();
  }
}
