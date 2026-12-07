import { NgTemplateOutlet } from '@angular/common';
import { ViewportLayout } from '../core/viewport-layout';
import { translate } from '../core/app-language';
import { featureUsed, operationFailed, operationStarted, networkReason } from '../analytics/events';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { TagCatalog } from '../annotations/tag-catalog.service';
import { TagInputComponent } from '../annotations/tag-input.component';
import { ExpandableCardDirective, ExpandableTextComponent } from '../ui/expandable-text.component';
import { FilesService } from '../books/files.service';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import type { Book, ReviewItem } from '../core/models';
import { Repo } from '../core/repo';
import { icon } from '../ui/icons';
import { SheetComponent } from '../ui/sheet.component';
import { ToastService } from '../ui/toast.service';
import { BookPickerComponent } from '../books/library/book-picker.component';
import { ReviewAreaComponent } from './review-area.component';
import { PracticeComponent } from './practice.component';
import { REVIEW_COPY } from './review-copy';
import { REVIEW_CHIPS, chipOf, daysUntilDue, filterItems, isWholeCard, normalizeSelection, type ReviewChip } from './review-logic';
import { ReviewService } from './review.service';
import { canSpeak, speak } from './translation';


/** The language notebook: saved words, phrases and sentences, and flashcard practice. */
@Component({
  selector: 'iqra-review-page',
  imports: [NgTemplateOutlet, PracticeComponent, ReviewAreaComponent, SheetComponent, BookPickerComponent, ExpandableTextComponent, ExpandableCardDirective, TagInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="review-head">
        <h1>{{ c.title }}</h1>
        @if (wide() && !practice() && all().length) {
          <ng-container [ngTemplateOutlet]="practiceAction" />
        }
      </header>
      @if (items() === undefined) {
        <p class="empty" role="status"></p>
      } @else if (practice(); as cards) {
        <iqra-practice [cards]="cards" (exit)="practice.set(null)" />
      } @else if (all().length === 0) {
        <div class="empty" data-testid="review-empty">
          <h2>{{ e.title }}</h2>
          <p>{{ e.body }}</p>
        </div>
      } @else {
        @if (!wide()) { <ng-container [ngTemplateOutlet]="practiceAction" /> }
        <div class="review-tools">
        <div class="chips scroll-rail" role="group" [attr.aria-label]="l.kindsLabel" data-testid="kind-chips">
          <button type="button" class="chip" data-chip="all" [class.on]="chips().length === 0" [attr.aria-pressed]="chips().length === 0" (click)="chips.set([])">{{ l.kinds.all }} <span class="count">{{ counts().all }}</span></button>
          @for (k of kinds; track k) {
            @if (counts()[k] > 0 || chips().includes(k)) {
            <button type="button" class="chip" [attr.data-chip]="k" [class.on]="chips().includes(k)" [attr.aria-pressed]="chips().includes(k)" (click)="toggleChip(k)">{{ l.kinds[k] }} <span class="count">{{ counts()[k] }}</span></button>
            }
          }
        </div>
        <iqra-book-picker [books]="books()" [categories]="categories()" [multiple]="true"
          [tags]="filterTags()" [(bookIds)]="bookIds" [(tagIds)]="tags" />
        </div>
        @if (rows().length === 0) {
          <p class="empty small">{{ l.noMatches }}</p>
        }
        <ul class="list">
          @for (r of displayRows(); track r.id; let first = $first) {
            @if (wide() && (first || r.id === firstLaterId())) {
              <li class="review-group">{{ dueIds().has(r.id) ? l.dueIn(0) : laterLabel }}</li>
            }
            <li class="card" [class.annotation]="whole(r)" iqraExpandableCard data-testid="review-item">
              @if (whole(r)) {
                <div class="meta">
                  <span class="ico" aria-hidden="true" [innerHTML]="r.area ? itemIcons.area : itemIcons[r.kind === 'note' ? 'note' : 'highlight']"></span>
                  <span class="book" dir="auto">{{ titleOf(r.bookId) }}</span>
                  <span class="due" [class.now]="dueIn(r) === 0">{{ l.dueIn(dueIn(r)) }}</span>
                </div>
              }
              <div class="main">
                @if (r.area) {
                  <iqra-review-area [item]="r" />
                } @else {
                  <iqra-expandable-text class="text" [class.ar]="r.sourceLang === 'ar'" [lang]="r.sourceLang" [text]="displayText(r.text)" />
                }
                @if (!whole(r)) {
                  <iqra-expandable-text class="tr" [class.ar]="r.sourceLang === 'en'" [lang]="r.sourceLang === 'en' ? 'ar' : 'en'" [text]="r.translation" />
                }
              </div>
              @if (r.context) {
                <details class="context">
                  <summary>{{ l.context }}</summary>
                  <p class="ctx" dir="auto">{{ r.context }}</p>
                </details>
              }
              @if (r.note) {
                <div class="note"><span>{{ translate('Note', 'ملاحظة') }}</span><iqra-expandable-text class="ctx" [text]="r.note" /></div>
              }
              @if (tagCatalog.tagsFor(r).length) {
                <div class="tags" role="group" [attr.aria-label]="translate('Tags', 'الوسوم')">
                  @for (tag of tagCatalog.tagsFor(r); track tag) {
                    <span class="tag" dir="auto">{{ tag }}</span>
                  }
                </div>
              }
              @if (!whole(r)) {
              <div class="meta">
                <span class="book" dir="auto">{{ titleOf(r.bookId) }}</span>
                <span class="num">{{ l.page(r.page) }}</span>
                <span class="due" [class.now]="dueIn(r) === 0">{{ l.dueIn(dueIn(r)) }}</span>
              </div>
              }
              <div class="actions">
                @if (speech && r.text) {
                  <button type="button" class="act" [attr.aria-label]="translate('Listen: ', 'استمع: ') + r.text" (click)="say(r)" [innerHTML]="speakerIcon"></button>
                }
                <button type="button" class="act" (click)="edit(r)">{{ l.edit }}</button>
                @if (bookOf(r.bookId); as b) {
                  <button type="button" class="act" (click)="open(b, r)">{{ l.openInBook }}</button>
                }
                <button type="button" class="act del" (click)="remove(r)">{{ l.delete }}</button>
                @if (whole(r)) { <span class="num page-num">{{ l.page(r.page) }}</span> }
              </div>
            </li>
          }
        </ul>
      }
      <f-sheet [desktopSwipeToClose]="true" [open]="editing() !== null" [title]="l.edit" (closed)="editing.set(null)">
        @if (editing(); as r) {
          @if (!whole(r)) {
            <label class="field">{{ translate('Translation', 'الترجمة') }}<textarea #tr dir="auto" rows="3" [value]="r.translation" (input)="draftTranslation = tr.value"></textarea></label>
          }
          <label class="field">{{ l.noteLabel }}<textarea #n dir="auto" rows="4" [value]="r.note ?? ''" (input)="draftNote = n.value"></textarea></label>
          <iqra-tag-input [(tags)]="draftTags" [suggestions]="tagCatalog.tags()" />
          <div class="sheet-actions">
            <button type="button" class="act" (click)="editing.set(null)">{{ l.cancel }}</button>
            <button type="button" class="go" data-testid="save-edit" [disabled]="savingEdit()" (click)="saveEdit()">{{ l.save }}</button>
          </div>
        }
      </f-sheet>
      <ng-template #practiceAction>
        <div class="practice-row">
          <button type="button" class="go" data-testid="start-practice" [disabled]="rows().length === 0" (click)="startPractice()">
            {{ due().length > 0 ? p.start + ' · ' + p.dueBadge(due().length) : (filtered() ? p.practiceFiltered : p.practiceAll) }}
          </button>
          @if (due().length === 0 && rows().length > 0 && !filtered()) {
            <p class="none">{{ e.practiceNone }}</p>
          }
        </div>
      </ng-template>
    </section>
  `,
  styleUrl: './review.desktop.css',
  styles: `
    .page { padding: 16px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    h1 { margin: 0 0 12px; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .empty { margin: 32px 0; text-align: center; color: var(--muted); font-size: 15px; line-height: 1.5; }
    .empty h2 { margin: 0 0 6px; color: var(--fg); font: 600 20px var(--book); }
    .empty p { margin: 0; }
    .empty.small { margin: 16px 0; }
    .practice-row { display: grid; gap: 8px; margin-bottom: 12px; }
    .none { margin: 0; color: var(--muted); font-size: 13px; }
    .go { min-height: 48px; border: 0; border-radius: var(--radius-control); background: var(--accent); color: var(--accent-fg); font: 600 15px var(--ui); cursor: pointer; padding: 0 16px; }
    .go:disabled { opacity: .55; cursor: default; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chips { margin-bottom: 8px; }
    @media (max-width: 600px), (pointer: coarse) {
      .chips { flex-wrap: nowrap; overflow-x: auto; padding: 3px; }
      .chip { flex: none; white-space: nowrap; }
    }
    .chip { min-height: 40px; max-width: 100%; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--fg); font: 13px var(--ui); cursor: pointer; }
    .count { opacity: .78; font-variant-numeric: tabular-nums; margin-inline-start: 3px; }
    .chip.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .field textarea { box-sizing: border-box; width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 16px var(--ui); }
    .field { display: grid; gap: 4px; margin-bottom: 10px; color: var(--muted); font: 13px var(--ui); }
    .field textarea { padding: 8px 12px; resize: vertical; }
    .list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
    .card { display: grid; gap: 6px; padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
    .annotation { gap: 8px; }
    .annotation .meta, .annotation .page-num { font-size: 13px; }
    .annotation .book { color: var(--fg); font-weight: 600; }
    .annotation .ico { display: inline-grid; place-items: center; width: 20px; height: 20px; flex: none; }
    .annotation .text { font: 15px/1.5 var(--ui); border-inline-start: 2px solid var(--line); padding-inline-start: 9px; }
    .annotation .note .ctx { color: var(--fg); font: 15px/1.5 var(--ui); }
    .annotation .note > span { display: block; margin-bottom: 4px; }
    .page-num { margin-inline-start: auto; color: var(--muted); }
    .main { display: grid; gap: 2px; }
    .text { margin: 0; font: 600 17px/1.45 var(--book); overflow-wrap: anywhere; }
    .text.ar, .tr.ar { font-family: var(--ar); }
    .tr { margin: 0; font: 16px/1.5 var(--book); color: var(--accent); overflow-wrap: anywhere; }
    .context summary { width: fit-content; padding: 8px 4px; color: var(--accent); font: 600 13px/1.4 var(--ui); cursor: pointer; }
    .context summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .context .ctx { padding: 0 4px 4px; }
    .ctx { margin: 0; color: var(--muted); font: 13px/1.5 var(--ui); overflow-wrap: anywhere; }
    .note > span { font-size: 12px; font-weight: 600; color: var(--muted); }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; }
    .tag { padding: 1px 8px; border-radius: 999px; background: var(--surface-2); color: var(--muted); font-size: 12px; }
    .meta { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; color: var(--muted); }
    .book { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .num { font-variant-numeric: tabular-nums; }
    .due.now { color: var(--accent); font-weight: 600; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
    .act { min-height: 40px; min-width: 40px; padding: 0 4px; border: 0; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; display: inline-grid; place-items: center; }
    .act.del { color: var(--muted); }
    .sheet-actions { margin-top: 14px; display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .sheet-actions .go { min-height: 44px; }
    button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class ReviewPage {
  protected readonly translate = translate;
  protected readonly c = REVIEW_COPY;
  protected readonly l = REVIEW_COPY.list;
  protected readonly e = REVIEW_COPY.empty;
  protected readonly p = REVIEW_COPY.practice;
  protected readonly kinds = REVIEW_CHIPS;
  protected readonly displayText = normalizeSelection;
  protected readonly speech = canSpeak();
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly speakerIcon = this.sanitizer.bypassSecurityTrustHtml(icon('speaker', 20));
  protected readonly itemIcons = {
    area: this.sanitizer.bypassSecurityTrustHtml(icon('areaSelect', 18)),
    note: this.sanitizer.bypassSecurityTrustHtml(icon('note', 18)),
    highlight: this.sanitizer.bypassSecurityTrustHtml(icon('highlighter', 18)),
  };

  private readonly reviews = inject(ReviewService);
  private readonly toast = inject(ToastService);
  private readonly files = inject(FilesService);
  private readonly clock = inject(CLOCK);
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly bookRecs = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());

  protected readonly categories = computed(() => this.categoryRecs() ?? []);
  private readonly categoryRecs = this.repo.live(() => this.db.categories.filter((c) => !c.deleted).sortBy('order'));
  protected readonly tagCatalog = inject(TagCatalog);
  protected readonly items = this.reviews.items();
  protected readonly all = computed(() => this.items() ?? []);
  /** The chips that are on; empty is All. Several can be on at once. */
  protected readonly chips = signal<ReviewChip[]>([]);
  protected readonly bookIds = signal<string[]>([]);
  protected readonly practice = signal<ReviewItem[] | null>(null);
  protected readonly editing = signal<ReviewItem | null>(null);
  protected readonly tags = signal<string[]>([]);
  protected readonly draftTags = signal<string[]>([]);
  protected readonly savingEdit = signal(false);
  protected draftNote = '';
  protected draftTranslation = '';
  private originalTags: readonly string[] = [];
  protected readonly filtered = computed(() => !!(this.bookIds().length || this.chips().length || this.tags().length));
  protected readonly filterTags = computed(() => {
    const used = new Set(this.all().flatMap((r) => this.tagCatalog.tagsFor(r)));
    return this.tagCatalog.tags().filter((tag) => used.has(tag));
  });

  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly laterLabel = translate('Later', 'لاحقًا');
  protected readonly dueIds = computed(() => new Set(this.due().map((item) => item.id)));
  protected readonly displayRows = computed(() => {
    const rows = this.rows();
    if (!this.wide()) return rows;
    const due = this.dueIds();
    return [...rows.filter((item) => due.has(item.id)), ...rows.filter((item) => !due.has(item.id))];
  });
  protected readonly firstLaterId = computed(() => this.displayRows().find((item) => !this.dueIds().has(item.id))?.id);
  protected readonly due = computed(() => this.rows().filter((r) => r.srs.due <= this.clock.now()));
  /** Books that have saved items, for the filter. */
  protected readonly books = computed(() => {
    const ids = new Set(this.all().map((r) => r.bookId));
    return (this.bookRecs() ?? []).filter((b) => ids.has(b.id)).sort((a, b) => a.title.localeCompare(b.title));
  });
  private readonly matches = computed(() => filterItems(this.all(), { chips: [], bookIds: this.bookIds() })
    .filter((item) => this.tags().every((tag) => this.tagCatalog.tagsFor(item).includes(tag))));

  protected readonly counts = computed(() => {
    const counts: Record<ReviewChip | 'all', number> = { all: this.matches().length, word: 0, sentence: 0, note: 0, highlight: 0 };
    for (const item of this.matches()) counts[chipOf(item)]++;
    return counts;
  });

  protected readonly rows = computed(() => {
    const chips = this.chips();
    return this.matches().filter((item) => chips.length === 0 || chips.includes(chipOf(item)));
  });

  constructor() {
    featureUsed('review', 'open');
  }

  protected titleOf(id: string): string {
    return this.bookOf(id)?.title ?? '';
  }

  protected bookOf(id: string): Book | undefined {
    return (this.bookRecs() ?? []).find((b) => b.id === id);
  }

  protected dueIn(r: ReviewItem): number {
    return daysUntilDue(r, this.clock.now());
  }

  protected toggleChip(k: ReviewChip): void {
    this.chips.update((on) => (on.includes(k) ? on.filter((x) => x !== k) : [...on, k]));
  }

  protected whole(r: ReviewItem): boolean {
    return isWholeCard(r);
  }

  /** Starts with due matches, or all matches when none are due. */
  protected startPractice(): void {
    const due = this.due();
    const pool = due.length > 0 ? due : this.rows();
    if (pool.length === 0) return;
    featureUsed('practice');
    this.practice.set([...pool].sort((a, b) => a.srs.due - b.srs.due));
  }

  protected say(r: ReviewItem): void {
    speak(this.displayText(r.text), r.sourceLang);
  }

  protected open(book: Book, r: ReviewItem): void {
    this.files.openBook(book, { page: r.page, ...((r.area || book.format === 'epub') && r.annotationId ? { a: r.annotationId } : {}) });
  }

  protected edit(r: ReviewItem): void {
    featureUsed('edit');
    this.draftNote = r.note ?? '';
    this.draftTranslation = r.translation;
    this.originalTags = this.tagCatalog.tagsFor(r);
    this.draftTags.set([...this.originalTags]);
    this.editing.set(r);
  }

  protected async saveEdit(): Promise<void> {
    const item = this.editing();
    if (!item || this.savingEdit()) return;
    const tags = this.draftTags();
    const note = this.draftNote.trim();
    const translation = this.draftTranslation.trim();
    this.savingEdit.set(true);
    operationStarted('edit');
    try {
      if (tags.length !== this.originalTags.length || tags.some((tag) => !this.originalTags.includes(tag))) {
        await this.reviews.updateTags(item, tags);
      }
      const patch = {
        ...(note !== (item.note ?? '') ? { note } : {}),
        ...(!this.whole(item) && translation && translation !== item.translation ? { translation } : {}),
      };
      if (Object.keys(patch).length) await this.reviews.update(item.id, patch);
      if (this.editing() === item) this.editing.set(null);
    } catch (error) {
      operationFailed('edit', networkReason(error));
      this.toast.show(REVIEW_COPY.sheet.saveFailed);
    } finally {
      this.savingEdit.set(false);
    }
  }

  protected async remove(r: ReviewItem): Promise<void> {
    const removed = await this.reviews.remove(r.id);
    if (!removed) return;
    this.toast.show(this.l.deleted, { undo: () => void this.reviews.restore(removed) });
  }
}
