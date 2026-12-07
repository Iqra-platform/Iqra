import { NgTemplateOutlet } from '@angular/common';
import { ViewportLayout } from '../core/viewport-layout';
import { annotationQuote } from '../annotations/annotation-quote';
import { appLanguage, translate } from '../core/app-language';
import { BookPickerComponent } from '../books/library/book-picker.component';
import { normalizeArabicForms } from '../reader/arabic-text';
import { ChangeDetectionStrategy, Component, Injector, computed, inject, linkedSignal, signal } from '@angular/core';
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
import { icon, type IconName } from '../ui/icons';
import { ToastService } from '../ui/toast.service';
import { NOTES_COPY } from './notes-copy';
import { relativeTime } from './relative-time';

type Filter = Exclude<keyof typeof NOTES_COPY.filters, 'all'>;
const FILTERS: Filter[] = ['highlights', 'notes', 'summaries', 'bookmarks'];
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
  imports: [ReviewAreaComponent, TextEditorSheet, BookPickerComponent, ExpandableTextComponent, ExpandableCardDirective, RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1>{{ title }}</h1>
      @if (total() === 0) {
        <section class="empty notes-empty" aria-labelledby="notes-empty-title">
          <span class="notes-empty-icon" aria-hidden="true" [innerHTML]="emptyIcon"></span>
          <h2 id="notes-empty-title">{{ copy.hubEmptyTitle }}</h2>
          <p>{{ copy.hubEmpty }}</p>
          <p>{{ copy.hubEmptyHint }}</p>
        </section>
      } @else {
        <div class="workbar">
        <label class="search">
          <input type="search" dir="auto" autocomplete="off" [placeholder]="copy.hubSearch" [attr.aria-label]="copy.hubSearch" [value]="query()" (input)="onInput($event)" />
        </label>
        <div class="chips one-line" role="group" [attr.aria-label]="nc.typeGroup" data-testid="type-chips">
          <button type="button" class="chip" [class.on]="types().length === 0" [attr.aria-pressed]="types().length === 0" (click)="types.set([])">{{ nc.filters.all }} <span class="count">{{ counts().all }}</span></button>
          @for (f of filters; track f) {
            @if (counts()[f] > 0 || types().includes(f)) {
            <button type="button" class="chip" [class.on]="types().includes(f)" [attr.aria-pressed]="types().includes(f)" (click)="toggleType(f)">{{ nc.filters[f] }} <span class="count">{{ counts()[f] }}</span></button>
            }
          }
        </div>
        <iqra-book-picker [books]="allBooks()" [categories]="categories()" [multiple]="true"
          [tags]="filterTags()" [(bookIds)]="bookIds" [(tagIds)]="tags" />
        </div>
        @if (rows().length === 0 && importedRows().length === 0) {
          <p class="empty">{{ copy.hubNoResults }}</p>
        }
        <ng-template #noteContent let-r>
              <div class="meta">
                <span class="ico" aria-hidden="true" [innerHTML]="r.icon"></span>
                <span class="book" dir="auto">{{ r.book.title }}</span>
                <time class="when" [attr.datetime]="r.addedIso" [title]="r.addedFull">{{ r.added }}</time>
              </div>
              @if (r.area; as area) {
                <iqra-review-area class="area" [item]="area" />
              }
              @if (r.quote) {
                <iqra-expandable-text class="text quote" [attr.data-color]="r.a.color" [text]="r.quote" />
              }
              @if (r.text) {
                @if (r.quote || (r.a.embeddedPdf && r.a.type === 'highlight' && r.a.body)) {
                  <span class="note-label">{{ translate('Note', 'ملاحظة') }}</span>
                }
                <iqra-expandable-text class="text" [text]="r.text" />
              }
              @if (r.a.tags.length > 0) {
                <span class="tags">
                  @for (t of r.a.tags; track t) {
                    <span class="tag" dir="auto">{{ t }}</span>
                  }
                </span>
              }
              <div class="actions">
                <button type="button" class="act edit" (click)="textTarget.set(r.a)">{{ nc.edit }}</button>
                @if (r.a.type !== 'summary') {
                  <button type="button" class="act open" (click)="open(r.book, r.a)">{{ nc.openInBook }}</button>
                }
                <button type="button" class="act del" (click)="remove(r.a)">{{ copy.delete }}</button>
                @if (r.where) {
                  <span class="num" dir="auto">{{ r.where }}</span>
                }
              </div>
        </ng-template>
        @if (wide() && selectedRow(); as current) {
          <div class="notes-desktop">
            <ul class="note-list">
              @for (r of rows(); track r.a.id) {
                <li>
                  <button type="button" class="note-row" [attr.aria-pressed]="r.a.id === current.a.id"
                    (click)="selectedId.set(r.a.id)">
                    <span class="ico" aria-hidden="true" [innerHTML]="r.icon"></span>
                    <strong dir="auto">{{ r.book.title }}</strong>
                    <span class="when" dir="auto">{{ r.where || r.added }}</span>
                    @if (r.quote || r.text || r.area) { <span class="excerpt" dir="auto">{{ r.quote || r.text || copy.area }}</span> }
                  </button>
                </li>
              }
            </ul>
            @for (row of [current]; track row.a.id) {
              <article class="card detail" iqraExpandableCard [attr.data-type]="row.a.type">
                <ng-container [ngTemplateOutlet]="noteContent" [ngTemplateOutletContext]="{ $implicit: row }" />
              </article>
            }
          </div>
        } @else {
          <ul class="list">
            @for (r of rows(); track r.a.id) {
              <li class="card" iqraExpandableCard [attr.data-type]="r.a.type">
                <ng-container [ngTemplateOutlet]="noteContent" [ngTemplateOutletContext]="{ $implicit: r }" />
              </li>
            }
          </ul>
        }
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
      <iqra-text-editor-sheet
        [annotation]="textTarget()"
        [showDelete]="false"
        [pageCount]="textBook()?.pageCount ?? 1"
        [tagSuggestions]="allTags()"
        (closed)="textTarget.set(null)"
      />
    </section>
  `,
  styleUrl: './notes.desktop.css',
  styles: `
    .page { padding: 16px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    h1 { margin: 0 0 12px; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .empty.notes-empty { max-width: 34ch; margin-inline: auto; }
    .notes-empty-icon { display: inline-block; margin-block-end: 8px; }
    .notes-empty h2 { margin-block: 0 12px; color: var(--fg); font: 600 23px var(--book); }
    .notes-empty p { margin-block: 0 10px; }
    .empty { margin: 32px 0; text-align: center; color: var(--muted); font-size: 15px; line-height: 1.5; }
    .search { display: block; margin-bottom: 10px; }
    .search input { box-sizing: border-box; width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 16px var(--ui); }
    .search input:focus-visible, .chip:focus-visible, .act:focus-visible, .opt:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .chips.one-line { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .chips.one-line::-webkit-scrollbar { display: none; }
    .chips.one-line .chip { flex: none; white-space: nowrap; }
    .chip { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; max-width: 100%; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--fg); font: 13px var(--ui); cursor: pointer; overflow-wrap: anywhere; }
    .chip.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
    .list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 10px; }
    .card { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
    .meta { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 13px; color: var(--muted); }
    .ico { flex: none; display: inline-grid; place-items: center; width: 20px; height: 20px; }
    .book { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg); font-weight: 600; }
    .when { flex: none; }
    .text { margin: 0; font: 15px/1.5 var(--ui); overflow-wrap: anywhere; white-space: pre-wrap; }
    .area { margin-block: 2px; }
    .quote { border-inline-start: 3px solid var(--line); padding-inline-start: 9px; }
    .quote[data-color='yellow'] { border-color: var(--sw-yellow); }
    .quote[data-color='green'] { border-color: var(--sw-green); }
    .quote[data-color='blue'] { border-color: var(--sw-blue); }
    .quote[data-color='pink'] { border-color: var(--sw-pink); }
    .note-label { font-size: 12px; font-weight: 600; color: var(--muted); }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; }
    .tag { padding: 1px 8px; border-radius: 999px; background: var(--surface-2); color: var(--muted); font-size: 12px; }
    .count { opacity: .78; font-variant-numeric: tabular-nums; }
    .act.del { color: var(--muted); }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
    .act { min-height: 40px; padding: 0 4px; border: 0; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; }
    .num { margin-inline-start: auto; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
    .imports-title { margin: 18px 0 0; font: 600 20px var(--book); }
    .imported-link { display: inline-flex; align-items: center; }
    @media (prefers-reduced-motion: no-preference) { .chip { transition: background-color 0.12s; } }
  `,
})
export class NotesPage {
  protected readonly translate = translate;
  protected readonly emptyIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('note', 30));
  protected readonly copy = COPY.annotations;
  protected readonly nc = NOTES_COPY;
  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly selectedId = signal<string | null>(null);
  protected readonly selectedRow = computed(() =>
    this.rows().find((row) => row.a.id === this.selectedId()) ?? this.rows()[0],
  );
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

  /** Cards for every match, newest first. */
  protected readonly rows = computed<Row[]>(() => {
    const types = this.types();
    const now = this.clock.now();
    const out = this.matches().filter(({ a }) => types.length === 0 || types.includes(TYPE_PRESETS[a.type]))
      .map(({ a, book }) => this.toRow(a, book, now));
    return out.sort((x, y) => y.a.createdAt - x.a.createdAt);
  });

  protected onInput(e: Event): void {
    this.query.set((e.target as HTMLInputElement).value);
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
