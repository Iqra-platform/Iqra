import { translate } from '../../core/app-language';
import {
  Component,
  ComponentRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import type { Book, BookSubject, ID } from '../../core/models';
import { DB } from '../../core/db';
import { bookMarkdown, safeFileName } from '../../data/export-markdown';
import { DomSanitizer } from '@angular/platform-browser';
import { icon, type IconName } from '../../ui/icons';
import { COPY } from '../../ui/copy';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { CatalogService } from '../catalog.service';
import { FilesService } from '../files.service';
import { SUBJECTS, isSubject } from '../subject/subjects';
import { BookCoverComponent } from '../../pages/library/book-cover.component';
import { BookDetailsService, type BookDetailsView } from './book-details.service';

function hasReview(book: Book): boolean {
  return book.rating !== undefined || !!book.review?.trim();
}

const STATUSES: readonly Book['status'][] = ['to-read', 'reading', 'paused', 'finished'];

/** Edits held until Save. */
interface Draft {
  title: string;
  author: string;
  status: Book['status'];
  categoryIds: ID[];
  subject: BookSubject | undefined;
  useDefaultCover: boolean;
  rating: number | undefined;
  review: string;
}

function draftOf(b: Book): Draft {
  return {
    title: b.title,
    author: b.author,
    status: b.status,
    categoryIds: [...b.categoryIds],
    subject: isSubject(b.subject) ? b.subject : undefined,
    useDefaultCover: !!b.useDefaultCover,
    rating: b.rating,
    review: b.review ?? '',
  };
}

/** Book actions and their focused views. Editors keep their changes in a draft until Save. */
@Component({
  imports: [SheetComponent, BookCoverComponent],
  selector: 'iqra-book-details-sheet',
  template: `
    @let b = book();
    @let d = draft();
    <f-sheet [roomyDesktop]="view() === 'stats'" [open]="!!b && !!d" [title]="title()"
      [tall]="!confirmReset() && view() === 'stats'" (closed)="cancel()">
      @if (confirmReset()) {
        <p>{{ reread.body }}</p>
      } @else if (b && d) {
        @if (view() === 'menu') {
          <div class="book-hero">
            <span class="mini-cover"><iqra-book-cover [book]="b" [compact]="true" /></span>
            <div class="book-hero-meta">
              <p class="book-name" dir="auto">{{ b.title }}</p>
              @if (b.author) { <p class="book-author" dir="auto">{{ b.author }}</p> }
              <span class="book-status">{{ copyStatus[b.status] }}</span>
            </div>
          </div>
          <div class="actions">
            <button type="button" (click)="show(b.id, 'details')">
              <span class="act-ico" [innerHTML]="actionIcons.edit"></span>
              <span class="act-txt">{{ copy.editInfo }}</span>
            </button>
            <button type="button" (click)="show(b.id, 'review')">
              <span class="act-ico" [innerHTML]="actionIcons.note"></span>
              <span class="act-txt">{{ hasReview(b) ? copy.editReview : copy.addReview }}</span>
            </button>
            <button type="button" (click)="show(b.id, 'stats')">
              <span class="act-ico" [innerHTML]="actionIcons.stats"></span>
              <span class="act-txt">{{ copy.viewStats }}</span>
            </button>
            <button type="button" [class.fav]="b.favorite" [disabled]="saving()" (click)="setFavorite(b)">
              <span class="act-ico" [innerHTML]="actionIcons.heart"></span>
              <span class="act-txt">{{ b.favorite ? copy.removeFavorite : copy.addFavorite }}</span>
            </button>
            <div class="action-split">
              <button type="button" data-testid="book-copy-markdown" [disabled]="exporting()" (click)="copyMarkdown(b)">
                <span class="act-ico" [innerHTML]="actionIcons.copy"></span>
                <span class="act-txt">{{ copyMdLabel }}</span>
              </button>
              <button type="button" class="split-end" data-testid="book-download-markdown" [disabled]="exporting()" (click)="downloadMarkdown(b)">
                <span class="act-ico" [innerHTML]="actionIcons.download"></span>
                <span class="act-txt">{{ downloadMdLabel }}</span>
              </button>
            </div>
          </div>
          <div class="actions danger-group">
            <button type="button" class="danger" [disabled]="saving()" (click)="removeBook()">
              <span class="act-ico" [innerHTML]="actionIcons.trash"></span>
              <span class="act-txt">{{ copy.remove }}</span>
            </button>
          </div>
        } @else if (view() === 'details') {
          <section class="detail-card" [attr.aria-label]="copy.editInfo">
            <label class="lbl" for="bd-title">{{ copy.titleLabel }}</label>
            <input #viewStart id="bd-title" class="field" dir="auto" [value]="d.title" (input)="setText('title', $event)" />

            <label class="lbl" for="bd-author">{{ copy.author }}</label>
            <input id="bd-author" class="field" dir="auto" [value]="d.author" (input)="setText('author', $event)" />

            <span class="lbl" id="bd-status-lbl">{{ copy.status }}</span>
            <div class="seg" role="group" aria-labelledby="bd-status-lbl">
              @for (s of statuses; track s) {
                <button type="button" [attr.aria-pressed]="d.status === s" (click)="set('status', s)">
                  {{ copyStatus[s] }}
                </button>
              }
            </div>

            <span class="lbl" id="bd-cats-lbl">{{ copy.categories }}</span>
            <div class="category-row">
              <button type="button" class="chip add add-category" [attr.aria-label]="copy.newCategory" [attr.title]="copy.newCategory"
                [attr.aria-expanded]="addingCategory()" (click)="addingCategory() ? cancelCategory() : startAddCategory()" [innerHTML]="plusIcon"></button>
              <div class="category-strip" role="group" aria-labelledby="bd-cats-lbl">
                @for (c of categories(); track c.id) {
                  <button type="button" class="chip" dir="auto" [attr.aria-pressed]="d.categoryIds.includes(c.id)" (click)="toggleCategory(c.id)">
                    {{ c.name }}
                  </button>
                }
              </div>
            </div>
            @if (addingCategory()) {
              <form class="category-entry" (submit)="submitCategory($event)" (keydown.escape)="cancelCategory($event)">
                <input #newCategory class="chip-input" dir="auto" enterkeyhint="done"
                  [attr.aria-label]="copy.newCategory" [value]="categoryName()"
                  (input)="categoryName.set(newCategory.value)" [readOnly]="categorySaving()" />
                <button type="submit" class="chip add" [disabled]="!categoryName().trim() || categorySaving()">{{ categoryCopy.add }}</button>
                <button type="button" class="chip" [disabled]="categorySaving()" (click)="cancelCategory()">{{ common.cancel }}</button>
              </form>
            }

            <span class="lbl" id="bd-subject-lbl">{{ translate('Genre', 'النوع الأدبي') }}</span>
            <div class="genre-rail masked-rail" role="group" aria-labelledby="bd-subject-lbl">
              @for (s of subjects; track s.id) {
                <button type="button" class="chip" [attr.aria-pressed]="d.subject === s.id" (click)="toggleSubject(s.id)">
                  {{ translate(s.en, s.ar) }}
                </button>
              }
            </div>

            @if (b.coverFileId) {
              <label class="cover-toggle">
                <span class="cover-toggle-txt">
                  <span>{{ translate('Use Iqra default cover', 'استخدام غلاف اقرأ الافتراضي') }}</span>
                  <small>{{ translate('Replaces an unclear or blank first-page cover.', 'مفيد إذا كان غلاف الملف الأصلي غير واضح.') }}</small>
                </span>
                <input type="checkbox" role="switch" [checked]="d.useDefaultCover"
                  (change)="set('useDefaultCover', $any($event.target).checked)" />
              </label>
            }

          </section>
        } @else if (view() === 'review') {
          <section #viewStart class="detail-card" tabindex="-1" [attr.aria-label]="copy.editReview">
            <div class="rating-heading">
              <label class="lbl" for="bd-rating">{{ copy.rating }}</label>
              <output class="rate-value" for="bd-rating">{{ d.rating ? copy.ratingOf(d.rating) : copy.ratingNone }}</output>
            </div>
            <div class="rating">
              <span aria-hidden="true">1</span>
              <input type="range" id="bd-rating" min="1" max="10" step="1" #score [value]="d.rating ?? 1"
                [attr.aria-valuetext]="d.rating ? copy.ratingOf(d.rating) : copy.ratingNone"
                (input)="set('rating', +score.value)" (click)="set('rating', +score.value)" />
              <span aria-hidden="true">10</span>
            </div>
            @if (d.rating) {
              <button type="button" class="clear-rating" (click)="set('rating', undefined)">{{ clearRating }}</button>
            }

            <label class="lbl" for="bd-review">{{ copy.review }}</label>
            <textarea
              id="bd-review"
              class="field"
              dir="auto"
              rows="4"
              [placeholder]="copy.reviewPlaceholder"
              [value]="d.review"
              (input)="setText('review', $event)"
            ></textarea>

          </section>
        } @else {
          <div #viewStart tabindex="-1"><ng-container #statsHost /></div>
        }
      }

      @if (confirmReset() || view() === 'details' || view() === 'review') {
        <div sheet-foot class="foot-row">
          @if (confirmReset()) {
            <span class="spacer"></span>
            <button #resetCancel type="button" class="btn-ghost" [disabled]="saving()" (click)="cancel()">{{ common.cancel }}</button>
            <button type="button" class="btn-primary" [disabled]="saving()" (click)="save(true)">{{ reread.confirm }}</button>
          } @else {
            <span class="spacer"></span>
            <button type="button" class="btn-ghost" (click)="cancel()">{{ common.cancel }}</button>
            <button #saveButton type="button" class="btn-primary" [disabled]="!canSave() || saving() || categorySaving()" (click)="save()">{{ copy.save }}</button>
          }
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .detail-card { margin: 0; padding: 0; border: 0; background: none; }
    .book-hero {
      display: flex; align-items: center; gap: 14px; padding: 12px; margin-bottom: 12px;
      border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface-2);
    }
    .mini-cover { flex: none; width: 42px; }
    .book-hero-meta { min-width: 0; display: grid; gap: 3px; }
    .book-name { color: var(--fg); font-family: var(--book); font-size: 16px; font-weight: 700; margin: 0; overflow-wrap: anywhere; line-height: 1.25; }
    .book-author { margin: 0; color: var(--muted); font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .book-status {
      justify-self: start; margin-top: 2px; padding: 2px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent); font-size: 11px; font-weight: 600;
    }
    .actions {
      display: grid; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); overflow: hidden;
    }
    .actions.danger-group { margin-top: 10px; }
    .actions button {
      display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 9px 14px;
      border: 0; border-radius: 0; background: none; color: var(--fg); font: 500 14px var(--ui); text-align: start;
      cursor: pointer; transition: background-color 140ms var(--ease-out);
    }
    .actions button + button { border-block-start: 1px solid var(--line); }
    .actions button:hover, .actions button:focus-visible { background: var(--surface-2); }
    .act-ico {
      display: grid; place-items: center; flex: none; width: 30px; height: 30px;
      border-radius: 9px; background: var(--accent-soft); color: var(--accent);
    }
    .act-txt { flex: 1; min-width: 0; }
    .actions button.fav .act-ico { background: var(--accent-2-soft, var(--accent-soft)); color: var(--accent-2, var(--accent)); }
    .actions .danger { color: var(--danger); }
    .actions .danger .act-ico { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .actions button:disabled { opacity: .55; cursor: default; }
    .action-split { display: grid; grid-template-columns: 1.3fr 1fr; border-block-start: 1px solid var(--line); }
    .action-split button + button { border-block-start: 0; border-inline-start: 1px solid var(--line); }
    .cover-toggle {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); cursor: pointer;
    }
    .cover-toggle-txt { display: grid; gap: 2px; font-size: 13.5px; font-weight: 500; }
    .cover-toggle-txt small { color: var(--muted); font-size: 11.5px; font-weight: 400; line-height: 1.35; }
    .seg {
      display: flex;
      background: var(--surface-2);
      border: 1px solid var(--line);
      border-radius: 11px;
      padding: 3px;
      gap: 2px;
    }
    .seg button {
      flex: 1;
      min-height: 34px;
      border: 0;
      background: none;
      padding: 5px 4px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--muted);
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .seg button[aria-pressed="true"] {
      background: var(--surface);
      color: var(--fg);
      font-weight: 600;
      box-shadow: var(--shadow-sm);
    }
    .lbl {
      display: block;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
      margin: 10px 0 5px;
      text-transform: uppercase;
      letter-spacing: .05em;
    }
    .detail-card > .lbl:first-child { margin-top: 2px; }
    .field {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 8px 11px;
      font: inherit;
      font-size: 14px;
      background: var(--surface);
      color: var(--fg);
      line-height: 1.45;
      box-shadow: var(--shadow-sm);
      transition: border-color 140ms var(--ease-out), box-shadow 140ms var(--ease-out);
    }
    .field:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-sm);
    }
    textarea.field { resize: vertical; }
    .category-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .category-strip { display: flex; flex: 1; min-width: 0; gap: 6px; overflow-x: auto;
      overscroll-behavior-inline: contain; scrollbar-width: thin; padding: 2px 2px 4px; }
    .category-strip .chip { flex: none; }
    .add-category { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; }
    .chip {
      min-height: 32px;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 4px 11px;
      font-size: 12.5px;
      font-weight: 500;
      background: var(--surface);
      color: var(--fg);
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .chip:hover { background: var(--surface-2); border-color: var(--line-strong); }
    .chip[aria-pressed="true"] {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: 600;
    }
    .chip.add { color: var(--accent); border-style: dashed; border-color: var(--line-strong); }
    .category-entry { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; max-width: 100%; }
    .category-entry button:disabled { opacity: .55; }
    .chip-input {
      min-height: 32px;
      width: 10.5em;
      border: 1px solid var(--accent);
      border-radius: 999px;
      padding: 4px 12px;
      font: 500 12.5px var(--ui);
      background: var(--surface);
      color: var(--fg);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-sm);
      outline: none;
    }
    .rating-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .rating { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; }
    .rating input { flex: 1; min-width: 0; min-height: 36px; margin: 0; accent-color: var(--accent); }
    .rate-value { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .clear-rating { min-height: 32px; padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-size: 13px; cursor: pointer; }
    .btn-primary, .btn-ghost {
      min-height: 36px;
      border: 0;
      border-radius: 999px;
      padding: 7px 16px;
      font-size: 13.5px;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .btn-primary { background: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow-sm); }
    .btn-primary:hover:not(:disabled) { filter: brightness(1.06); }
    .btn-primary:disabled { opacity: .55; cursor: default; }
    .btn-ghost { background: none; color: var(--muted); }
    .btn-ghost:hover { background: var(--surface-2); color: var(--fg); }
    .foot-row { display: flex; align-items: center; gap: 8px; width: 100%; }
    .spacer { flex: 1; }
  `,
})
export class BookDetailsSheetComponent {
  protected readonly translate = translate;
  protected readonly details = inject(BookDetailsService);
  protected readonly files = inject(FilesService);
  private readonly catalog = inject(CatalogService);
  private readonly db = inject(DB);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  protected readonly copy = COPY.details;
  protected readonly clearRating = translate('Clear rating', 'مسح التقييم');
  protected readonly copyMdLabel = translate('Copy notes (MD)', 'نسخ الملاحظات (MD)');
  protected readonly downloadMdLabel = translate('Save .md', 'تنزيل .md');
  protected readonly exporting = signal(false);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly plusIcon = this.safeIcon('plus');
  protected readonly actionIcons = {
    edit: this.safeIcon('edit'),
    note: this.safeIcon('note'),
    stats: this.safeIcon('stats'),
    heart: this.safeIcon('heart'),
    copy: this.safeIcon('copy'),
    download: this.safeIcon('download'),
    trash: this.safeIcon('trash'),
  };
  protected readonly reread = COPY.reread;
  protected readonly common = COPY.common;
  protected readonly copyStatus = COPY.status;
  protected readonly statuses = STATUSES;
  protected readonly subjects = SUBJECTS;
  protected readonly categories = this.catalog.categories;

  protected readonly book = this.details.openBook;
  protected readonly draft = signal<Draft | null>(null);
  protected readonly view = this.details.openView;
  protected readonly hasReview = hasReview;
  protected readonly title = computed(() => {
    if (this.confirmReset()) return this.reread.title;
    switch (this.view()) {
      case 'details': return this.copy.editInfo;
      case 'review': {
        const book = this.book();
        return book && hasReview(book) ? this.copy.editReview : this.copy.addReview;
      }
      case 'stats': return this.copy.readingStats;
      case 'menu': return this.copy.actions;
    }
  });
  private readonly viewStart = viewChild<ElementRef<HTMLElement>>('viewStart');
  protected readonly addingCategory = signal(false);
  protected readonly categoryName = signal('');
  protected readonly categorySaving = signal(false);
  protected readonly categoryCopy = COPY.categoryBar;
  private readonly newCategoryInput = viewChild<ElementRef<HTMLInputElement>>('newCategory');

  protected readonly canSave = computed(() => this.view() === 'review' || !!this.draft()?.title.trim());

  private readonly statsHost = viewChild('statsHost', { read: ViewContainerRef });
  private statsRef: ComponentRef<{ book: unknown }> | null = null;
  private loadedId: ID | null = null;
  private loadedView: BookDetailsView | null = null;
  protected readonly saving = signal(false);
  protected readonly confirmReset = signal(false);
  private readonly resetCancel = viewChild<ElementRef<HTMLButtonElement>>('resetCancel');
  private readonly saveButton = viewChild<ElementRef<HTMLButtonElement>>('saveButton');

  constructor() {
    // Reading stats are loaded on demand so its code stays out of the main bundle.
    effect(() => {
      const host = this.statsHost();
      const b = this.book();
      if (!host || !b) {
        this.statsRef = null;
        return;
      }
      if (this.statsRef) {
        this.statsRef.setInput('book', b);
        return;
      }
      untracked(() =>
        import('./book-stats.component').then(({ BookStatsComponent }) => {
          if (this.statsHost() !== host || this.statsRef) return;
          this.statsRef = host.createComponent(BookStatsComponent) as ComponentRef<{ book: unknown }>;
          this.statsRef.setInput('book', this.book());
        }),
      );
    });

    // Live book changes do not overwrite an editor draft.
    effect(() => {
      const b = this.book();
      const view = this.view();
      untracked(() => {
        if (!b) {
          this.loadedId = null;
          this.draft.set(null);
          this.confirmReset.set(false);
          return;
        }
        if (b.id === this.loadedId && view === this.loadedView) return;
        this.loadedId = b.id;
        this.loadedView = view;
        this.confirmReset.set(false);
        this.addingCategory.set(false);
        this.categoryName.set('');
        this.draft.set(draftOf(b));
      });
    });
  }

  private safeIcon(name: IconName) {
    return this.sanitizer.bypassSecurityTrustHtml(icon(name, 18));
  }

  protected show(bookId: ID, view: BookDetailsView): void {
    if (this.saving()) return;
    this.details.open(bookId, view);
    afterNextRender(() => this.viewStart()?.nativeElement.focus(), { injector: this.injector });
  }

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((d) => (d ? { ...d, [key]: value } : d));
  }

  protected setText(key: 'title' | 'author' | 'review', ev: Event): void {
    this.set(key, (ev.target as HTMLInputElement | HTMLTextAreaElement).value);
  }

  protected toggleCategory(id: ID): void {
    this.draft.update((d) => {
      if (!d) return d;
      const categoryIds = d.categoryIds.includes(id)
        ? d.categoryIds.filter((c) => c !== id)
        : [...d.categoryIds, id];
      return { ...d, categoryIds };
    });
  }

  protected startAddCategory(): void {
    this.addingCategory.set(true);
    afterNextRender(() => this.newCategoryInput()?.nativeElement.focus(), { injector: this.injector });
  }

  protected submitCategory(event: Event): void {
    event.preventDefault();
    void this.commitCategory();
  }

  protected cancelCategory(event?: Event): void {
    event?.stopPropagation();
    if (this.categorySaving()) return;
    this.addingCategory.set(false);
    this.categoryName.set('');
  }

  /** Creates the category (or finds the existing one), then selects it for this book. */
  private async commitCategory(): Promise<boolean> {
    const bookId = this.book()?.id;
    const name = this.categoryName().trim();
    if (!bookId || !name || this.categorySaving()) return false;
    this.categorySaving.set(true);
    try {
      const category = await this.catalog.addCategory(name);
      if (this.book()?.id !== bookId) return false;
      this.draft.update((d) =>
        d && !d.categoryIds.includes(category.id) ? { ...d, categoryIds: [...d.categoryIds, category.id] } : d,
      );
      this.addingCategory.set(false);
      this.categoryName.set('');
      return true;
    } catch (error) {
      console.warn('Could not create the category', error);
      this.toast.show(this.categoryCopy.saveFailed);
      return false;
    } finally {
      this.categorySaving.set(false);
    }
  }

  /** One subject per book. Tapping the chosen subject again clears it. */
  protected toggleSubject(id: BookSubject): void {
    this.set('subject', this.draft()?.subject === id ? undefined : id);
  }

  protected cancel(): void {
    if (this.saving()) return;
    if (this.confirmReset()) {
      this.confirmReset.set(false);
      afterNextRender(() => this.saveButton()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    this.details.close();
  }

  protected removeBook(): void {
    const b = this.book();
    if (!b) return;
    this.details.close();
    this.files.requestRemove(b);
  }

  private async buildMarkdown(book: Book): Promise<string | null> {
    const anns = await this.db.annotations.where('bookId').equals(book.id).filter((a) => !a.deleted).toArray();
    if (anns.length === 0) {
      this.toast.show(translate('No highlights or notes in this book yet.', 'لا توجد تظليلات أو ملاحظات في هذا الكتاب بعد.'));
      return null;
    }
    return bookMarkdown(book, anns);
  }

  protected async copyMarkdown(book: Book): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const md = await this.buildMarkdown(book);
      if (!md) return;
      await navigator.clipboard.writeText(md);
      this.toast.show(translate('Notes copied as Markdown.', 'تم نسخ الملاحظات بصيغة Markdown.'));
    } catch {
      this.toast.show(translate('Couldn’t copy notes. Try again.', 'تعذّر نسخ الملاحظات. حاول مرة أخرى.'));
    } finally {
      this.exporting.set(false);
    }
  }

  protected async downloadMarkdown(book: Book): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const md = await this.buildMarkdown(book);
      if (!md) return;
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeFileName(book.title, new Set());
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast.show(translate('Markdown file downloaded.', 'تم تنزيل ملف Markdown.'));
    } catch {
      this.toast.show(translate('Couldn’t export notes. Try again.', 'تعذّر تصدير الملاحظات. حاول مرة أخرى.'));
    } finally {
      this.exporting.set(false);
    }
  }

  protected async setFavorite(book: Book): Promise<void> {
    if (this.saving()) return;
    const favorite = !book.favorite;
    this.saving.set(true);
    try {
      const updated = await this.details.setFavorite(book.id, favorite);
      this.details.close();
      if (updated) this.toast.show(favorite ? this.copy.favoriteAdded : this.copy.favoriteRemoved);
    } catch (error) {
      console.warn('Could not update favorites', error);
      this.toast.show(this.copy.favoriteFailed);
    } finally {
      this.saving.set(false);
    }
  }

  protected async save(resetConfirmed = false): Promise<void> {
    const b = this.book();
    if (!b || this.saving() || this.categorySaving() || !this.canSave()) return;
    if (this.addingCategory() && this.categoryName().trim() && !(await this.commitCategory())) return;
    const d = this.draft();
    if (!d || this.book()?.id !== b.id) return;
    const isReview = this.view() === 'review';
    this.saving.set(true);
    try {
      const saved = isReview ? await this.details.saveReview(b.id, {
        rating: d.rating,
        review: d.review.trim() || undefined,
      }) : await this.details.save(b.id, {
        title: d.title.trim(),
        author: d.author.trim(),
        status: d.status,
        categoryIds: d.categoryIds,
        subject: d.subject,
        useDefaultCover: d.useDefaultCover || undefined,
      }, resetConfirmed);
      if (saved === 'confirm') {
        this.confirmReset.set(true);
        afterNextRender(() => this.resetCancel()?.nativeElement.focus(), { injector: this.injector });
        return;
      }
      if (!saved) return;
      this.details.close();
      this.toast.show(isReview ? this.copy.reviewSaved : this.copy.saved);
    } catch (error) {
      console.warn('Could not save the book details', error);
      this.toast.show(isReview ? this.copy.reviewSaveFailed : this.reread.saveFailed);
    } finally {
      this.saving.set(false);
    }
  }
}
