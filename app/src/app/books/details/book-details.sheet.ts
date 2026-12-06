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
import { pageTurnFields, pageTurnForBook, type PageTurnPreference } from '../../core/reading-preferences';
import type { Book, BookSubject, ID } from '../../core/models';
import { COPY } from '../../ui/copy';
import { SheetComponent } from '../../ui/sheet.component';
import { ToastService } from '../../ui/toast.service';
import { CatalogService } from '../catalog.service';
import { FilesService } from '../files.service';
import { SUBJECTS, isSubject } from '../subject/subjects';
import { BookDetailsService } from './book-details.service';

const MIB = 1024 * 1024;
const STATUSES: readonly Book['status'][] = ['to-read', 'reading', 'paused', 'finished'];
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Edits held until Save. `upNext` stays null until the switch is touched, so it follows the live list. */
interface Draft {
  title: string;
  author: string;
  status: Book['status'];
  categoryIds: ID[];
  subject: BookSubject | undefined;
  rating: number | undefined;
  review: string;
  upNext: boolean | null;
  progressMode: Book['progressMode'] | null;
  pageMode: PageTurnPreference | null;
}

function draftOf(b: Book): Draft {
  return {
    title: b.title,
    author: b.author,
    status: b.status,
    categoryIds: [...b.categoryIds],
    subject: isSubject(b.subject) ? b.subject : undefined,
    rating: b.rating,
    review: b.review ?? '',
    upNext: null,
    progressMode: null,
    pageMode: null,
  };
}

/** Edits a book's details. Changes stay in a draft until Save; Cancel discards them. */
@Component({
  imports: [SheetComponent],
  selector: 'iqra-book-details-sheet',
  template: `
    @let b = book();
    @let d = draft();
    <f-sheet [roomyDesktop]="true" [open]="!!b && !!d" [title]="confirmReset() ? reread.title : copy.title" [tall]="!confirmReset()" (closed)="cancel()">
      @if (confirmReset()) {
        <p>{{ reread.body }}</p>
      } @else if (b && d) {
        <div class="seg" role="group" [attr.aria-label]="copy.title">
          <button type="button" [attr.aria-pressed]="tab() === 'details'" (click)="tab.set('details')">
            {{ copy.tabDetails }}
          </button>
          <button type="button" [attr.aria-pressed]="tab() === 'stats'" (click)="tab.set('stats')">
            {{ copy.tabStats }}
          </button>
        </div>

        @if (tab() === 'details') {
          <section class="detail-card" aria-labelledby="bd-info">
            <h4 id="bd-info">{{ translate('Book information', 'معلومات الكتاب') }}</h4>
            <label class="lbl" for="bd-title">{{ copy.titleLabel }}</label>
            <input id="bd-title" class="field" dir="auto" [value]="d.title" (input)="setText('title', $event)" />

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
            <div class="chips" role="group" aria-labelledby="bd-cats-lbl">
              @for (c of categories(); track c.id) {
                <button type="button" class="chip" [attr.aria-pressed]="d.categoryIds.includes(c.id)" (click)="toggleCategory(c.id)">
                  {{ c.name }}
                </button>
              }
              @if (addingCategory()) {
                <form class="category-entry" (submit)="submitCategory($event)" (keydown.escape)="cancelCategory($event)">
                  <input #newCategory class="chip-input" dir="auto" enterkeyhint="done"
                    [attr.aria-label]="copy.newCategory" [value]="categoryName()"
                    (input)="categoryName.set(newCategory.value)" [readOnly]="categorySaving()" />
                  <button type="submit" class="chip add" [disabled]="!categoryName().trim() || categorySaving()">{{ categoryCopy.add }}</button>
                  <button type="button" class="chip" [disabled]="categorySaving()" (click)="cancelCategory()">{{ common.cancel }}</button>
                </form>
              } @else {
                <button type="button" class="chip add" (click)="startAddCategory()">+ {{ copy.newCategory }}</button>
              }
            </div>

            <span class="lbl" id="bd-subject-lbl">{{ translate('Subject', 'المجال') }}</span>
            <p class="hint">{{ translate('Optional. Used for subject badges.', 'اختياري، ويُستخدم في أوسمة المجالات.') }}</p>
            <div class="chips" role="group" aria-labelledby="bd-subject-lbl">
              @for (s of subjects; track s.id) {
                <button type="button" class="chip" [attr.aria-pressed]="d.subject === s.id" (click)="toggleSubject(s.id)">
                  {{ translate(s.en, s.ar) }}
                </button>
              }
            </div>

          </section>
          <section class="detail-card" aria-labelledby="bd-impressions">
            <h4 id="bd-impressions">{{ translate('Rating and review', 'التقييم والانطباع') }}</h4>
            <span class="lbl" id="bd-rating-lbl">{{ copy.rating }}</span>
            <div class="rating" role="group" aria-labelledby="bd-rating-lbl">
              @for (n of ratings; track n) {
                <button type="button" class="rate" [attr.aria-pressed]="d.rating === n" (click)="toggleRating(n)">
                  {{ n }}
                </button>
              }
              <span class="rate-value">{{ d.rating ? copy.ratingOf(d.rating) : copy.ratingNone }}</span>
            </div>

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
          <section class="detail-card" aria-labelledby="bd-reading">
            <h4 id="bd-reading">{{ translate('Reading settings', 'إعدادات القراءة') }}</h4>
            <div class="switch-row">
              <span id="bd-upnext-lbl">{{ copy.upNext }}</span>
              <button
                type="button"
                class="switch"
                role="switch"
                aria-labelledby="bd-upnext-lbl"
                [attr.aria-checked]="upNextOn()"
                (click)="set('upNext', !upNextOn())"
              ></button>
            </div>

            @if (b.format !== 'epub') {
            <span class="lbl" id="bd-progress-lbl">{{ copy.progressMode }}</span>
            <div class="seg" role="group" aria-labelledby="bd-progress-lbl">
              <button type="button" [attr.aria-pressed]="(d.progressMode ?? b.progressMode) === 'last-page'" (click)="set('progressMode', 'last-page')">
                {{ copy.lastPage }}
              </button>
              <button type="button" [attr.aria-pressed]="(d.progressMode ?? b.progressMode) === 'marked'" (click)="set('progressMode', 'marked')">
                {{ copy.marked }}
              </button>
            </div>

            }

            @let turn = d.pageMode ?? pageTurnForBook(b);
            <span class="lbl" id="bd-page-lbl">{{ copy.pageMode }}</span>
            <div class="seg" role="group" aria-labelledby="bd-page-lbl">
              @if (b.format !== 'epub') {
                <button type="button" [attr.aria-pressed]="turn === 'swipe'" (click)="set('pageMode', 'swipe')">
                  {{ copy.swipe }}
                </button>
              }
              <button type="button" [attr.aria-pressed]="turn === 'scroll'" (click)="set('pageMode', 'scroll')">
                {{ copy.scroll }}
              </button>
              <button type="button" [attr.aria-pressed]="turn === 'curl'" (click)="set('pageMode', 'curl')">
                {{ realisticTurn }}
              </button>
            </div>
          </section>
          <section class="detail-card" aria-labelledby="bd-file-lbl">
            <h4 id="bd-file-lbl">{{ copy.file }}</h4>
            <div class="fileinfo">
              <div class="grow">
                <div>{{ b.format === 'epub' ? epubFileInfo(b) : copy.fileInfo(sizeMb(b), b.pageCount) }}</div>
                <div class="sub">{{ fileStatus(b) }}</div>
                @if (files.downloadProgress().has(b.id)) {
                  <progress max="1" [attr.aria-label]="translate('Download progress', 'تقدّم التنزيل')" [attr.value]="files.downloadProgress().get(b.id) ?? null"></progress>
                }
              </div>
              @if (files.downloaded().has(b.id) && b.driveFileId === '') {
                <div class="sub">{{ removeCopy.stillUploading }}</div>
              } @else if (files.downloaded().has(b.id)) {
                <button type="button" class="btn-ghost" (click)="files.removeLocal(b)">{{ copy.removeDownload }}</button>
              } @else {
                <button
                  type="button"
                  class="btn-primary"
                  [disabled]="files.downloadProgress().has(b.id)"
                  (click)="files.download(b, { open: false })"
                >
                  {{ copy.download }}
                </button>
              }
            </div>
          </section>
        } @else {
          <ng-container #statsHost />
        }
      }

      <div sheet-foot class="foot-row">
        @if (confirmReset()) {
          <span class="spacer"></span>
          <button #resetCancel type="button" class="btn-ghost" [disabled]="saving()" (click)="cancel()">{{ common.cancel }}</button>
          <button type="button" class="btn-primary" [disabled]="saving()" (click)="save(true)">{{ reread.confirm }}</button>
        } @else {
          <button type="button" class="btn-ghost danger" [disabled]="!b" (click)="removeBook()">{{ copy.remove }}</button>
          <span class="spacer"></span>
          <button type="button" class="btn-ghost" (click)="cancel()">{{ common.cancel }}</button>
          <button #saveButton type="button" class="btn-primary" [disabled]="!canSave() || saving() || categorySaving()" (click)="save()">{{ copy.save }}</button>
        }
      </div>
    </f-sheet>
  `,
  styles: `
    .detail-card { margin-top: 12px; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .detail-card h4 { margin: 0 0 8px; color: var(--fg); font-size: 14px; }
    progress { width: 100%; accent-color: var(--accent); }
    .seg { display: flex; background: var(--surface-2); border-radius: 12px; padding: 3px; gap: 2px; }
    .seg button {
      flex: 1;
      min-height: 40px;
      border: 0;
      background: none;
      padding: 8px 4px;
      border-radius: 9px;
      font-size: 13px;
      font-weight: 500;
      color: var(--muted);
      white-space: nowrap;
    }
    .seg button[aria-pressed="true"] {
      background: var(--surface);
      color: var(--fg);
      box-shadow: 0 1px 3px rgba(0, 0, 0, .12);
    }
    .lbl {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      margin: 14px 0 6px;
      text-transform: uppercase;
      letter-spacing: .06em;
    }
    .field {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 11px 12px;
      font: inherit;
      font-size: 14.5px;
      background: var(--surface-2);
      color: var(--fg);
      line-height: 1.5;
    }
    textarea.field { resize: vertical; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip {
      min-height: 40px;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 13px;
      background: var(--surface);
      color: var(--fg);
      white-space: nowrap;
    }
    .chip[aria-pressed="true"] {
      background: var(--fg);
      color: var(--surface);
      border-color: var(--fg);
    }
    .hint { margin: -2px 0 8px; font-size: 12.5px; color: var(--muted); }
    .chip.add { color: var(--accent); border-style: dashed; }
    .category-entry { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; max-width: 100%; }
    .category-entry button:disabled { opacity: .55; }
    .chip-input {
      min-height: 40px;
      width: 9em;
      border: 1px solid var(--accent);
      border-radius: 999px;
      padding: 6px 12px;
      font: inherit;
      font-size: 13px;
      background: var(--surface);
      color: var(--fg);
    }
    .rating { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .rate {
      width: 40px;
      height: 40px;
      flex: none;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: var(--surface);
      color: var(--fg);
      font-weight: 600;
      font-size: 13.5px;
    }
    .rate[aria-pressed="true"] { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
    .rate-value { margin-inline-start: 4px; font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 18px;
      font-size: 14.5px;
    }
    .switch {
      width: 44px;
      height: 26px;
      border-radius: 999px;
      background: var(--line);
      border: 0;
      position: relative;
      flex: none;
      padding: 0;
    }
    .switch::after {
      content: "";
      position: absolute;
      top: 3px;
      left: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--surface);
      box-shadow: 0 1px 3px rgba(0, 0, 0, .25);
    }
    .switch[aria-checked="true"] { background: var(--accent); }
    .switch[aria-checked="true"]::after { transform: translateX(18px); }
    .fileinfo {
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--surface-2);
      font-size: 13px;
      margin-top: 14px;
    }
    .fileinfo .grow { flex: 1; min-width: 0; }
    .fileinfo .sub { color: var(--muted); font-size: 12px; margin-top: 2px; }
    .btn-primary, .btn-ghost {
      min-height: 40px;
      border: 0;
      border-radius: 12px;
      padding: 10px 14px;
      font-weight: 600;
      white-space: nowrap;
    }
    .btn-primary { background: var(--accent); color: var(--accent-fg); }
    .btn-primary:disabled { opacity: .55; cursor: default; }
    .btn-ghost { background: none; color: var(--muted); }
    .btn-ghost:hover { background: var(--surface-2); color: var(--fg); }
    .btn-ghost.danger { color: var(--danger); }
    .foot-row { display: flex; align-items: center; gap: 6px; width: 100%; }
    .spacer { flex: 1; }
  `,
})
export class BookDetailsSheetComponent {
  protected readonly translate = translate;
  protected readonly details = inject(BookDetailsService);
  protected readonly files = inject(FilesService);
  private readonly catalog = inject(CatalogService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);

  protected readonly copy = COPY.details;
  protected readonly realisticTurn = COPY.reader.realisticTurn;
  protected readonly pageTurnForBook = pageTurnForBook;
  protected readonly reread = COPY.reread;
  protected readonly removeCopy = COPY.remove;
  protected readonly common = COPY.common;
  protected readonly copyStatus = COPY.status;
  protected readonly statuses = STATUSES;
  protected readonly ratings = RATINGS;
  protected readonly subjects = SUBJECTS;
  protected readonly categories = this.catalog.categories;

  protected readonly book = this.details.openBook;
  protected readonly draft = signal<Draft | null>(null);
  protected readonly tab = signal<'details' | 'stats'>('details');
  protected readonly addingCategory = signal(false);
  protected readonly categoryName = signal('');
  protected readonly categorySaving = signal(false);
  protected readonly categoryCopy = COPY.categoryBar;
  private readonly newCategoryInput = viewChild<ElementRef<HTMLInputElement>>('newCategory');

  protected readonly upNextOn = computed(() => {
    const b = this.book();
    const d = this.draft();
    if (!b || !d) return false;
    return d.upNext ?? this.catalog.upNext().includes(b.id);
  });
  protected readonly canSave = computed(() => (this.draft()?.title.trim() ?? '') !== '');

  private readonly statsHost = viewChild('statsHost', { read: ViewContainerRef });
  private statsRef: ComponentRef<{ book: unknown }> | null = null;
  private loadedId: ID | null = null;
  protected readonly saving = signal(false);
  protected readonly confirmReset = signal(false);
  private readonly resetCancel = viewChild<ElementRef<HTMLButtonElement>>('resetCancel');
  private readonly saveButton = viewChild<ElementRef<HTMLButtonElement>>('saveButton');

  constructor() {
    // The Stats tab is loaded on demand so its code stays out of the main bundle.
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

    // Loads a fresh draft when a different book opens. Live updates to the same book do not overwrite edits.
    effect(() => {
      const b = this.book();
      untracked(() => {
        if (!b) {
          this.loadedId = null;
          this.draft.set(null);
          this.confirmReset.set(false);
          return;
        }
        if (b.id === this.loadedId) return;
        this.loadedId = b.id;
        this.tab.set(this.details.openTab());
        this.addingCategory.set(false);
        this.categoryName.set('');
        this.draft.set(draftOf(b));
      });
    });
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

  /** Tapping the chosen rating again clears it. */
  protected toggleRating(n: number): void {
    this.set('rating', this.draft()?.rating === n ? undefined : n);
  }

  protected fileStatus(b: Book): string {
    const progress = this.files.downloadProgress().get(b.id);
    if (this.files.downloadProgress().has(b.id)) return progress === undefined ? COPY.open.downloadingUnknown : COPY.open.downloading(Math.round(progress * 100));
    return this.files.downloaded().has(b.id) ? this.copy.onDevice : this.copy.notDownloaded;
  }

  protected sizeMb(b: Book): string {
    return (b.sizeBytes / MIB).toFixed(1);
  }

  protected epubFileInfo(b: Book): string {
    const mb = this.sizeMb(b);
    return translate(`EPUB · ${mb} MB`, `EPUB · ${mb} ميغابايت`);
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

  protected async save(resetConfirmed = false): Promise<void> {
    const b = this.book();
    if (!b || this.saving() || this.categorySaving() || !this.canSave()) return;
    if (this.addingCategory() && this.categoryName().trim() && !(await this.commitCategory())) return;
    const d = this.draft();
    if (!d || this.book()?.id !== b.id) return;
    this.saving.set(true);
    try {
      const upNext = this.upNextOn();
      const saved = await this.details.save(b.id, {
        title: d.title.trim(),
        author: d.author.trim(),
        status: d.status,
        categoryIds: d.categoryIds,
        subject: d.subject,
        ...(d.progressMode && { progressMode: d.progressMode }),
        ...(d.pageMode && pageTurnFields(d.pageMode)),
        rating: d.rating,
        review: d.review.trim() ? d.review : undefined,
      }, resetConfirmed);
      if (saved === 'confirm') {
        this.confirmReset.set(true);
        afterNextRender(() => this.resetCancel()?.nativeElement.focus(), { injector: this.injector });
        return;
      }
      if (!saved) return;
      await this.catalog.toggleUpNext(b.id, upNext);
      this.details.close();
      this.toast.show(this.copy.saved);
    } catch (error) {
      console.warn('Could not save the book details', error);
      this.toast.show(this.reread.saveFailed);
    } finally {
      this.saving.set(false);
    }
  }
}
