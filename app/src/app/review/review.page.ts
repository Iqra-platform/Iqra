import { ChangeDetectionStrategy, Component, Injector, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { quoteOf } from '../annotations/anchor';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { openReviewPdf } from './review-pdf';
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
import { REVIEW_CHIPS, daysUntilDue, filterItems, isWholeCard, normalizeSelection, type ReviewChip } from './review-logic';
import { ReviewService } from './review.service';
import { canSpeak, speak } from './translation';


/** The language notebook: saved words, phrases and sentences, and flashcard practice. */
@Component({
  selector: 'iqra-review-page',
  imports: [PracticeComponent, ReviewAreaComponent, SheetComponent, BookPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1>{{ c.title }}</h1>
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
        <div class="practice-row">
          <button type="button" class="go" data-testid="start-practice" [disabled]="rows().length === 0" (click)="startPractice()">
            {{ due().length > 0 ? p.start + ' · ' + p.dueBadge(due().length) : (bookIds().length || chips().length ? p.practiceFiltered : p.practiceAll) }}
          </button>
          @if (due().length === 0 && rows().length > 0 && bookIds().length === 0 && chips().length === 0) {
            <p class="none">{{ e.practiceNone }}</p>
          }
        </div>
        <div class="chips scroll-rail" role="group" [attr.aria-label]="l.kindsLabel" data-testid="kind-chips">
          <button type="button" class="chip" data-chip="all" [class.on]="chips().length === 0" [attr.aria-pressed]="chips().length === 0" (click)="chips.set([])">{{ l.kinds.all }}</button>
          @for (k of kinds; track k) {
            <button type="button" class="chip" [attr.data-chip]="k" [class.on]="chips().includes(k)" [attr.aria-pressed]="chips().includes(k)" (click)="toggleChip(k)">{{ l.kinds[k] }}</button>
          }
        </div>
        <iqra-book-picker [books]="books()" [categories]="categories()" [multiple]="true" [(bookIds)]="bookIds" />
        @if (rows().length === 0) {
          <p class="empty small">{{ l.noMatches }}</p>
        }
        <ul class="list">
          @for (r of rows(); track r.id) {
            <li class="card" data-testid="review-item">
              <div class="main">
                @if (r.area) {
                  <iqra-review-area [item]="r" />
                } @else {
                  <p class="text" dir="auto" [attr.lang]="r.sourceLang">{{ displayText(r.text) }}</p>
                }
                @if (!whole(r)) {
                  <p class="tr" dir="auto" [attr.lang]="r.sourceLang === 'en' ? 'ar' : 'en'">{{ r.translation }}</p>
                }
              </div>
              @if (r.context) {
                <details class="context">
                  <summary>{{ l.context }}</summary>
                  <p class="ctx" dir="auto">{{ r.context }}</p>
                </details>
              }
              @if (r.note) {
                <p class="ctx" dir="auto">{{ r.note }}</p>
              }
              <div class="meta">
                <span class="book" dir="auto">{{ titleOf(r.bookId) }}</span>
                <span class="num">{{ l.page(r.page) }}</span>
                <span class="due" [class.now]="dueIn(r) === 0">{{ l.dueIn(dueIn(r)) }}</span>
              </div>
              <div class="actions">
                @if (speech && r.text) {
                  <button type="button" class="act" [attr.aria-label]="'Listen: ' + r.text" (click)="say(r)" [innerHTML]="speakerIcon"></button>
                }
                <button type="button" class="act" (click)="edit(r)">{{ l.edit }}</button>
                @if (bookOf(r.bookId); as b) {
                  <button type="button" class="act" (click)="open(b, r)">{{ l.openInBook }}</button>
                }
                <button type="button" class="act del" (click)="remove(r)">{{ l.delete }}</button>
              </div>
            </li>
          }
        </ul>
      }
      <f-sheet [open]="editing() !== null" [title]="l.edit" (closed)="editing.set(null)">
        @if (editing(); as r) {
          @if (!r.area) {
            <label class="field">{{ l.textLabel }}<textarea #t dir="auto" rows="3" [value]="editText()" (input)="editText.set(t.value)"></textarea></label>
          }
          @if (r.annotationId && !r.area) {
            <button type="button" class="act" data-testid="restore-review-text" [disabled]="restoringText()" (click)="restoreText()">
              {{ restoringText() ? 'Reading the PDF...' : 'Use text from book' }}
            </button>
          }
          @if (!whole(r)) {
            <label class="field">{{ l.translationLabel }}<textarea #tr dir="auto" rows="2" [value]="r.translation" (input)="draft.translation = tr.value"></textarea></label>
          }
          <label class="field">{{ l.noteLabel }}<textarea #n dir="auto" rows="2" [value]="r.note ?? ''" (input)="draft.note = n.value"></textarea></label>
          <div class="sheet-actions">
            <button type="button" class="act" (click)="editing.set(null)">{{ l.cancel }}</button>
            <button type="button" class="go" data-testid="save-edit" (click)="saveEdit()">{{ l.save }}</button>
          </div>
        }
      </f-sheet>
    </section>
  `,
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
    .chip.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .field textarea { box-sizing: border-box; width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 16px var(--ui); }
    .field { display: grid; gap: 4px; margin-bottom: 10px; color: var(--muted); font: 13px var(--ui); }
    .field textarea { padding: 8px 12px; resize: vertical; }
    .list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
    .card { display: grid; gap: 6px; padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
    .main { display: grid; gap: 2px; }
    .text { margin: 0; font: 600 17px/1.45 var(--book); overflow-wrap: anywhere; }
    .text:lang(ar), .tr:lang(ar) { font-family: var(--ar); }
    .tr { margin: 0; font: 16px/1.5 var(--book); color: var(--accent); overflow-wrap: anywhere; }
    .context summary { width: fit-content; padding: 8px 4px; color: var(--accent); font: 600 13px/1.4 var(--ui); cursor: pointer; }
    .context summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .context .ctx { padding: 0 4px 4px; }
    .ctx { margin: 0; color: var(--muted); font: 13px/1.5 var(--ui); overflow-wrap: anywhere; }
    .meta { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 12px; color: var(--muted); }
    .book { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .num { font-variant-numeric: tabular-nums; }
    .due.now { color: var(--accent); font-weight: 600; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
    .act { min-height: 40px; min-width: 40px; padding: 0 4px; border: 0; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; display: inline-grid; place-items: center; }
    .act.del { color: var(--muted); }
    .sheet-actions { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .sheet-actions .go { min-height: 44px; }
    button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class ReviewPage {
  protected readonly c = REVIEW_COPY;
  protected readonly l = REVIEW_COPY.list;
  protected readonly e = REVIEW_COPY.empty;
  protected readonly p = REVIEW_COPY.practice;
  protected readonly kinds = REVIEW_CHIPS;
  protected readonly displayText = normalizeSelection;
  protected readonly speech = canSpeak();
  protected readonly speakerIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('speaker', 20));

  private readonly reviews = inject(ReviewService);
  private readonly toast = inject(ToastService);
  private readonly files = inject(FilesService);
  private readonly clock = inject(CLOCK);
  private readonly db = inject(DB);
  private readonly injector = inject(Injector);
  private readonly repo = inject(Repo);
  private readonly bookRecs = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());

  protected readonly categories = computed(() => this.categoryRecs() ?? []);
  private readonly categoryRecs = this.repo.live(() => this.db.categories.filter((c) => !c.deleted).sortBy('order'));
  protected readonly items = this.reviews.items();
  protected readonly all = computed(() => this.items() ?? []);
  /** The chips that are on; empty is All. Several can be on at once. */
  protected readonly chips = signal<ReviewChip[]>([]);
  protected readonly bookIds = signal<string[]>([]);
  protected readonly practice = signal<ReviewItem[] | null>(null);
  protected readonly editing = signal<ReviewItem | null>(null);
  protected readonly editText = signal('');
  protected readonly restoringText = signal(false);
  protected draft: { translation?: string; note?: string } = {};

  protected readonly due = computed(() => this.rows().filter((r) => r.srs.due <= this.clock.now()));
  /** Books that have saved items, for the filter. */
  protected readonly books = computed(() => {
    const ids = new Set(this.all().map((r) => r.bookId));
    return (this.bookRecs() ?? []).filter((b) => ids.has(b.id)).sort((a, b) => a.title.localeCompare(b.title));
  });
  protected readonly rows = computed(() => filterItems(this.all(), { chips: this.chips(), bookIds: this.bookIds() }));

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
    this.practice.set([...pool].sort((a, b) => a.srs.due - b.srs.due));
  }

  protected say(r: ReviewItem): void {
    speak(this.displayText(r.text), r.sourceLang);
  }

  protected open(book: Book, r: ReviewItem): void {
    this.files.openBook(book, { page: r.page, ...(r.area && r.annotationId ? { a: r.annotationId } : {}) });
  }

  protected edit(r: ReviewItem): void {
    this.draft = {};
    this.editText.set(this.displayText(r.text));
    this.editing.set(r);
  }

  protected async restoreText(): Promise<void> {
    const item = this.editing();
    if (!item?.annotationId || this.restoringText()) return;
    this.restoringText.set(true);
    try {
      const annotation = await this.db.annotations.get(item.annotationId);
      if (!annotation?.text || annotation.bookId !== item.bookId) throw new Error('Missing quote.');
      const anchor = annotation.text;
      const session = await openReviewPdf(this.db, this.injector.get(DRIVE_ADAPTER), item.bookId);
      try {
        const quote = normalizeSelection(quoteOf(await session.textItems(anchor.page), anchor.start, anchor.end));
        // An old caret range must still point at the saved passage. Only the known kaf repair may differ.
        const equivalent = (s: string) => s.replace(/\u0622/g, '\u0643');
        if (!quote || equivalent(quote) !== equivalent(normalizeSelection(anchor.quote))) throw new Error('Quote moved.');
        if (this.editing() === item) this.editText.set(quote);
      } finally {
        session.destroy();
      }
    } catch {
      if (this.editing() === item) this.toast.show('Could not recover this quote. You can edit the text directly.');
    } finally {
      this.restoringText.set(false);
    }
  }

  protected async saveEdit(): Promise<void> {
    const r = this.editing();
    if (!r) return;
    const d = this.draft;
    const text = this.editText().trim();
    const translation = d.translation?.trim();
    // An emptied text or translation keeps the old value; the item always has both.
    await this.reviews.update(r.id, {
      ...(text && text !== r.text ? { text } : {}),
      ...(translation ? { translation } : {}),
      ...(d.note !== undefined ? { note: d.note.trim() } : {}),
    });
    this.editing.set(null);
  }

  protected async remove(r: ReviewItem): Promise<void> {
    const removed = await this.reviews.remove(r.id);
    if (!removed) return;
    this.toast.show(this.l.deleted, { undo: () => void this.reviews.restore(removed) });
  }
}
