import { translate } from '../../core/app-language';
import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { UNCATEGORIZED, foldText } from './library-query';
import type { Book, Category, ID } from '../../core/models';
import { SheetComponent } from '../../ui/sheet.component';
import { categoryHue } from '../../stats/heatmap';
import { STATS_COPY } from '../../stats/stats-copy';

@Component({
  selector: 'iqra-book-picker',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="book-row" [class.separate]="separateSelection()">
      <button type="button" class="pick" data-testid="book-picker" aria-haspopup="dialog" [attr.aria-expanded]="pickerOpen()" [attr.aria-label]="combined() ? label() : f.book + ': ' + label()" (click)="openPicker()">
        <span dir="auto" class="nm">{{ label() }}</span>
      </button>
      <ng-content select="[book-pick-filters]" />
      @if (multiple() && (bookIds().length || tagIds().length)) {
        <div class="book-chips scroll-rail" data-testid="book-chips" role="group" [attr.aria-label]="combined() ? translate('Selected filters', 'عوامل التصفية المحددة') : translate('Selected books', 'الكتب المحددة')">
          @for (id of bookIds(); track id) {
            <button type="button" class="chip selected" [attr.aria-label]="(combined() ? translate('Remove book ', 'إزالة الكتاب ') : translate('Remove ', 'إزالة ')) + bookTitle(id)" (click)="removeBook(id)">
              <span class="nm" dir="auto">{{ bookTitle(id) }}</span><span aria-hidden="true">&times;</span>
            </button>
          }
          @for (tag of tagIds(); track tag) {
            <button type="button" class="chip selected" [attr.aria-label]="translate('Remove tag ', 'إزالة الوسم ') + tag" (click)="removeTag(tag)">
              <span class="nm" dir="auto">{{ tag }}</span><span aria-hidden="true">&times;</span>
            </button>
          }
        </div>
      } @else if (!combined() && bookIds().length > 0) {
        <button type="button" class="clear" data-testid="book-clear" [attr.aria-label]="f.clearBook" (click)="clear()">×</button>
      }
    </div>

    <f-sheet [open]="pickerOpen()" [title]="combined() ? filtersLabel : multiple() ? 'Choose books' : f.chooseBook" [tall]="true" (closed)="pickerOpen.set(false)">
      <!-- Rendered only while open, so a long library is not drawn for nothing. -->
      @if (pickerOpen()) {
        @if (combined()) {
          <div class="filter-tabs" role="group" [attr.aria-label]="translate('Filter by', 'التصفية حسب')">
            <button type="button" class="chip" [attr.aria-pressed]="section() === 'books'" (click)="section.set('books')">Books{{ count(pendingBooks().length) }}</button>
            <button type="button" class="chip" [attr.aria-pressed]="section() === 'tags'" (click)="section.set('tags')">Tags{{ count(pendingTags().length) }}</button>
          </div>
        }
        @if (combined() && section() === 'tags') {
          <input class="search" type="search" autocomplete="off" [attr.dir]="tagQuery() ? 'auto' : null" [attr.aria-label]="translate('Search tags', 'البحث في الوسوم')" [placeholder]="translate('Search tags', 'البحث في الوسوم')" [value]="tagQuery()" (input)="tagQuery.set($any($event.target).value)" />
          <ul class="options">
            @for (tag of matchingTags(); track tag) {
              <li><button type="button" class="opt" dir="auto" [attr.aria-pressed]="pendingTags().includes(tag)" (click)="toggleTag(tag)">{{ tag }}</button></li>
            }
          </ul>
          @if (matchingTags().length === 0) {
            <p class="none">{{ tagQuery() ? translate('No matching tags.', 'لا توجد وسوم مطابقة.') : translate('No tags yet.', 'لا توجد وسوم بعد.') }}</p>
          }
        } @else {
        <input
          class="search"
          type="search"
          autocomplete="off"
          [attr.dir]="query() ? 'auto' : null"
          data-testid="book-search"
          [attr.aria-label]="f.searchBooks"
          [placeholder]="f.searchBooks"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
        @if (multiple() && categories() !== null) {
          <div class="category-rail scroll-rail" role="group" [attr.aria-label]="translate('Filter books by category', 'تصفية الكتب حسب التصنيف')">
            <button type="button" class="chip" [attr.aria-pressed]="categoryIds().length === 0" (click)="categoryIds.set([])">{{ f.allBooks }}</button>
            @for (c of categories(); track c.id) {
              <button type="button" class="chip" [attr.aria-pressed]="categoryIds().includes(c.id)" (click)="toggleCategory(c.id)">
                <span class="dot" [style.background]="'var(--cat-' + hue(c.order) + ')'"></span>
                <span dir="auto">{{ c.name }}</span>
              </button>
            }
            @if (hasUncategorized()) {
              <button type="button" class="chip" [attr.aria-pressed]="categoryIds().includes(uncategorized)" (click)="toggleCategory(uncategorized)">{{ translate('Uncategorized', 'غير مصنّف') }}</button>
            }
          </div>
          <div class="batch">
            <button type="button" class="select-all" [disabled]="pickedBooks().length === 0" (click)="setBooks([])">{{ translate('Clear selection', 'مسح التحديد') }}</button>
            <button type="button" class="select-all" [disabled]="allShownSelected()" (click)="selectShown()">{{ translate('Select all shown', 'تحديد جميع النتائج الظاهرة') }}</button>
          </div>
        }
        <ul class="options">
          @if (!multiple() || categories() === null) {
            <li><button type="button" class="opt" data-testid="book-option" [attr.aria-pressed]="pickedBooks().length === 0" (click)="choose(null)">{{ f.allBooks }}</button></li>
          }
          @for (b of matches(); track b.id) {
            <li><button type="button" class="opt" data-testid="book-option" [attr.aria-pressed]="pickedBooks().includes(b.id)" (click)="choose(b.id)"><span dir="auto">{{ b.title }}</span></button></li>
          }
        </ul>
        @if (matches().length === 0) {
          <p class="none">{{ f.noBookMatches }}</p>
        }
        }
      }
      @if (multiple() && pickerOpen()) {
        <div sheet-foot class="filter-foot">
          @if (combined()) {
            <button type="button" class="select-all" [disabled]="pendingBooks().length + pendingTags().length === 0" (click)="clearAll()">{{ translate('Clear all', 'مسح الكل') }}</button>
          }
          <button type="button" class="done" (click)="apply()">{{ translate('Done', 'تم') }}</button>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    :host { display: block; margin-bottom: 12px; }
    .nm { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }
    .book-row { display: flex; align-items: center; gap: 4px; }
    .book-chips, .category-rail { display: flex; gap: 6px; overflow-x: auto; padding: 3px; }
    .book-row.separate { flex-wrap: wrap; }
    .book-row.separate .book-chips { flex: 0 0 100%; }
    .book-chips { min-width: 0; }
    .category-rail { margin-bottom: 8px; }
    .chip { flex: none; display: flex; gap: 6px; align-items: center; min-height: 38px; max-width: 200px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 13px var(--ui); }
    .chip.selected, .chip[aria-pressed='true'] { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
    .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; }
    .batch { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--line); }
    .select-all { border: 0; background: none; color: var(--accent); padding: 4px 8px; min-height: 44px; font: 600 13px var(--ui); }
    .select-all:disabled { opacity: .55; cursor: default; }
    .pick { display: flex; flex: 0 1 auto; align-items: center; min-width: 0; max-width: 100%; min-height: 40px; padding: 6px 14px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 500 13px var(--ui); cursor: pointer; }
    .book-row:has(.book-chips) .pick { flex-shrink: 0; }
    .pick::after { content: '▾'; margin-inline-start: 8px; color: var(--muted); }
    .clear { width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: var(--muted); font-size: 20px; cursor: pointer; }
    .clear:hover { background: var(--surface-2); color: var(--fg); }
    .search { box-sizing: border-box; width: 100%; min-height: 44px; margin: 4px 0 8px; padding: 0 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-2); color: var(--fg); font: 16px var(--ui); }
    .options { list-style: none; margin: 0; padding: 0; }
    .opt { display: block; width: 100%; min-height: 44px; padding: 8px 6px; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--fg); font: 15px var(--ui); text-align: start; cursor: pointer; overflow-wrap: anywhere; }
    .opt[aria-pressed='true']::after { content: '\u2713'; float: inline-end; margin-inline-start: 6px; }
    .opt[aria-pressed='true'] { color: var(--accent); font-weight: 600; }
    .none { margin: 12px 4px; color: var(--muted); font-size: 14px; }
    button:focus-visible, .search:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .filter-tabs { display: flex; gap: 6px; padding: 3px; }
    .filter-foot { display: flex; gap: 8px; width: 100%; }
    .filter-foot .select-all { flex: none; }
    .done { width: 100%; min-height: 44px; border: 0; border-radius: var(--radius-control); background: var(--accent); color: var(--accent-fg); font-weight: 600; }
  `,
})
export class BookPickerComponent {
  protected readonly translate = translate;
  readonly books = input<readonly Book[]>([]);
  readonly bookIds = model<ID[]>([]);
  readonly multiple = input(false);
  readonly separateSelection = input(false);
  /** Null keeps the simpler, category-free picker used by Stats. */
  readonly categories = input<readonly Category[] | null>(null);

  /** Supplying tags enables the combined filter sheet. Stats keeps the book-only picker. */
  readonly tags = input<readonly string[] | null>(null);
  readonly tagIds = model<string[]>([]);
  protected readonly combined = computed(() => this.tags() !== null);
  protected readonly section = signal<'books' | 'tags'>('books');
  protected readonly pendingBooks = signal<ID[]>([]);
  protected readonly pendingTags = signal<string[]>([]);
  protected readonly tagQuery = signal('');
  protected readonly pickedBooks = computed(() => this.combined() ? this.pendingBooks() : this.bookIds());
  protected readonly matchingTags = computed(() => {
    const q = foldText(this.tagQuery().trim()).replaceAll(' ', '-');
    const available = new Set([...(this.tags() ?? []), ...this.pendingTags()]);
    return [...available].filter((tag) => foldText(tag).includes(q));
  });

  protected readonly f = STATS_COPY.filters;
  protected readonly pickerOpen = signal(false);
  protected readonly query = signal('');
  protected readonly categoryIds = signal<ID[]>([]);
  protected readonly filtersLabel = translate('Filters', 'التصفية');
  protected readonly uncategorized = UNCATEGORIZED;
  protected readonly hue = categoryHue;
  private readonly categorySet = computed(() => new Set(this.categories()?.map((c) => c.id)));
  private readonly titles = computed(() => new Map(this.books().map((book) => [book.id, book.title])));
  protected readonly hasUncategorized = computed(() => {
    const live = this.categorySet();
    return this.books().some((b) => !b.categoryIds.some((id) => live.has(id)));
  });
  protected readonly label = computed(() => {
    if (this.combined()) return this.filtersLabel + this.count(this.bookIds().length + this.tagIds().length);
    if (this.multiple()) return this.f.allBooks;
    const ids = this.bookIds();
    return this.books().find((b) => b.id === ids[0])?.title ?? this.f.allBooks;
  });

  protected readonly matches = computed(() => {
    const q = foldText(this.query().trim());
    const cats = this.categoryIds();
    const live = this.categorySet();
    return this.books()
      .filter((b) => {
        const inCategory = cats.length === 0 || b.categoryIds.some((id) => cats.includes(id)) ||
          (cats.includes(UNCATEGORIZED) && !b.categoryIds.some((id) => live.has(id)));
        return inCategory && (!q || foldText(b.title).includes(q) || foldText(b.author).includes(q));
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  });

  protected readonly allShownSelected = computed(() => this.matches().every((b) => this.pickedBooks().includes(b.id)));

  protected toggleCategory(id: ID): void {
    this.categoryIds.update((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  protected selectShown(): void {
    this.setBooks([...new Set([...this.pickedBooks(), ...this.matches().map((b) => b.id)])]);
  }

  protected openPicker(): void {
    this.query.set('');
    this.tagQuery.set('');
    this.section.set('books');
    this.pendingBooks.set(this.bookIds());
    this.pendingTags.set(this.tagIds());
    this.categoryIds.set([]);
    this.pickerOpen.set(true);
  }

  protected clear(): void {
    this.bookIds.set([]);
  }

  protected count(n: number): string {
    return n ? ' \u00b7 ' + n : '';
  }

  protected setBooks(ids: ID[]): void {
    if (this.combined()) this.pendingBooks.set(ids);
    else this.bookIds.set(ids);
  }

  protected toggleTag(tag: string): void {
    this.pendingTags.update((tags) => tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]);
  }

  protected clearAll(): void {
    this.pendingBooks.set([]);
    this.pendingTags.set([]);
  }

  protected apply(): void {
    if (this.combined()) {
      this.bookIds.set(this.pendingBooks());
      this.tagIds.set(this.pendingTags());
    }
    this.pickerOpen.set(false);
  }

  protected bookTitle(id: ID): string {
    return this.titles().get(id) ?? 'Unavailable book';
  }

  protected removeBook(id: ID): void {
    this.bookIds.update((ids) => ids.filter((bookId) => bookId !== id));
  }

  protected removeTag(tag: string): void {
    this.tagIds.update((tags) => tags.filter((value) => value !== tag));
  }

  protected choose(id: ID | null): void {
    const ids = this.pickedBooks();
    if (id === null) this.setBooks([]);
    else if (!this.multiple()) this.bookIds.set([id]);
    else this.setBooks(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
    if (!this.multiple()) this.pickerOpen.set(false);
  }
}
