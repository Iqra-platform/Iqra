import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { UNCATEGORIZED } from '../books/library/library-query';
import type { Book, Category, ID } from '../core/models';
import { BookPickerComponent } from '../books/library/book-picker.component';
import { categoryHue } from './heatmap';
import { STATS_COPY } from './stats-copy';

const F = STATS_COPY.filters;

/**
 * The Stats filters: a category legend whose swatches are the heat map's colours (click one to show only that
 * category), and a book picker with search. Both are optional filters over the whole screen.
 */
@Component({
  selector: 'iqra-stats-filters',
  imports: [BookPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <iqra-book-picker [books]="books()" [categories]="categories()" [multiple]="true" [separateSelection]="true"
      [bookIds]="bookIds()" (bookIdsChange)="bookChange.emit($event)">
      <div book-pick-filters class="legend" [hidden]="categories().length === 0" role="group" [attr.aria-label]="f.category">
        @for (cat of categories(); track cat.id) {
          <button type="button" class="chip" [attr.aria-pressed]="categoryId() === cat.id" (click)="toggle(cat.id)">
            <span class="dot" [style.--dot]="'var(--cat-' + hue(cat) + ')'"></span><span dir="auto" class="nm">{{ cat.name }}</span>
          </button>
        }
        <button type="button" class="chip" [attr.aria-pressed]="categoryId() === uncategorized" (click)="toggle(uncategorized)">
          <span class="dot" style="--dot: var(--accent)"></span><span class="nm">{{ f.uncategorized }}</span>
        </button>
      </div>
    </iqra-book-picker>
  `,
  styles: `
    :host { display: block; }
    .legend { display: flex; flex: 1 1 0; min-width: 0; flex-wrap: nowrap; gap: 6px; padding: 3px; overflow-x: auto; scrollbar-width: none; }
    .legend::-webkit-scrollbar { display: none; }
    .chip { display: inline-flex; flex: none; align-items: center; gap: 6px; max-width: 240px; min-height: 40px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 500 13px var(--ui); cursor: pointer; }
    .chip[aria-pressed='true'] { background: var(--fg); border-color: var(--fg); color: var(--surface); }
    .dot { flex: none; width: 10px; height: 10px; border-radius: 3px; background: var(--dot, var(--accent)); }
    .nm { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }

  `,
})
export class StatsFiltersComponent {
  readonly categories = input<readonly Category[]>([]);
  /** Live books the picker can offer. */
  readonly books = input<readonly Book[]>([]);
  /** A category id, `UNCATEGORIZED` or null for all. */
  readonly categoryId = input<ID | null>(null);
  readonly bookIds = input<ID[]>([]);
  readonly categoryChange = output<ID | null>();
  readonly bookChange = output<ID[]>();

  protected readonly f = F;
  protected readonly uncategorized = UNCATEGORIZED;
  protected hue(cat: Category): number {
    return categoryHue(cat.order);
  }

  /** Picking the filter that is already on switches it off. */
  protected toggle(id: ID): void {
    this.categoryChange.emit(this.categoryId() === id ? null : id);
  }
}
