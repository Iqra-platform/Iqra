import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { foldText } from './library-query';
import type { Book, ID } from '../../core/models';
import { SheetComponent } from '../../ui/sheet.component';
import { STATS_COPY } from '../../stats/stats-copy';

@Component({
  selector: 'iqra-book-picker',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="book-row">
      <button type="button" class="pick" data-testid="book-picker" aria-haspopup="dialog" [attr.aria-label]="f.book + ': ' + label()" (click)="openPicker()">
        <span dir="auto" class="nm">{{ label() }}</span>
      </button>
      @if (bookIds().length > 0) {
        <button type="button" class="clear" data-testid="book-clear" [attr.aria-label]="f.clearBook" (click)="clear()">×</button>
      }
    </div>

    <f-sheet [open]="pickerOpen()" [title]="f.chooseBook" [tall]="true" (closed)="pickerOpen.set(false)">
      <!-- Rendered only while open, so a long library is not drawn for nothing. -->
      @if (pickerOpen()) {
        <input
          class="search"
          type="search"
          autocomplete="off"
          dir="auto"
          data-testid="book-search"
          [attr.aria-label]="f.searchBooks"
          [placeholder]="f.searchBooks"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
        <ul class="options">
          <li><button type="button" class="opt" data-testid="book-option" [attr.aria-pressed]="bookIds().length === 0" (click)="choose(null)">{{ f.allBooks }}</button></li>
          @for (b of matches(); track b.id) {
            <li><button type="button" class="opt" data-testid="book-option" [attr.aria-pressed]="bookIds().includes(b.id)" (click)="choose(b.id)"><span dir="auto">{{ b.title }}</span></button></li>
          }
        </ul>
        @if (multiple()) {
          <button type="button" class="done" (click)="pickerOpen.set(false)">Done</button>
        }
        @if (matches().length === 0) {
          <p class="none">{{ f.noBookMatches }}</p>
        }
      }
    </f-sheet>
  `,
  styles: `
    :host { display: block; margin-bottom: 12px; }
    .nm { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }
    .book-row { display: flex; align-items: center; gap: 4px; }
    .pick { display: flex; flex: 0 1 auto; align-items: center; min-width: 0; max-width: 100%; min-height: 40px; padding: 6px 14px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 500 13px var(--ui); cursor: pointer; }
    .pick::after { content: '▾'; margin-inline-start: 8px; color: var(--muted); }
    .clear { width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: var(--muted); font-size: 20px; cursor: pointer; }
    .clear:hover { background: var(--surface-2); color: var(--fg); }
    .search { box-sizing: border-box; width: 100%; min-height: 44px; margin: 4px 0 8px; padding: 0 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-2); color: var(--fg); font: 16px var(--ui); }
    .options { list-style: none; margin: 0; padding: 0; }
    .opt { display: block; width: 100%; min-height: 44px; padding: 8px 6px; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--fg); font: 15px var(--ui); text-align: start; cursor: pointer; overflow-wrap: anywhere; }
    .opt[aria-pressed='true'] { color: var(--accent); font-weight: 600; }
    .none { margin: 12px 4px; color: var(--muted); font-size: 14px; }
    button:focus-visible, .search:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .done { margin-top: 10px; min-height: 44px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); padding: 0 14px; }
  `,
})
export class BookPickerComponent {
  readonly books = input<readonly Book[]>([]);
  readonly bookIds = model<ID[]>([]);
  readonly multiple = input(false);

  protected readonly f = STATS_COPY.filters;
  protected readonly pickerOpen = signal(false);
  protected readonly query = signal('');
  protected readonly label = computed(() => {
    const ids = this.bookIds();
    if (ids.length > 1) return ids.length + ' books selected';
    return this.books().find((b) => b.id === ids[0])?.title ?? this.f.allBooks;
  });

  protected readonly matches = computed(() => {
    const q = foldText(this.query().trim());
    return this.books()
      .filter((b) => !q || foldText(b.title).includes(q) || foldText(b.author).includes(q))
      .sort((a, b) => a.title.localeCompare(b.title));
  });

  protected openPicker(): void {
    this.query.set('');
    this.pickerOpen.set(true);
  }

  protected clear(): void {
    this.bookIds.set([]);
  }

  protected choose(id: ID | null): void {
    const ids = this.bookIds();
    if (id === null) this.clear();
    else if (!this.multiple()) this.bookIds.set([id]);
    else this.bookIds.set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
    if (!this.multiple()) this.pickerOpen.set(false);
  }
}
