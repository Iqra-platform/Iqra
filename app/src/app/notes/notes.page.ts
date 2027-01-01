import { NgTemplateOutlet } from '@angular/common';
import { ViewportLayout } from '../core/viewport-layout';
import { annotationQuote } from '../annotations/annotation-quote';
import { appLanguage, translate } from '../core/app-language';
import { BookPickerComponent } from '../books/library/book-picker.component';
import { normalizeArabicForms } from '../reader/arabic-text';
import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { AnnotationService } from '../annotations/annotation.service';
import { searchNotes } from '../annotations/notes-search';
import { scopeLabel } from '../annotations/summary-scope';
import { TagCatalog } from '../annotations/tag-catalog.service';
import { ExpandableCardDirective, ExpandableTextComponent } from '../ui/expandable-text.component';
import { TextEditorSheet } from '../annotations/text-editor.sheet';
import { FilesService } from '../books/files.service';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { ReviewAreaComponent } from '../review/review-area.component';
import type { Annotation, Book, OutlineNode, ReadingImport, Rect } from '../core/models';
import { importedStatus, readingImportSources } from '../data/reading-imports/reading-import-copy';
import { normalizeWithMap } from '../reader/text';
import { Repo } from '../core/repo';
import { COPY } from '../ui/copy';
import { EditorialArtComponent } from '../ui/editorial-art.component';
import { icon, type IconName } from '../ui/icons';
import { ToastService } from '../ui/toast.service';
import { NOTES_COPY } from './notes-copy';
import { BookCoverComponent } from '../pages/library/book-cover.component';
import { IconComponent } from '../ui/icon.component';
import { SheetComponent } from '../ui/sheet.component';
import { SwipeActionsDirective, type SwipeSide } from '../ui/swipe-actions.directive';
import { ReviewService } from '../review/review.service';
import { groupNotesByBook, markNotesTipSeen, notesTipSeen, sortNotes, type NotesSort } from './notes-view';
import { QuoteShareSheet, type ShareableQuote } from './quote-share.sheet';
import { relativeTime } from './relative-time';

type Filter = Exclude<keyof typeof NOTES_COPY.filters, 'all'>;
const FILTERS: Filter[] = ['highlights', 'notes', 'summaries'];
/** Areas count as highlights, and side notes count as notes. */
const TYPE_PRESETS: Record<Annotation['type'], Filter> = {
  highlight: 'highlights', area: 'highlights', note: 'notes', 'side-note': 'notes', summary: 'summaries', bookmark: 'bookmarks',
};
const ROW_ICONS: Record<Annotation['type'], IconName> = {
  highlight: 'highlighter', note: 'note', area: 'areaSelect', 'side-note': 'words', summary: 'summary', bookmark: 'bookmark',
};
interface Row {
  a: Annotation;
  book: Book;
  icon: SafeHtml;
  quote: string;
  text: string;
  where: string;
  added: string;
  addedFull: string;
  addedIso: string;
  /** The page area to show for an area highlight in a PDF. */
  area?: { bookId: string; page: number; area: Rect };
}

/** The title of the deepest outline entry that starts on or before `page`, or '' without an outline. */
export function chapterTitle(outline: readonly OutlineNode[] | undefined, page: number | undefined): string {
  if (!outline?.length || !page) return '';
  let found = '';
  const walk = (nodes: readonly OutlineNode[]) => {
    for (const node of nodes) {
      if (node.page > page) break;
      found = node.title;
      walk(node.children);
    }
  };
  walk(outline);
  return found.trim();
}

/** Every highlight, note, summary and bookmark from all books, newest first, searchable and filterable. */
@Component({
  selector: 'iqra-notes-page',
  imports: [ReviewAreaComponent, TextEditorSheet, BookPickerComponent, ExpandableTextComponent, ExpandableCardDirective, RouterLink, NgTemplateOutlet,
    IconComponent, SheetComponent, SwipeActionsDirective, BookCoverComponent, QuoteShareSheet, EditorialArtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <div class="title-row">
        <h1>{{ title }}</h1>
        @if (wide() && total() > 0) { <span class="total" data-testid="notes-total">{{ nc.itemsInBooks(total(), bookCount()) }}</span> }
        @if (!wide() && total() > 0) {
          <button type="button" class="help" data-testid="notes-help" [attr.aria-label]="nc.help" (click)="helpOpen.set(true)">
            <f-icon name="help" [size]="22" />
          </button>
        }
      </div>
      @if (total() === 0) {
        <section class="empty notes-empty" aria-labelledby="notes-empty-title">
          <iqra-art class="notes-empty-icon" name="notes" />
          <h2 id="notes-empty-title">{{ copy.hubEmptyTitle }}</h2>
          <p>{{ copy.hubEmpty }}</p>
          <p>{{ copy.hubEmptyHint }}</p>
        </section>
      } @else {
        <div class="workbar">
        <div class="search-row">
          <label class="search">
            <f-icon class="search-ico" name="search" [size]="18" />
            <input type="search" [attr.dir]="query() ? 'auto' : null" autocomplete="off" [placeholder]="copy.hubSearch" [attr.aria-label]="copy.hubSearch" [value]="query()" (input)="onInput($event)" />
            @if (query()) {
              <button type="button" class="search-clear" data-testid="search-clear" [attr.aria-label]="nc.clearSearch" (click)="query.set('')">
                <f-icon name="x" [size]="15" />
              </button>
            }
          </label>
        </div>
        <div class="chips one-line masked-rail" role="group" [attr.aria-label]="nc.typeGroup" data-testid="type-chips">
          <button type="button" class="chip" [class.on]="types().length === 0" [attr.aria-pressed]="types().length === 0" (click)="types.set([])">{{ nc.filters.all }} <span class="count">{{ counts().all }}</span></button>
          @for (f of filters; track f) {
            <button type="button" class="chip" [class.on]="types().includes(f)" [attr.aria-pressed]="types().includes(f)" (click)="toggleType(f)">{{ nc.filters[f] }} <span class="count">{{ counts()[f] }}</span></button>
          }
        </div>
        @if (wide()) {
          <label class="sort">
            <span>{{ nc.sortLabel }}</span>
            <select class="app-select" data-testid="notes-sort" [value]="sort()" (change)="setSort($event)">
              @for (o of sorts; track o) { <option [value]="o" [selected]="sort() === o">{{ nc.sorts[o] }}</option> }
            </select>
          </label>
        } @else {
        <iqra-book-picker [books]="allBooks()" [categories]="categories()" [multiple]="true"
          [tags]="filterTags()" [(bookIds)]="bookIds" [(tagIds)]="tags" />
        }
        </div>
        @if (rows().length === 0 && importedRows().length === 0) {
          <p class="empty">{{ copy.hubNoResults }}</p>
        }
        <ng-template #noteContent let-r>
              @if (r.area; as area) {
                <iqra-review-area class="area" [item]="area" />
              }
              @if (r.quote) {
                <iqra-expandable-text class="text quote" [attr.dir]="textDir(r.quote)" [attr.data-color]="r.a.color" [text]="r.quote" [clampLines]="wide() ? 2 : null" />
              }
              @if (r.text) {
                <iqra-expandable-text class="text" [attr.dir]="textDir(r.text)" [class.note-box]="!!(r.quote || r.area)" [class.plain]="r.a.type === 'bookmark'" [text]="r.text" [clampLines]="wide() ? 2 : null" />
              }
              <div class="foot">
                <span class="meta">
                  <span class="ico" aria-hidden="true" [innerHTML]="r.icon"></span>
                  @if (r.where) { <span class="num" dir="auto">{{ r.where }}</span><span class="sep" aria-hidden="true">·</span> }
                  <time class="when" [attr.datetime]="r.addedIso" [title]="r.addedFull">{{ r.added }}</time>
                  @for (t of r.a.tags; track t) {
                    <span class="tag" dir="auto">{{ t }}</span>
                  }
                  @if (inReview().has(r.a.id)) {
                    <span class="in-review" [title]="copy.inReview" [attr.aria-label]="copy.inReview" data-testid="in-review"><f-icon name="cards" [size]="15" /></span>
                  }
                </span>
                @if (wide()) {
                  <span class="hover-actions" data-testid="note-actions">
                    @if (r.a.type !== 'summary') {
                      <button type="button" class="hact" (click)="open(r.book, r.a)"><f-icon name="external" [size]="16" />{{ nc.openInBook }}</button>
                    }
                    <button type="button" class="hact" (click)="textTarget.set(r.a)"><f-icon name="edit" [size]="16" />{{ nc.edit }}</button>
                    @if (r.quote || r.text) {
                      <button type="button" class="hact" data-testid="note-share" (click)="openShare(r)"><f-icon name="share" [size]="16" />{{ nc.share }}</button>
                    }
                    @if (canReview(r)) {
                      <button type="button" class="hact" [disabled]="inReview().has(r.a.id)" (click)="addToReview(r)"><f-icon name="cards" [size]="16" />{{ inReview().has(r.a.id) ? copy.inReview : copy.addToReview }}</button>
                    }
                    <button type="button" class="hact icon del" data-testid="note-delete" [attr.aria-label]="copy.delete" [title]="copy.delete" (click)="remove(r.a)"><f-icon name="trash" [size]="16" /></button>
                  </span>
                } @else {
                  <span class="mobile-actions" data-testid="note-mobile-actions">
                    @if (r.a.type !== 'summary') {
                      <button type="button" class="mact" data-testid="note-open-quick" [attr.aria-label]="nc.openInBook" [title]="nc.openInBook" (click)="open(r.book, r.a)">
                        <f-icon name="external" [size]="17" />
                      </button>
                    }
                    <button type="button" class="mact" data-testid="note-edit-quick" [attr.aria-label]="nc.edit" [title]="nc.edit" (click)="textTarget.set(r.a)">
                      <f-icon name="edit" [size]="17" />
                    </button>
                    @if (r.quote || r.text) {
                      <button type="button" class="mact" data-testid="note-share-quick" [attr.aria-label]="nc.share" [title]="nc.share" (click)="openShare(r)">
                        <f-icon name="share" [size]="17" />
                      </button>
                    }
                    <button type="button" class="note-more" data-testid="note-more" [attr.aria-label]="nc.more" (click)="menuRow.set(r)">
                      <f-icon name="more" [size]="20" />
                    </button>
                  </span>
                }
              </div>
        </ng-template>
        <ng-template #swipeCard let-r>
          <li class="swipe" [class.reviewable]="canReview(r) && !inReview().has(r.a.id)" [iqraSwipeActions]="!wide()" (swiped)="onSwipe(r, $event)" [attr.data-id]="r.a.id">
            <span class="under to-review" aria-hidden="true"><f-icon name="cards" [size]="20" />{{ copy.addToReview }}</span>
            <span class="under to-delete" aria-hidden="true"><f-icon name="trash" [size]="20" />{{ copy.delete }}</span>
            <article class="card" iqraExpandableCard [attr.data-type]="r.a.type">
              <ng-container [ngTemplateOutlet]="noteContent" [ngTemplateOutletContext]="{ $implicit: r }" />
            </article>
          </li>
        </ng-template>
        <div class="notes-body" [class.with-facets]="wide()">
        @if (wide()) {
          <aside class="facets" data-testid="notes-facets" [attr.aria-label]="nc.filtersLabel">
            <div class="facet-head">
              <h2 class="facet-h">{{ nc.books }}</h2>
              @if (bookIds().length) {
                <span class="facet-sel" data-testid="facet-selected">{{ nc.booksSelected(bookIds().length) }}</span>
                <button type="button" class="facet-clear" data-testid="facet-clear" (click)="bookIds.set([])">{{ nc.clearSelection }}</button>
              }
            </div>
            <ul class="facet-books">
              <li><button type="button" class="facet-book" [attr.aria-pressed]="bookIds().length === 0" (click)="bookIds.set([])">
                <span class="facet-all" aria-hidden="true"><f-icon name="library" [size]="16" /></span><span class="facet-name">{{ nc.allBooks }}</span><span class="facet-n">{{ facetTotal() }}</span>
              </button></li>
              @for (f of bookFacets(); track f.book.id) {
                <li><button type="button" class="facet-book" [attr.aria-pressed]="bookIds().includes(f.book.id)" (click)="pickBook(f.book.id)">
                  <iqra-book-cover class="facet-cover" [book]="f.book" [compact]="true" /><bdi class="facet-name">{{ f.book.title }}</bdi><span class="facet-n">{{ f.count }}</span>
                </button></li>
              }
            </ul>
            @if (filterTags().length) {
              <h2 class="facet-h">{{ nc.tagsLabel }}</h2>
              <div class="facet-tags">
                @for (t of filterTags(); track t) {
                  <button type="button" class="facet-tag" dir="auto" [attr.aria-pressed]="tags().includes(t)" (click)="toggleTag(t)">{{ t }}</button>
                }
              </div>
            }
          </aside>
        }
        <div class="notes-main">
          @for (g of groups(); track g.book.id) {
            <section class="group" [attr.data-book]="g.book.id">
              <button type="button" class="group-head" [attr.aria-expanded]="!collapsed().has(g.book.id)" (click)="toggleGroup(g.book.id)">
                <iqra-book-cover class="gcover" [book]="g.book" [compact]="true" />
                <span class="group-text">
                  <strong><bdi>{{ g.book.title }}</bdi></strong>
                  <small>{{ nc.count(g.items.length) }}</small>
                </span>
                <f-icon class="chev" name="chevD" [size]="20" />
              </button>
              @if (!collapsed().has(g.book.id)) {
                <ul class="list joined">
                  @for (r of g.items; track r.a.id) {
                    <ng-container [ngTemplateOutlet]="swipeCard" [ngTemplateOutletContext]="{ $implicit: r }" />
                  }
                </ul>
              }
            </section>
          }
        </div>
        </div>
        @if (importedRows().length) {
          <h2 class="imports-title">{{ translate('Imported reading data', 'بيانات القراءة المستوردة') }}</h2>
          <ul class="list" data-testid="unlinked-imports">
            @for (entry of importedRows(); track entry.id) {
              <li class="card" iqraExpandableCard>
                <div class="meta">
                  <span class="book" dir="auto">{{ entry.title }}</span>
                  <span>{{ importSources[entry.source].name }}</span>
                </div>
                @if (entry.quote) { <iqra-expandable-text class="text quote" [text]="entry.quote" /> }
                @if (entry.body) { <iqra-expandable-text class="text" [text]="entry.body" /> }
                @if (entry.locator || entry.sourcePage) {
                  <p class="text" dir="auto">{{ entry.locator || copy.pageShort(entry.sourcePage ?? 1) }}</p>
                }
                @if (entry.kind === 'progress') {
                  <p class="text">{{ importProgress(entry) }}</p>
                }
                @if (importDate(entry); as date) {
                  <span class="when" dir="auto">{{ date }}</span>
                }
                <div class="actions">
                  @if (!entry.bookId) {
                    <a class="act imported-link" routerLink="/import-reading" [queryParams]="{ link: entry.id }">{{ translate('Link to a book', 'ربط بكتاب') }}</a>
                  }
                  <button type="button" class="act del" (click)="removeImport(entry)">{{ copy.delete }}</button>
                </div>
              </li>
            }
          </ul>
        }
      }
      <f-sheet [open]="!!menuRow()" [title]="nc.more" (closed)="menuRow.set(null)">
        @if (menuRow(); as r) {
          @if (r.quote || r.text) { <p class="menu-preview" dir="auto">{{ r.quote || r.text }}</p> }
          <div class="set-list" data-testid="note-menu">
            @if (r.a.type !== 'summary') {
              <button type="button" class="set-row" (click)="menuRow.set(null); open(r.book, r.a)"><f-icon class="set-icon" name="external" /><span class="set-text"><span class="set-title">{{ nc.openInBook }}</span></span></button>
            }
            <button type="button" class="set-row" (click)="menuRow.set(null); textTarget.set(r.a)"><f-icon class="set-icon" name="edit" /><span class="set-text"><span class="set-title">{{ nc.editNote }}</span></span></button>
            @if (canReview(r)) {
              <button type="button" class="set-row" [disabled]="inReview().has(r.a.id)" (click)="menuRow.set(null); addToReview(r)"><f-icon class="set-icon" name="cards" /><span class="set-text"><span class="set-title">{{ inReview().has(r.a.id) ? copy.inReview : copy.addToReview }}</span></span></button>
            }
            @if (r.quote || r.text) {
              <button type="button" class="set-row" (click)="menuRow.set(null); openShare(r)"><f-icon class="set-icon" name="share" /><span class="set-text"><span class="set-title">{{ nc.share }}</span></span></button>
            }
          </div>
          <div class="set-list menu-danger">
            <button type="button" class="set-row danger" (click)="menuRow.set(null); remove(r.a)"><f-icon class="set-icon" name="trash" /><span class="set-text"><span class="set-title">{{ copy.delete }}</span></span></button>
          </div>
        }
      </f-sheet>
      <f-sheet [open]="helpOpen()" [title]="nc.helpTitle" (closed)="closeHelp()">
        <ul class="help-list" data-testid="notes-help-sheet">
          <li><f-icon name="cards" [size]="20" />{{ nc.helpSwipe(reviewSide(), copy.addToReview) }}</li>
          <li><f-icon name="trash" [size]="20" />{{ nc.helpSwipe(deleteSide(), copy.delete) }}</li>
        </ul>
        <button type="button" class="set-btn got-it" sheet-foot (click)="closeHelp()">{{ nc.gotIt }}</button>
      </f-sheet>
      <iqra-text-editor-sheet
        [annotation]="textTarget()"
        [showDelete]="false"
        [pageCount]="textBook()?.pageCount ?? 1"
        [tagSuggestions]="allTags()"
        (closed)="textTarget.set(null)"
      />
      <iqra-quote-share-sheet [item]="shareTarget()" (closed)="shareTarget.set(null)" />
    </section>
  `,
  styleUrls: ['./notes.page.css', './notes.desktop.css'],
})
export class NotesPage {
  protected readonly translate = translate;
  protected readonly copy = COPY.annotations;
  protected readonly nc = NOTES_COPY;
  protected readonly wide = inject(ViewportLayout).wideWeb;
  /** Wide only: the order of the book groups. Phones keep newest first. */
  protected readonly sort = signal<NotesSort>('newest');
  protected readonly sorts: readonly NotesSort[] = ['newest', 'oldest', 'edited', 'book'];
  protected readonly title = COPY.placeholder.notesTitle;
  protected readonly filters = FILTERS;
  protected readonly importSources = readingImportSources;

  private readonly toast = inject(ToastService);
  private readonly service = inject(AnnotationService);
  private readonly files = inject(FilesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly clock = inject(CLOCK);
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly injector = inject(Injector);
  private readonly bookRecs = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());
  private readonly categoryRecs = this.repo.live(() => this.db.categories.filter((c) => !c.deleted).sortBy('order'));
  private readonly anns = this.service.all();
  private readonly imported = this.repo.live(async () => {
    const entries = await this.db.readingImports.filter((entry) => !entry.deleted && !entry.annotationId).toArray();
    const annotations = await this.db.annotations.bulkGet(entries.map(({ id }) => id));
    return entries.filter((_, index) => !annotations[index]);
  });

  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap);
  /** Set by `?book=` (a book's own Notes link): starts the book filter with that book. */
  private readonly bookParam = computed(() => this.params()?.get('book') ?? null);
  /** Set by `?note=` (Review's Show in Notes): that note is selected and scrolled to once. */
  private readonly noteParam = computed(() => this.params()?.get('note') ?? null);
  private focusedNote: string | null = null;
  /** The chip a `?type=` value turns on. */
  private readonly typePreset = computed(() => TYPE_PRESETS[this.params()?.get('type') as Annotation['type']] ?? null);

  protected readonly query = signal('');
  protected readonly types = linkedSignal<Filter | null, Filter[]>({
    source: this.typePreset,
    computation: (preset) => (preset ? [preset] : []),
  });
  protected readonly bookIds = linkedSignal<string | null, string[]>({
    source: this.bookParam,
    computation: (id) => (id ? [id] : []),
  });
  protected readonly tags = signal<string[]>([]);
  protected readonly textTarget = signal<Annotation | null>(null);
  protected readonly textBook = computed(() => (this.bookRecs() ?? []).find((b) => b.id === this.textTarget()?.bookId));

  protected readonly categories = computed(() => this.categoryRecs() ?? []);
  protected readonly allBooks = computed(() => [...(this.bookRecs() ?? [])].sort((a, b) => a.title.localeCompare(b.title)));
  protected readonly allTags = inject(TagCatalog).tags;
  protected readonly filterTags = computed(() => {
    const liveBooks = new Set(this.allBooks().map((b) => b.id));
    const inNotes = new Set((this.anns() ?? []).filter((a) => liveBooks.has(a.bookId)).flatMap((a) => a.tags));
    return this.allTags().filter((tag) => inNotes.has(tag));
  });
  /** Annotations of live books that can be listed: the page shows the empty state when there are none. */
  protected readonly total = computed(() => searchNotes(this.anns() ?? [], this.bookRecs() ?? [], { query: '', types: [], tags: [], includeBookmarks: true }).length + (this.imported()?.length ?? 0));

  private readonly matches = computed(() => {
    const picked = this.bookIds();
    const books = (this.bookRecs() ?? []).filter((b) => picked.length === 0 || picked.includes(b.id));
    return searchNotes(this.anns() ?? [], books, {
      query: this.query(),
      types: [],
      tags: this.tags(),
      includeBookmarks: true,
    }).flatMap((g) => g.items.map((a) => ({ a, book: g.book })));
  });

  private readonly importedMatches = computed(() => {
    if (this.tags().length) return [];
    const picked = this.bookIds();
    const terms = normalizeWithMap(this.query()).text.split(' ').filter(Boolean);
    const books = new Set((this.bookRecs() ?? []).map((book) => book.id));
    return (this.imported() ?? []).filter((entry) => {
      if (picked.length && (!entry.bookId || !picked.includes(entry.bookId))) return false;
      if (entry.bookId && !books.has(entry.bookId)) return false;
      const text = normalizeWithMap([entry.title, entry.author, entry.quote, entry.body, entry.locator].filter(Boolean).join(' ')).text;
      return terms.every((term) => text.includes(term));
    }).sort((a, b) => (b.sourceDate ?? b.updatedAt) - (a.sourceDate ?? a.updatedAt));
  });

  protected readonly importedRows = computed(() => this.importedMatches().filter((entry) => {
    const type = entry.kind === 'progress' ? undefined : TYPE_PRESETS[entry.kind];
    return this.types().length === 0 || (type !== undefined && this.types().includes(type));
  }));

  protected readonly counts = computed(() => {
    const counts: Record<Filter | 'all', number> = { all: this.matches().length, highlights: 0, notes: 0, summaries: 0, bookmarks: 0 };
    for (const { a } of this.matches()) {
      const type = TYPE_PRESETS[a.type];
      counts[type]++;
    }
    for (const entry of this.importedMatches()) {
      counts.all++;
      if (entry.kind !== 'progress') counts[TYPE_PRESETS[entry.kind]]++;
    }
    return counts;
  });

  /** Cards for every match, in the chosen order. */
  protected readonly rows = computed<Row[]>(() => {
    const types = this.types();
    const now = this.clock.now();
    const out = this.matches().filter(({ a }) => types.length === 0 || types.includes(TYPE_PRESETS[a.type]))
      .map(({ a, book }) => this.toRow(a, book, now));
    return sortNotes(out, 'newest');
  });

  protected readonly helpOpen = signal(false);
  protected readonly menuRow = signal<Row | null>(null);
  protected readonly shareTarget = signal<ShareableQuote | null>(null);
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  private readonly reviews = inject(ReviewService);
  protected readonly inReview = this.reviews.annotationIds();
  /** One section per book, the book with the newest note first. */
  protected readonly groups = computed(() => groupNotesByBook(this.rows(), this.wide() ? this.sort() : 'newest'));
  /** Wide facet column: each book with notes that match the search, tags and type, with its count. */
  private readonly facetRows = computed(() => {
    const types = this.types();
    return searchNotes(this.anns() ?? [], this.bookRecs() ?? [], { query: this.query(), types: [], tags: this.tags(), includeBookmarks: true })
      .map((g) => ({ book: g.book, count: g.items.filter((a) => types.length === 0 || types.includes(TYPE_PRESETS[a.type])).length }))
      .filter((f) => f.count > 0);
  });
  protected readonly bookFacets = computed(() => [...this.facetRows()].sort((x, y) => y.count - x.count || x.book.title.localeCompare(y.book.title)));
  protected readonly facetTotal = computed(() => this.facetRows().reduce((n, f) => n + f.count, 0));
  protected readonly bookCount = computed(() => {
    const live = new Set((this.bookRecs() ?? []).map((b) => b.id));
    return new Set((this.anns() ?? []).map((a) => a.bookId).filter((id) => live.has(id))).size;
  });
  private readonly rtl = () => typeof document !== 'undefined' && getComputedStyle(document.documentElement).direction === 'rtl';
  /** Swiping toward the line's end adds to Review; toward its start deletes. These name the physical side. */
  protected readonly reviewSide = (): 'left' | 'right' => (this.rtl() ? 'left' : 'right');
  protected readonly deleteSide = (): 'left' | 'right' => (this.rtl() ? 'right' : 'left');

  constructor() {
    effect(() => {
      const id = this.noteParam();
      if (!id || id === this.focusedNote || !this.rows().some((r) => r.a.id === id)) return;
      this.focusedNote = id;
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`iqra-notes-page li.swipe[data-id="${CSS.escape(id)}"]`);
        if (!el) return;
        el.scrollIntoView({ block: 'center' });
        el.classList.add('focused');
        setTimeout(() => el.classList.remove('focused'), 1800);
      });
    });
    // The tips open by themselves once on touch devices, the first time there are cards to try them on.
    effect(() => {
      if (!this.wide() && this.rows().length > 0 && !untracked(() => this.helpOpen()) && !notesTipSeen()) this.helpOpen.set(true);
    });
  }

  protected closeHelp(): void {
    markNotesTipSeen();
    this.helpOpen.set(false);
  }

  protected toggleGroup(id: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Highlights, notes and PDF areas can go to Review; EPUB areas have no page picture to show. */
  protected canReview(r: Row): boolean {
    const t = r.a.type;
    return t === 'highlight' || t === 'note' || (t === 'area' && !!r.area);
  }

  protected onSwipe(r: Row, side: SwipeSide): void {
    if (side === 'start') void this.remove(r.a);
    else if (this.canReview(r) && !this.inReview().has(r.a.id)) void this.addToReview(r);
  }

  protected async addToReview(r: Row): Promise<void> {
    try {
      const result = await this.reviews.addAnnotation(r.a);
      this.toast.show(result ? (result.existed ? this.copy.inReview : this.copy.addedToReview) : this.copy.reviewFailed);
    } catch {
      this.toast.show(this.copy.reviewFailed);
    }
  }

  protected openShare(r: Row): void {
    this.shareTarget.set({
      quote: r.quote,
      note: r.text,
      bookTitle: r.book.title,
      author: r.book.author ?? '',
      where: r.where,
      accent: r.a.color,
    });
  }

  /** The direction of a passage's first strong letter, so its colour bar sits where the text starts. */
  protected textDir(text: string): 'rtl' | 'ltr' | null {
    const m = /[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.exec(text);
    if (!m) return null;
    return /[A-Za-z\u00C0-\u024F]/.test(m[0]) ? 'ltr' : 'rtl';
  }

  protected onInput(e: Event): void {
    this.query.set((e.target as HTMLInputElement).value);
  }

  /** Wide facets pick several books; picking one again drops it, and none picked shows all books. */
  protected pickBook(id: string): void {
    const picked = this.bookIds();
    this.bookIds.set(picked.includes(id) ? picked.filter((b) => b !== id) : [...picked, id]);
  }

  protected toggleTag(tag: string): void {
    this.tags.update((t) => (t.includes(tag) ? t.filter((x) => x !== tag) : [...t, tag]));
  }

  protected setSort(e: Event): void {
    this.sort.set((e.target as HTMLSelectElement).value as NotesSort);
  }

  protected toggleType(f: Filter): void {
    this.types.update((t) => (t.includes(f) ? t.filter((x) => x !== f) : [...t, f]));
  }

  /** Opens the book at the annotation's page; it flashes there. */
  protected open(book: Book, a: Annotation): void {
    this.files.openBook(book, { page: a.page ?? 1, a: a.id });
  }

  protected async remove(a: Annotation): Promise<void> {
    try {
      const removed = await this.service.remove(a.id);
      if (removed) this.toast.show(this.copy.deleted, {
        undo: () => void this.service.restore(removed).catch(() => this.toast.show(this.copy.saveFailed)),
      });
    } catch {
      this.toast.show(this.copy.saveFailed);
    }
  }

  protected importProgress(entry: ReadingImport): string {
    const percent = entry.percent === undefined ? '' : (entry.percent / 100).toLocaleString(appLanguage, { style: 'percent', maximumFractionDigits: 1 });
    const finished = entry.finishedAt === undefined ? '' : new Date(entry.finishedAt).toLocaleDateString(appLanguage);
    return [importedStatus(entry.status), percent, finished].filter(Boolean).join(' · ');
  }

  protected importDate(entry: ReadingImport): string {
    return entry.sourceDate === undefined ? entry.sourceDateLabel ?? '' : new Date(entry.sourceDate).toLocaleDateString(appLanguage);
  }

  protected async removeImport(entry: ReadingImport): Promise<void> {
    try {
      const { ReadingImportService } = await import('../data/reading-imports/reading-import.service');
      await this.injector.get(ReadingImportService).removeSaved(entry.id);
    } catch {
      this.toast.show(this.copy.saveFailed);
    }
  }

  private toRow(a: Annotation, book: Book, now: number): Row {
    const quote = normalizeArabicForms(annotationQuote(a));
    const body = (a.body ?? '').trim();
    const text =
      a.type === 'highlight' || a.type === 'note' ? body || (a.embeddedPdf && !quote ? translate('PDF highlight', 'تمييز في ملف PDF') : '')
      : a.type === 'area' ? body
      : a.type === 'bookmark' ? chapterTitle(book.outline, a.page) || this.copy.bookmark
      : body || (a.scope ? scopeLabel(a.scope) : this.copy.summary);
    return {
      a,
      book,
      icon: this.sanitizer.bypassSecurityTrustHtml(icon(ROW_ICONS[a.type], 18)),
      quote,
      text,
      area: a.type === 'area' && a.rect && a.page && book.format !== 'epub' ? { bookId: book.id, page: a.page, area: a.rect } : undefined,
      where: book.format === 'epub' && a.page ? translate(`Section ${a.page}`, `القسم ${a.page}`)
        : a.type === 'summary' ? (a.scope ? scopeLabel(a.scope) : '') : this.copy.pageShort(a.page ?? 0),
      added: relativeTime(a.createdAt, now, NOTES_COPY.justNow, appLanguage),
      addedFull: new Date(a.createdAt).toLocaleString(appLanguage),
      addedIso: new Date(a.createdAt).toISOString(),
    };
  }
}
