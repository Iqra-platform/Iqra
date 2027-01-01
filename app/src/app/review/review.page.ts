import { NgTemplateOutlet } from '@angular/common';
import { SyncEngine } from '../sync/sync-engine';
import { ViewportLayout } from '../core/viewport-layout';
import { appLanguage, translate } from '../core/app-language';
import { featureUsed } from '../analytics/events';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, DestroyRef, Injector } from '@angular/core';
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
import { IconComponent } from '../ui/icon.component';
import { EditorialArtComponent } from '../ui/editorial-art.component';
import { SwipeActionsDirective, type SwipeSide } from '../ui/swipe-actions.directive';
import { dueDayOffset, dueForecast, groupByDue, markReviewTipSeen, minutesFor, pageGroups, questionOf, reviewTipSeen, type DueBucket } from './review-view';
import { canSpeak, speak } from './translation';


/** The language notebook: saved words, phrases and sentences, and flashcard practice. */
@Component({
  selector: 'iqra-review-page',
  imports: [NgTemplateOutlet, PracticeComponent, ReviewAreaComponent, SheetComponent, BookPickerComponent, ExpandableTextComponent, ExpandableCardDirective, TagInputComponent,
    IconComponent, EditorialArtComponent, SwipeActionsDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="review-head">
        <div class="title-row">
          <h1>{{ c.title }}</h1>
          @if (wide() && all().length && !practice()) { <span class="total" data-testid="review-total">{{ v.cardsTotal(all().length) }}</span> }
          @if (all().length && !practice()) {
            <button type="button" class="help" data-testid="review-help" [attr.aria-label]="v.help" (click)="helpOpen.set(true)">
              <f-icon name="help" [size]="22" />
            </button>
          }
        </div>
      </header>
      @if (items() === undefined) {
        <p class="empty" role="status"></p>
      } @else if (practice(); as cards) {
        <iqra-practice [cards]="cards" (exit)="practice.set(null)" />
      } @else if (all().length === 0) {
        <div class="empty" data-testid="review-empty">
          <iqra-art name="review" style="margin-bottom:14px" />
          <h2>{{ e.title }}</h2>
          <p>{{ e.body }}</p>
        </div>
      } @else {
        @if (wide()) {
          <section class="today" data-testid="review-today" [attr.aria-label]="v.today">
            <p class="due-big"><bdi class="due-n" data-testid="due-count">{{ due().length }}</bdi><span>{{ v.dueToday }}</span></p>
            <div class="today-body">
              <p class="today-stats">
                @if (overdueCount(); as n) { <span class="stat-overdue">{{ v.overdueCount(n) }}</span> }
                <span>{{ v.dueNowCount(due().length - overdueCount()) }}</span>
                @if (minutes(); as m) { <span data-testid="review-minutes">{{ v.aboutMinutes(m) }}</span> }
              </p>
              <ol class="forecast" data-testid="review-forecast" [attr.aria-label]="v.forecastLabel">
                @for (d of forecast(); track d.start; let first = $first) {
                  <li [class.first]="first" [attr.aria-label]="v.forecastDay(dayName(d.start, first), d.count)">
                    <span class="bar-wrap" aria-hidden="true"><i [style.height.%]="barHeight(d.count)" [class.zero]="d.count === 0"></i></span>
                    <span class="day" aria-hidden="true">{{ dayName(d.start, first) }}</span>
                  </li>
                }
              </ol>
            </div>
            <div class="today-action">
              <button type="button" class="go practice-btn" data-testid="start-practice" [disabled]="queue().length === 0"
                [attr.aria-label]="availableDue().length > 0 ? v.practiceLabel(availableDue().length) : null" (click)="startPractice()">
                <i class="play" aria-hidden="true"></i>
                @if (availableDue().length > 0) {
                  <span class="practice-text">{{ p.start }}</span>
                  <span class="due-pill" aria-hidden="true"><bdi>{{ availableDue().length }}</bdi> {{ v.duePill }}</span>
                } @else {
                  <span class="practice-text">{{ practiceLabel() }}</span>
                }
              </button>
              <ng-container [ngTemplateOutlet]="practiceStatus" />
              @if (due().length === 0 && queue().length > 0 && !filtered()) {
                <p class="none">{{ e.practiceNone }}</p>
              }
            </div>
          </section>
        } @else {
          <ng-container [ngTemplateOutlet]="practiceAction" />
        }
        <div class="review-tools">
          <div class="tool-row">
            <iqra-book-picker [books]="books()" [categories]="categories()" [multiple]="true"
              [tags]="filterTags()" [(bookIds)]="bookIds" [(tagIds)]="tags" />
          </div>
          <div class="chips scroll-rail masked-rail" role="group" [attr.aria-label]="l.kindsLabel" data-testid="kind-chips">
            <button type="button" class="chip" data-chip="all" [class.on]="chips().length === 0" [attr.aria-pressed]="chips().length === 0" (click)="chips.set([])">{{ l.kinds.all }} <span class="count">{{ counts().all }}</span></button>
            @for (k of kinds; track k) {
              <button type="button" class="chip" [attr.data-chip]="k" [class.on]="chips().includes(k)" [attr.aria-pressed]="chips().includes(k)" (click)="toggleChip(k)">{{ l.kinds[k] }} <span class="count">{{ counts()[k] }}</span></button>
            }
          </div>
        </div>
        @if (rows().length === 0) {
          <p class="empty small">{{ l.noMatches }}</p>
        }
        @if (wide()) {
          @if (rows().length > 0) {
          <table class="rows" data-testid="review-rows">
            <thead>
              <tr><th scope="col" class="c-ico"><span class="sr">{{ v.columns.kind }}</span></th><th scope="col">{{ v.columns.card }}</th><th scope="col">{{ v.columns.answer }}</th><th scope="col">{{ v.columns.source }}</th><th scope="col">{{ v.columns.due }}</th><th scope="col" class="c-act"><span class="sr">{{ v.more }}</span></th></tr>
            </thead>
            @for (g of paged().groups; track g.bucket) {
              <tbody [attr.data-bucket]="g.bucket">
                <tr class="group-row"><th colspan="6" scope="rowgroup" data-testid="review-group" [attr.data-bucket]="g.bucket">
                  <span class="group-label" [class.overdue]="g.bucket === 'overdue'">{{ v.dueGroups[g.bucket](g.total) }}</span>
                  @if (g.bucket === 'later') {
                    <button type="button" class="group-toggle" data-testid="toggle-later" [attr.aria-expanded]="!g.collapsed" (click)="toggleGroup('later')">{{ g.collapsed ? v.showGroup(g.total) : v.hideGroup }}</button>
                  }
                </th></tr>
                @for (r of g.items; track r.id) {
                  <tr class="row" data-testid="review-item">
                    <td class="c-ico"><span class="ico" aria-hidden="true" [innerHTML]="rowIcon(r)"></span></td>
                    <td class="c-card">
                      @if (r.area) { <iqra-review-area class="row-area" [item]="r" /> }
                      @else { <span class="clip card-text" dir="auto" [class.ar]="r.sourceLang === 'ar'">{{ cardText(r) }}</span> }
                    </td>
                    <td class="c-ans"><span class="clip" dir="auto">{{ answerText(r) }}</span></td>
                    <td class="c-src"><span class="clip">{{ titleOf(r.bookId) }} Â· {{ l.page(r.page) }}</span></td>
                    <td class="c-due" [class.overdue]="g.bucket === 'overdue'">{{ dueText(r) }}</td>
                    <td class="c-act">
                      @if (bookOf(r.bookId); as b) {
                        <button type="button" class="icon-btn" data-testid="review-open" [attr.aria-label]="l.openInBook" [title]="l.openInBook" (click)="open(b, r)"><f-icon name="external" [size]="17" /></button>
                      }
                      <button type="button" class="icon-btn" data-testid="review-edit" [attr.aria-label]="l.edit" [title]="l.edit" (click)="edit(r)"><f-icon name="edit" [size]="17" /></button>
                      @if (canSnooze(r)) {
                        <button type="button" class="icon-btn" data-testid="review-snooze" [attr.aria-label]="l.snooze" [title]="l.snooze" (click)="snooze(r)"><f-icon name="snooze" [size]="17" /></button>
                      }
                      <button type="button" class="icon-btn del" data-testid="review-delete" [attr.aria-label]="l.delete" [title]="l.delete" (click)="remove(r)"><f-icon name="trash" [size]="17" /></button>
                      <button type="button" class="icon-btn" data-testid="review-more" [attr.aria-label]="v.more" (click)="menuItem.set(r)"><f-icon name="more" [size]="19" /></button>
                    </td>
                  </tr>
                }
              </tbody>
            }
          </table>
          @if (paged().hidden > 0) {
            <div class="more-row">
              <button type="button" class="show-more" data-testid="review-show-more" (click)="limit.set(limit() + 50)">{{ v.showMore(paged().hidden) }}</button>
              <span class="page-note">{{ v.pageNote }}</span>
            </div>
          }
          }
        } @else {
        <ul class="list">
          @for (g of dueGroups(); track g.bucket) {
            <li class="review-group" data-testid="review-group" [attr.data-bucket]="g.bucket">{{ v.dueGroups[g.bucket](g.items.length) }}</li>
            @for (r of g.items; track r.id) {
              <ng-container [ngTemplateOutlet]="cardTpl" [ngTemplateOutletContext]="{ $implicit: r }" />
            }
          }
        </ul>
        }
      }
      <ng-template #cardTpl let-r>
        <li class="swipe" [class.snoozeable]="canSnooze(r)" data-testid="review-item" [iqraSwipeActions]="!wide()" (swiped)="onSwipe(r, $event)">
          <span class="under to-snooze" aria-hidden="true"><f-icon name="snooze" [size]="20" />{{ l.snooze }}</span>
          <span class="under to-delete" aria-hidden="true"><f-icon name="trash" [size]="20" />{{ l.delete }}</span>
          <div class="card" [class.annotation]="whole(r)" iqraExpandableCard>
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
              <span class="book">{{ titleOf(r.bookId) }}</span><span class="sep" aria-hidden="true">Â·</span>
              <span class="num">{{ l.page(r.page) }}</span>
              @for (tag of tagCatalog.tagsFor(r); track tag) {
                <span class="tag" dir="auto">{{ tag }}</span>
              }
            </span>
            @if (speech && r.text && !whole(r)) {
              <button type="button" class="icon-btn" [attr.aria-label]="translate('Listen: ', 'استمع: ') + r.text" (click)="say(r)"><f-icon name="speaker" [size]="20" /></button>
            }
            <button type="button" class="icon-btn" data-testid="review-more" [attr.aria-label]="v.more" (click)="menuItem.set(r)"><f-icon name="more" [size]="22" /></button>
          </div>
          </div>
        </li>
      </ng-template>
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
            @if (canSnooze(r)) {
              <button type="button" class="set-row" (click)="menuItem.set(null); snooze(r)"><f-icon class="set-icon" name="snooze" /><span class="set-text"><span class="set-title">{{ l.snooze }}</span></span></button>
            }
          </div>
          <div class="set-list menu-danger">
            <button type="button" class="set-row danger" (click)="menuItem.set(null); remove(r)"><f-icon class="set-icon" name="trash" /><span class="set-text"><span class="set-title">{{ l.delete }}</span></span></button>
          </div>
        }
      </f-sheet>
      <f-sheet [open]="helpOpen()" [title]="v.helpTitle" (closed)="closeHelp()">
        <ul class="help-list" data-testid="review-help-sheet">
          <li><f-icon name="history" [size]="18" /><span>{{ v.helpGrades }}</span></li>
          @if (wide()) {
            <li><f-icon name="edit" [size]="18" /><span>{{ desktopHelpTip }}</span></li>
          } @else {
            <li><f-icon name="snooze" [size]="18" /><span>{{ v.helpSwipeSnooze(snoozeSide()) }}</span></li>
            <li><f-icon name="trash" [size]="18" /><span>{{ v.helpSwipe(deleteSide()) }}</span></li>
          }
          <li><f-icon name="translate" [size]="18" /><span>{{ v.helpBothWays }}</span></li>
          <li><f-icon name="edit" [size]="18" /><span>{{ v.helpQuestion }}</span></li>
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
      <ng-template #practiceStatus>
        @if (deferredDue(); as count) {
          <p class="none" role="status" data-testid="review-deferred">{{ translate(
            count + ' due cards are outside today’s batch.', 'بطاقات مستحقة خارج دفعة النهارده: ' + count) }}</p>
        }
        @if (reviews.remainingToday() === 0) {
          <p class="none" role="status">{{ translate('Your daily limit resets at midnight.', 'سقف المراجعة بيتجدد عند منتصف الليل.') }}</p>
        }
      </ng-template>
      <ng-template #practiceAction>
        <div class="practice-row">
          <button type="button" class="go" data-testid="start-practice" [disabled]="queue().length === 0" (click)="startPractice()">
            {{ availableDue().length > 0 ? p.start + ' · ' + p.dueBadge(availableDue().length) : practiceLabel() }}
          </button>
          <ng-container [ngTemplateOutlet]="practiceStatus" />
          @if (due().length === 0 && queue().length > 0 && !filtered()) {
            <p class="none">{{ e.practiceNone }}</p>
          }
        </div>
      </ng-template>
    </section>
  `,
  styleUrls: ['./review.page.css', './review.desktop.css'],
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
  /** Leaving Review is a flush event: the grades made here are pushed now (sync-policy.md). */
  private readonly flushOnLeave = (() => {
    const injector = inject(Injector);
    inject(DestroyRef).onDestroy(() => {
      try {
        void injector.get(SyncEngine).flushPending().catch(() => undefined);
      } catch {
        // No sync engine (signed-out previews, tests): nothing to push.
      }
    });
    return true;
  })();
  protected readonly itemIcons = {
    area: this.sanitizer.bypassSecurityTrustHtml(icon('areaSelect', 18)),
    note: this.sanitizer.bypassSecurityTrustHtml(icon('note', 18)),
    highlight: this.sanitizer.bypassSecurityTrustHtml(icon('highlighter', 18)),
  };

  protected readonly reviews = inject(ReviewService);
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
  protected readonly desktopHelpTip = translate(
    'Hover any row to open, edit, snooze, or delete. Press Space to flip cards during practice.',
    'قف بالمؤشر على أي صف للفتح أو التعديل أو التأجيل أو الحذف، واضغط المسافة لقلب البطاقة أثناء المراجعة.',
  );
  protected readonly helpOpen = signal(false);
  protected readonly menuItem = signal<ReviewItem | null>(null);
  protected readonly dueGroups = computed(() => groupByDue(this.rows(), this.reviews.currentTime()));
  /** Deleting moves the card toward the start of the line: right in Arabic, left in English. */
  protected readonly deleteSide = (): 'left' | 'right' => (getComputedStyle(document.documentElement).direction === 'rtl' ? 'right' : 'left');
  /** Snoozing moves the card toward the end of the line: left in Arabic, right in English. */
  protected readonly snoozeSide = (): 'left' | 'right' => (getComputedStyle(document.documentElement).direction === 'rtl' ? 'left' : 'right');
  protected readonly due = computed(() => this.rows().filter((r) => r.srs.due <= this.reviews.currentTime()));
  /** Wide Today panel: overdue cards, the 7-day forecast and an estimate of the time they take. */
  protected readonly overdueCount = computed(() => {
    const today = new Date(this.reviews.currentTime()).setHours(0, 0, 0, 0);
    return this.due().filter((r) => r.srs.due < today).length;
  });
  protected readonly forecast = computed(() => dueForecast(this.rows(), this.reviews.currentTime()));
  protected readonly availableDue = computed(() => this.reviews.dueForPractice(this.rows()));
  protected readonly deferredDue = computed(() => this.due().length - this.availableDue().length);
  protected readonly queue = computed(() => this.reviews.practiceQueue(this.rows()));
  protected readonly minutes = computed(() => minutesFor(this.availableDue().length));
  protected practiceLabel(): string {
    return this.reviews.remainingToday() === 0
      ? translate('Daily limit reached', 'وصلت لسقف المراجعة النهارده')
      : this.filtered() ? this.p.practiceFiltered : this.p.practiceAll;
  }
  /** Wide rows: Later starts collapsed, and rows are shown 50 at a time. */
  protected readonly collapsed = signal<ReadonlySet<DueBucket>>(new Set<DueBucket>(['later']));
  protected readonly limit = signal(50);
  protected readonly paged = computed(() => pageGroups(this.dueGroups(), this.limit(), this.collapsed()));
  private readonly weekday = new Intl.DateTimeFormat(appLanguage, { weekday: 'short' });
  private readonly relDay = new Intl.RelativeTimeFormat(appLanguage, { numeric: 'auto' });
  private readonly rowIcons = {
    area: this.sanitizer.bypassSecurityTrustHtml(icon('areaSelect', 18)),
    note: this.sanitizer.bypassSecurityTrustHtml(icon('note', 18)),
    highlight: this.sanitizer.bypassSecurityTrustHtml(icon('highlighter', 18)),
    word: this.sanitizer.bypassSecurityTrustHtml(icon('translate', 18)),
    sentence: this.sanitizer.bypassSecurityTrustHtml(icon('reflow', 18)),
  };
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
    // A new filter starts the wide rows from the top again.
    effect(() => {
      this.chips();
      this.bookIds();
      this.tags();
      untracked(() => this.limit.set(50));
    });
    // The tips open by themselves once on touch devices, the first time there are cards.
    effect(() => {
      if (!this.wide() && this.all().length > 0 && !this.practice() && !untracked(() => this.helpOpen()) && !reviewTipSeen()) this.helpOpen.set(true);
    });
  }

  protected closeHelp(): void {
    markReviewTipSeen();
    this.helpOpen.set(false);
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

  protected dayName(start: number, first: boolean): string {
    return first ? this.v.today : this.weekday.format(start);
  }

  protected barHeight(count: number): number {
    const max = Math.max(1, ...this.forecast().map((d) => d.count));
    return count === 0 ? 0 : Math.max(8, (count / max) * 100);
  }

  protected toggleGroup(bucket: DueBucket): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(bucket)) next.add(bucket);
      return next;
    });
  }

  protected rowIcon(r: ReviewItem) {
    return r.area ? this.rowIcons.area : this.rowIcons[chipOf(r)];
  }

  /** The front of a wide row: the question, else the saved text, else the note. */
  protected cardText(r: ReviewItem): string {
    return this.whole(r) ? (questionOf(r) || this.displayText(r.text) || r.note || '') : this.displayText(r.text);
  }

  /** The back of a wide row: the translation, or for a highlight with a question its text, else its note. */
  protected answerText(r: ReviewItem): string {
    if (!this.whole(r)) return r.translation;
    return questionOf(r) ? this.displayText(r.text) : (r.text ? (r.note ?? '') : '');
  }

  protected dueText(r: ReviewItem): string {
    return this.relDay.format(dueDayOffset(r.srs.due, this.clock.now()), 'day');
  }

  protected toggleChip(k: ReviewChip): void {
    this.chips.update((on) => (on.includes(k) ? on.filter((x) => x !== k) : [...on, k]));
  }

  protected whole(r: ReviewItem): boolean {
    return isWholeCard(r);
  }

  /** Starts the next batch from the same daily budget, even after changing filters. */
  protected startPractice(): void {
    this.reviews.refreshClock();
    const pool = this.queue();
    if (pool.length === 0) return;
    featureUsed('practice', 'open');
    this.practice.set(pool);
  }

  protected say(r: ReviewItem): void {
    speak(this.displayText(r.text), r.sourceLang);
  }

  protected open(book: Book, r: ReviewItem): void {
    this.files.openBook(book, { page: r.page, ...((r.area || book.format === 'epub') && r.annotationId ? { a: r.annotationId } : {}) });
  }

  protected edit(r: ReviewItem): void {
    featureUsed('edit', 'open');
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
      featureUsed('edit', 'save');
      if (this.editing() === item) this.editing.set(null);
    } catch {
      this.toast.show(REVIEW_COPY.sheet.saveFailed);
    } finally {
      this.savingEdit.set(false);
    }
  }

  protected canSnooze(r: ReviewItem): boolean {
    return dueDayOffset(r.srs.due, this.reviews.currentTime()) <= 3;
  }

  protected onSwipe(r: ReviewItem, side: SwipeSide): void {
    if (side === 'start') void this.remove(r);
    else if (side === 'end' && this.canSnooze(r)) void this.snooze(r);
  }

  protected async snooze(r: ReviewItem): Promise<void> {
    const out = await this.reviews.snooze(r.id, 2);
    if (!out) return;
    this.toast.show(this.l.snoozed, { undo: () => void this.reviews.restoreDue(r.id, out.previousDue) });
  }

  protected async remove(r: ReviewItem): Promise<void> {
    const removed = await this.reviews.remove(r.id);
    if (!removed) return;
    this.toast.show(this.l.deleted, { undo: () => void this.reviews.restore(removed) });
  }
}
