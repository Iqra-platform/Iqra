import { NgTemplateOutlet } from '@angular/common';
import { ViewportLayout } from '../core/viewport-layout';
import { translate } from '../core/app-language';
import { featureUsed, operationFailed, operationStarted, networkReason } from '../analytics/events';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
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
import { BookCoverComponent } from '../pages/library/book-cover.component';
import { IconComponent } from '../ui/icon.component';
import { ViewSortSheet, type SortOption, type ViewOption } from '../ui/view-sort.sheet';
import {
  REVIEW_SORTS, groupReviewByBook, markReviewTipSeen, questionOf, reviewTipSeen, saveReviewSort, saveReviewView, savedReviewSort,
  savedReviewView, sortReview, type ReviewSort, type ReviewView,
} from './review-view';
import { canSpeak, speak } from './translation';


/** The language notebook: saved words, phrases and sentences, and flashcard practice. */
@Component({
  selector: 'iqra-review-page',
  imports: [NgTemplateOutlet, PracticeComponent, ReviewAreaComponent, SheetComponent, BookPickerComponent, ExpandableTextComponent, ExpandableCardDirective, TagInputComponent,
    IconComponent, ViewSortSheet, BookCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="review-head">
        <div class="title-row">
          <h1>{{ c.title }}</h1>
          @if (all().length && !practice()) {
            <button type="button" class="help" data-testid="review-help" [attr.aria-label]="v.help" (click)="helpOpen.set(true)">
              <f-icon name="help" [size]="22" />
            </button>
          }
        </div>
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
          <div class="tool-row">
            <iqra-book-picker [books]="books()" [categories]="categories()" [multiple]="true"
              [tags]="filterTags()" [(bookIds)]="bookIds" [(tagIds)]="tags" />
            <button type="button" class="sortbtn" data-testid="review-sort" [attr.aria-label]="sortLabel()" (click)="sortOpen.set(true)">
              <f-icon [name]="view() === 'book' ? 'viewBooks' : 'sort'" [size]="18" /><span>{{ v.sortShort[sort()] }}</span>
            </button>
          </div>
          <div class="chips scroll-rail" role="group" [attr.aria-label]="l.kindsLabel" data-testid="kind-chips">
            <button type="button" class="chip" data-chip="all" [class.on]="chips().length === 0" [attr.aria-pressed]="chips().length === 0" (click)="chips.set([])">{{ l.kinds.all }} <span class="count">{{ counts().all }}</span></button>
            @for (k of kinds; track k) {
              @if (counts()[k] > 0 || chips().includes(k)) {
              <button type="button" class="chip" [attr.data-chip]="k" [class.on]="chips().includes(k)" [attr.aria-pressed]="chips().includes(k)" (click)="toggleChip(k)">{{ l.kinds[k] }} <span class="count">{{ counts()[k] }}</span></button>
              }
            }
          </div>
        </div>
        @if (rows().length === 0) {
          <p class="empty small">{{ l.noMatches }}</p>
        }
        @if (view() === 'book') {
          @for (g of bookGroups(); track g.bookId) {
            <section class="group">
              <button type="button" class="group-head" [attr.aria-expanded]="!collapsed().has(g.bookId)" (click)="toggleGroup(g.bookId)">
                @if (bookOf(g.bookId); as b) { <iqra-book-cover class="gcover" [book]="b" /> }
                <span class="group-text"><strong><bdi>{{ g.title }}</bdi></strong><small>{{ v.count(g.items.length) }}</small></span>
                <f-icon class="chev" name="chevD" [size]="20" />
              </button>
              @if (!collapsed().has(g.bookId)) {
                <ul class="list joined">
                  @for (r of g.items; track r.id) {
                    <ng-container [ngTemplateOutlet]="cardTpl" [ngTemplateOutletContext]="{ $implicit: r }" />
                  }
                </ul>
              }
            </section>
          }
        } @else {
          <ul class="list">
            @for (r of sorted(); track r.id; let first = $first) {
              @if (dueHeaders() && (first || r.id === firstLaterId())) {
                <li class="review-group" data-testid="review-group">{{ dueIds().has(r.id) ? v.dueNow(due().length) : laterLabel }}</li>
              }
              <ng-container [ngTemplateOutlet]="cardTpl" [ngTemplateOutletContext]="{ $implicit: r }" />
            }
          </ul>
        }
      }
      <ng-template #cardTpl let-r>
        <li class="card" [class.annotation]="whole(r)" iqraExpandableCard data-testid="review-item">
          @if (whole(r)) {
            @if (questionOf(r); as q) {
              <p class="question" dir="auto" data-testid="item-question"><span class="q-label">{{ p.questionLabel }}</span><bdi>{{ q }}</bdi></p>
            }
            @if (r.area) {
              <iqra-review-area [item]="r" />
            } @else {
              <iqra-expandable-text class="text quote" [attr.dir]="r.sourceLang === 'ar' ? 'rtl' : 'ltr'" [class.ar]="r.sourceLang === 'ar'" [lang]="r.sourceLang" [text]="displayText(r.text)" />
            }
          } @else {
            <div class="main">
              <iqra-expandable-text class="text word" [class.ar]="r.sourceLang === 'ar'" [lang]="r.sourceLang" [text]="displayText(r.text)" />
              <iqra-expandable-text class="tr" [class.ar]="r.sourceLang === 'en'" [lang]="r.sourceLang === 'en' ? 'ar' : 'en'" [text]="r.translation" />
            </div>
            @if (r.context) {
              <details class="context">
                <summary>{{ l.context }}</summary>
                <p class="ctx" dir="auto">{{ r.context }}</p>
              </details>
            }
          }
          @if (r.note) {
            <iqra-expandable-text class="note-box" [text]="r.note" />
          }
          <div class="foot">
            <span class="meta">
              @if (whole(r)) {
                <span class="ico" aria-hidden="true" [innerHTML]="r.area ? itemIcons.area : itemIcons[r.kind === 'note' ? 'note' : 'highlight']"></span>
              }
              @if (view() !== 'book') { <span class="book">{{ titleOf(r.bookId) }}</span><span class="sep" aria-hidden="true">·</span> }
              <span class="num">{{ l.page(r.page) }}</span>
              @if (!dueHeaders()) {
                <span class="sep" aria-hidden="true">·</span><span class="due" [class.now]="dueIn(r) === 0" data-testid="item-due">{{ l.dueIn(dueIn(r)) }}</span>
              }
              @for (tag of tagCatalog.tagsFor(r); track tag) {
                <span class="tag" dir="auto">{{ tag }}</span>
              }
            </span>
            @if (speech && r.text && !whole(r)) {
              <button type="button" class="icon-btn" [attr.aria-label]="translate('Listen: ', 'استمع: ') + r.text" (click)="say(r)"><f-icon name="speaker" [size]="20" /></button>
            }
            <button type="button" class="icon-btn" data-testid="review-more" [attr.aria-label]="v.more" (click)="menuItem.set(r)"><f-icon name="more" [size]="22" /></button>
          </div>
        </li>
      </ng-template>
      <iqra-view-sort-sheet [open]="sortOpen()" [views]="viewOptions" [sorts]="sortOptions" [(view)]="view" [(sort)]="sort" (closed)="sortOpen.set(false)" />
      <f-sheet [open]="!!menuItem()" [title]="v.more" (closed)="menuItem.set(null)">
        @if (menuItem(); as r) {
          <p class="menu-preview" dir="auto">{{ questionOf(r) || displayText(r.text) || r.note }}</p>
          <div class="set-list" data-testid="review-menu">
            <button type="button" class="set-row" (click)="menuItem.set(null); edit(r)"><f-icon class="set-icon" name="edit" /><span class="set-text"><span class="set-title">{{ whole(r) ? v.editWithQuestion : l.edit }}</span></span></button>
            @if (bookOf(r.bookId); as b) {
              <button type="button" class="set-row" (click)="menuItem.set(null); open(b, r)"><f-icon class="set-icon" name="external" /><span class="set-text"><span class="set-title">{{ l.openInBook }}</span></span></button>
            }
            @if (r.annotationId) {
              <button type="button" class="set-row" (click)="menuItem.set(null); openNote(r)"><f-icon class="set-icon" name="note" /><span class="set-text"><span class="set-title">{{ v.openNote }}</span></span></button>
            }
          </div>
          <div class="set-list menu-danger">
            <button type="button" class="set-row danger" (click)="menuItem.set(null); remove(r)"><f-icon class="set-icon" name="trash" /><span class="set-text"><span class="set-title">{{ l.delete }}</span></span></button>
          </div>
        }
      </f-sheet>
      <f-sheet [open]="helpOpen()" [title]="v.helpTitle" (closed)="closeHelp()">
        <ul class="help-list" data-testid="review-help-sheet">
          <li><f-icon name="history" [size]="20" />{{ v.helpGrades }}</li>
          <li><f-icon name="translate" [size]="20" />{{ v.helpBothWays }}</li>
          <li><f-icon name="edit" [size]="20" />{{ v.helpQuestion }}</li>
        </ul>
        <button type="button" class="set-btn got-it" sheet-foot (click)="closeHelp()">{{ v.gotIt }}</button>
      </f-sheet>
      <f-sheet [desktopSwipeToClose]="true" [open]="editing() !== null" [title]="l.edit" (closed)="editing.set(null)">
        @if (editing(); as r) {
          @if (!whole(r)) {
            <label class="field">{{ translate('Translation', 'الترجمة') }}<textarea #tr dir="auto" rows="3" [value]="r.translation" (input)="draftTranslation = tr.value"></textarea></label>
          } @else {
            <label class="field">{{ v.questionField }}<textarea #q dir="auto" rows="2" data-testid="question-input" [placeholder]="v.questionPlaceholder" [value]="r.question ?? ''" (input)="draftQuestion = q.value"></textarea></label>
            <p class="field-hint">{{ v.questionHint }}</p>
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
    .title-row { display: flex; align-items: center; gap: 2px; margin: 0 0 12px; }
    h1 { margin: 0; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .icon-btn { display: inline-grid; place-items: center; flex: none; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; }
    .help { display: inline-grid; place-items: center; flex: none; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; margin-top: 4px; }
    .icon-btn:last-child { margin-inline-end: -8px; }
    .empty { margin: 32px 0; text-align: center; color: var(--muted); font-size: 15px; line-height: 1.5; }
    .empty h2 { margin: 0 0 6px; color: var(--fg); font: 600 20px var(--book); }
    .empty p { margin: 0; }
    .empty.small { margin: 16px 0; }
    .practice-row { display: grid; gap: 8px; margin-bottom: 12px; }
    .none { margin: 0; color: var(--muted); font-size: 13px; }
    .go { min-height: 48px; border: 0; border-radius: var(--radius-control); background: var(--accent); color: var(--accent-fg); font: 600 15px var(--ui); cursor: pointer; padding: 0 16px; }
    .go:disabled { opacity: .55; cursor: default; }
    .review-tools { display: flex; flex-direction: column; }
    .tool-row { order: 2; display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
    .tool-row iqra-book-picker { margin: 0; min-width: 0; }
    .tool-row .sortbtn { margin-inline-start: auto; }
    .sortbtn { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--fg); font: 500 13px var(--ui); cursor: pointer; }
    .sortbtn f-icon { color: var(--muted); }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    @media (max-width: 600px), (pointer: coarse) {
      .chips { flex-wrap: nowrap; overflow-x: auto; padding: 3px; }
      .chip { flex: none; white-space: nowrap; }
    }
    .chip { min-height: 40px; max-width: 100%; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--fg); font: 13px var(--ui); cursor: pointer; }
    .count { opacity: .78; font-variant-numeric: tabular-nums; margin-inline-start: 3px; }
    .chip.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .field textarea { box-sizing: border-box; width: 100%; min-height: 44px; padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 16px var(--ui); resize: vertical; }
    .field { display: grid; gap: 4px; margin-bottom: 10px; color: var(--muted); font: 13px var(--ui); }
    .field-hint { margin: -6px 2px 12px; color: var(--muted); font-size: 12px; }
    .list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
    .review-group { margin-top: 6px; padding: 0 4px; color: var(--muted); font: 600 13px var(--ui); }
    .card { display: grid; gap: 6px; padding: 12px 14px 4px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); }
    .main { display: grid; gap: 2px; }
    .text { margin: 0; overflow-wrap: anywhere; }
    .text.word { font: 600 19px/1.45 var(--book); }
    .text.quote { font: 16px/1.55 var(--book); border-inline-start: 3px solid var(--accent); padding-inline-start: 10px; }
    .text.ar, .tr.ar { font-family: var(--ar); }
    .tr { margin: 0; font: 16px/1.5 var(--book); color: var(--accent); overflow-wrap: anywhere; }
    .question { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; font: 600 15px/1.5 var(--ui); }
    .q-label { padding: 1px 9px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); font: 600 12px var(--ui); }
    .context summary { width: fit-content; padding: 6px 4px; color: var(--accent); font: 600 13px/1.4 var(--ui); cursor: pointer; }
    .context .ctx { padding: 0 4px 4px; }
    .ctx { margin: 0; color: var(--muted); font: 13px/1.5 var(--ui); overflow-wrap: anywhere; }
    .note-box { padding: 8px 10px; border-radius: 10px; background: var(--surface-2); font: 14px/1.5 var(--ui); }
    .foot { display: flex; align-items: center; gap: 4px; min-height: 40px; }
    .meta { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; min-width: 0; font-size: 12.5px; color: var(--muted); }
    .ico { display: inline-grid; place-items: center; width: 16px; height: 16px; flex: none; }
    .ico ::ng-deep svg { width: 16px; height: 16px; }
    .book { min-width: 0; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sep { opacity: .5; }
    .num { font-variant-numeric: tabular-nums; }
    .due.now { color: var(--accent); font-weight: 600; }
    .tag { padding: 1px 8px; border-radius: 999px; background: var(--surface-2); color: var(--muted); font-size: 11.5px; }
    .group { margin-top: 14px; }
    .group-head .gcover { width: 30px; flex: none; --book-cover-ratio: 5 / 7; }
    .list.joined { gap: 0; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); overflow: hidden; }
    .list.joined > li + li { border-top: 1px solid var(--line); }
    .list.joined .card { border: 0; border-radius: 0; }
    .group-head { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 4px 2px; border: 0; background: none; color: var(--fg); text-align: start; font: inherit; cursor: pointer; }
    .group-text { flex: 1; min-width: 0; display: grid; }
    .group-text strong { font: 600 15px var(--ui); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .group-text small { color: var(--muted); font-size: 12px; }
    .group-head .chev { color: var(--muted); transition: transform .15s; }
    .group-head[aria-expanded='false'] .chev { transform: rotate(90deg); }
    :host-context([dir='rtl']) .group-head[aria-expanded='false'] .chev { transform: rotate(-90deg); }
    .menu-preview { margin: 0 4px 12px; color: var(--muted); font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .menu-danger { margin-top: 10px; }
    .help-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; font-size: 15px; line-height: 1.5; }
    .help-list li { display: flex; gap: 12px; align-items: flex-start; }
    .help-list f-icon { color: var(--accent); margin-top: 2px; }
    .got-it { width: 100%; min-height: 44px; }
    .act { min-height: 40px; min-width: 40px; padding: 0 4px; border: 0; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; }
    .sheet-actions { margin-top: 14px; display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
    .sheet-actions .go { min-height: 44px; }
    button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .group-head .chev { transition: none; } }
  `,
})
export class ReviewPage {
  protected readonly translate = translate;
  protected readonly c = REVIEW_COPY;
  protected readonly l = REVIEW_COPY.list;
  protected readonly e = REVIEW_COPY.empty;
  protected readonly v = REVIEW_COPY.view;
  protected readonly questionOf = questionOf;
  protected readonly p = REVIEW_COPY.practice;
  protected readonly kinds = REVIEW_CHIPS;
  protected readonly displayText = normalizeSelection;
  protected readonly speech = canSpeak();
  private readonly sanitizer = inject(DomSanitizer);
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
  protected draftQuestion = '';
  private originalTags: readonly string[] = [];
  protected readonly filtered = computed(() => !!(this.bookIds().length || this.chips().length || this.tags().length));
  protected readonly filterTags = computed(() => {
    const used = new Set(this.all().flatMap((r) => this.tagCatalog.tagsFor(r)));
    return this.tagCatalog.tags().filter((tag) => used.has(tag));
  });

  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly laterLabel = translate('Later', 'لاحقًا');
  protected readonly dueIds = computed(() => new Set(this.due().map((item) => item.id)));
  protected readonly view = signal<ReviewView>(savedReviewView());
  protected readonly sort = signal<ReviewSort>(savedReviewSort());
  protected readonly sortOpen = signal(false);
  protected readonly helpOpen = signal(false);
  protected readonly menuItem = signal<ReviewItem | null>(null);
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  protected readonly viewOptions: readonly ViewOption<ReviewView>[] = [
    { id: 'list', label: REVIEW_COPY.view.views.list, icon: 'viewStream' },
    { id: 'book', label: REVIEW_COPY.view.views.book, icon: 'viewBooks' },
  ];
  protected readonly sortOptions: readonly SortOption<ReviewSort>[] = REVIEW_SORTS.map((id) => ({
    id, label: REVIEW_COPY.view.sorts[id], hint: REVIEW_COPY.view.sortHints[id],
  }));
  protected readonly sortLabel = computed(() => `${REVIEW_COPY.view.views[this.view()]} · ${REVIEW_COPY.view.sorts[this.sort()]}`);
  /** "Due now" and "Later" headers stand in for each card's due label in the list sorted by due date. */
  protected readonly dueHeaders = computed(() => this.view() === 'list' && this.sort() === 'due');
  protected readonly sorted = computed(() => sortReview(this.rows(), this.sort(), (id) => this.titleOf(id)));
  protected readonly bookGroups = computed(() => groupReviewByBook(this.sorted(), (id) => this.titleOf(id)));
  protected readonly firstLaterId = computed(() => this.sorted().find((item) => !this.dueIds().has(item.id))?.id);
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

  private readonly router = inject(Router);

  constructor() {
    featureUsed('review', 'open');
    effect(() => saveReviewView(this.view()));
    effect(() => saveReviewSort(this.sort()));
    // The tips open by themselves once, the first time there are cards.
    effect(() => {
      if (this.all().length > 0 && !this.practice() && !untracked(() => this.helpOpen()) && !reviewTipSeen()) this.helpOpen.set(true);
    });
  }

  protected closeHelp(): void {
    markReviewTipSeen();
    this.helpOpen.set(false);
  }

  protected toggleGroup(id: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Shows the highlight or note this card came from in Notes. */
  protected openNote(r: ReviewItem): void {
    if (r.annotationId) void this.router.navigate(['/notes'], { queryParams: { book: r.bookId, note: r.annotationId } });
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
    this.draftQuestion = r.question ?? '';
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
    const question = this.draftQuestion.trim();
    this.savingEdit.set(true);
    operationStarted('edit');
    try {
      if (tags.length !== this.originalTags.length || tags.some((tag) => !this.originalTags.includes(tag))) {
        await this.reviews.updateTags(item, tags);
      }
      const patch = {
        ...(note !== (item.note ?? '') ? { note } : {}),
        ...(!this.whole(item) && translation && translation !== item.translation ? { translation } : {}),
        ...(this.whole(item) && question !== (item.question ?? '') ? { question } : {}),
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
