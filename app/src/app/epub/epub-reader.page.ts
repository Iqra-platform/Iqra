import { bookOpened, networkReason, operationFailed, operationSucceeded } from '../analytics/events';
import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, effect, inject, signal, untracked, viewChild, type Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { AnnotationService, HIGHLIGHT_COLORS, type HighlightColor } from '../annotations/annotation.service';
import { hasDetail } from '../annotations/anchor';
import { findSummary } from '../annotations/summary-scope';
import { NoteSheetComponent } from '../annotations/note-sheet.component';
import { TextEditorSheet } from '../annotations/text-editor.sheet';
import { removalCommand } from '../annotations/edit-undo';
import { TagCatalog } from '../annotations/tag-catalog.service';
import { FilesService } from '../books/files.service';
import { translate } from '../core/app-language';
import { DB } from '../core/db';
import { newId } from '../core/ids';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { Annotation, Book, EpubLocation, EpubTextAnchor, ID, OutlineNode, Position, Settings, SummaryScope } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { BookCompletionService } from '../progress/book-completion.service';
import { SubjectPromptService } from '../books/subject/subject-prompt.service';
import { PositionService } from '../reader/position.service';
import { SessionService, type ReaderSessionHandle } from '../reader/session.service';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { ReadingSettingsSheetComponent } from '../reader/reading-settings.sheet';
import { ReaderHeaderComponent } from '../reader/reader-header.component';
import { RemotePositionHintComponent } from '../reader/remote-position-hint.component';
import { ReaderToolbarComponent, TOOLBAR_NEAR_PX, type ToolbarAction } from '../reader/reader-toolbar.component';
import { SelectionToolbarComponent } from '../reader/selection-toolbar.component';
import { BookPanelDrawerComponent, type PanelTab } from '../reader/book-panel.drawer';
import { ContextMenuComponent } from '../reader/context-menu.component';
import { contextMenuModel, type ContextActionId } from '../reader/context-menu';
import { CHROME_COPY } from '../reader/chrome-copy';
import { JumpHistory, type Place } from '../reader/jump-history';
import { resolveSwipe } from '../reader/gestures';
import { animateFold, foldAt, foldPaper, PAGE_CURL_MS, prefersReducedMotion, type FoldPaper, type FoldPoint } from '../reader/page-curl';
import { isReaderKeyIgnored } from '../reader/keys';
import { NOTE_MARKER_SIZE, noteMarkerPosition } from '../reader/note-marker-position';
import { chapterAt } from '../reader/outline';
import type { SearchSource } from '../reader/search.service';
import { UndoStack, recordCommand } from '../reader/undo-stack';
import { shortcutFor } from '../reader/shortcuts';
import { ShortcutHelpComponent } from '../reader/shortcut-help.component';
import { contextSentence, detectLang } from '../review/review-logic';
import { speak, stopSpeaking } from '../review/translation';
import { TranslateSheet, type TranslateTarget } from '../review/translate.sheet';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { ToastService } from '../ui/toast.service';
import { buildChapter, ChapterText, chapterDocument } from './chapter';
import { EpubPages } from './epub-pages';
import { EpubError, epubErrorMessage } from './epub-error';
import { EpubPublication, type EpubNav, type EpubTarget } from './publication';

type Destination = EpubTarget & { offset?: number; anchor?: EpubLocation | EpubTextAnchor; length?: number; end?: boolean };
type Render = { id: number; target: Destination; record: boolean };
const DEFAULT_TEXT_SIZE = 18;
const MIN_TEXT_SIZE = 14;
const MAX_TEXT_SIZE = 34;
const themes = {
  paper: ['light', '#245a68'],
  sepia: ['sepia', '#695026'],
  night: ['night', '#86cfc7'],
} satisfies Record<Settings['readerTheme'], string[]>;

@Component({
  selector: 'iqra-epub-reader',
  imports: [RemotePositionHintComponent, ReaderHeaderComponent, ReaderToolbarComponent, SelectionToolbarComponent, BookPanelDrawerComponent, ContextMenuComponent, ReadingSettingsSheetComponent, NoteSheetComponent, TextEditorSheet, TranslateSheet, ShortcutHelpComponent],
  providers: [UndoStack],
  templateUrl: './epub-reader.page.html',
  styleUrl: './epub-reader.page.css',
})
export class EpubReaderPage {
  private readonly db = inject(DB);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly files = inject(FilesService);
  private readonly route = inject(ActivatedRoute);
  private readonly annotations = inject(AnnotationService);
  private readonly positions = inject(PositionService);
  private readonly completion = inject(BookCompletionService);
  private readonly subjectPrompt = inject(SubjectPromptService);
  private readonly settings = inject(SettingsService);
  private readonly sessions = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('frame');
  private readonly turnPreview = viewChild<ElementRef<HTMLIFrameElement>>('turnPreview');
  private readonly chapterHtml = signal<string | undefined>(undefined);
  private readonly toolbar = viewChild(ReaderToolbarComponent);
  protected readonly settingsSheet = viewChild(ReadingSettingsSheetComponent);
  private readonly history = new JumpHistory(true);
  private publication?: EpubPublication;
  private tracking?: ReaderSessionHandle;
  private text?: ChapterText;
  private pages?: EpubPages;
  private turnDrag?: { id: number; x: number; y: number; pageY: number; time: number };
  private stopFold?: () => void;
  private turnStep?: -1 | 1;
  private suppressTurnClick = 0;
  private openRequest?: AbortController;
  private openingId?: ID;
  private chapterRequest?: AbortController;
  private releaseChapter?: () => void;
  private markerLayer?: HTMLElement;
  private paraItems: { el: HTMLElement; btn: HTMLButtonElement }[] = [];
  private activeParaBtn: HTMLButtonElement | null = null;
  private lastPointerType = 'mouse';
  private readonly tocTargets = new Map<string, EpubTarget>();
  private render?: Render;
  private renderId = 0;
  private scrollEnabled = false;
  private currentOffset = 0;
  private suppressScroll = 0;
  private readonly bookAnnotations = signal<Signal<Annotation[] | undefined> | undefined>(undefined);

  protected readonly copy = COPY;
  protected readonly undo = inject(UndoStack);
  protected readonly tagSuggestions = inject(TagCatalog).tags;
  protected readonly book = signal<Book | undefined>(undefined);
  private readonly outline = signal<OutlineNode[]>([]);
  protected readonly panelBook = computed(() => {
    const book = this.book();
    return book && { ...book, outline: this.outline(), pageCount: this.total() };
  });
  protected readonly searchSource = signal<SearchSource | undefined>(undefined);
  protected readonly total = signal(0);
  protected readonly sectionIndex = signal(0);
  protected readonly paginated = computed(() => this.book()?.pageMode === 'swipe' && !!this.book()?.pageCurl);
  private readonly pagesRtl = computed(() => {
    const direction = this.book()?.textDirection;
    return direction === 'rtl' || (direction !== 'ltr' && (this.publication?.direction ?? this.book()?.direction) === 'rtl');
  });
  private readonly paper = signal<FoldPaper | null>(null);
  private readonly foldDelta = signal<FoldPoint>({ x: 0, y: 0 });
  private readonly foldStep = signal<-1 | 1 | null>(null);
  protected readonly fold = computed(() => {
    const paper = this.paper();
    return paper ? foldAt(paper, this.foldDelta()) : null;
  });
  protected readonly underPageReady = signal(false);
  protected readonly curlSettling = signal(false);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly needsFile = signal(false);
  protected readonly panel = signal<PanelTab | undefined>(undefined);
  protected readonly settingsOpen = signal(false);
  protected readonly helpOpen = signal(false);
  protected readonly gotoOpen = signal(false);
  protected readonly canBack = signal(false);
  protected readonly canForward = signal(false);
  protected readonly fullscreen = signal(!!document.fullscreenElement);
  private readonly fontSize = signal(this.pref('epubFontSize', DEFAULT_TEXT_SIZE, MIN_TEXT_SIZE, MAX_TEXT_SIZE));
  protected readonly leading = signal(this.pref('epubLineSpacing', 1.65, 1.25, 2.25));
  protected readonly theme = computed(() => this.settings.settings().readerTheme);
  private readonly oneTapParagraphSelect = computed(() => !!this.settings.settings().oneTapParagraphSelect);
  protected readonly appearance = computed(() => ({
    canIn: this.fontSize() < MAX_TEXT_SIZE,
    canOut: this.fontSize() > MIN_TEXT_SIZE,
    lineSpacing: this.leading(),
  }));
  protected readonly selection = signal<{ anchor: EpubTextAnchor; rect: DOMRect } | null>(null);
  protected readonly note = signal<Annotation | null>(null);
  protected readonly textNote = signal<Annotation | null>(null);
  protected readonly textDraft = signal(false);
  protected readonly newNoteId = signal<string | undefined>(undefined);
  protected readonly translateTarget = signal<TranslateTarget | null>(null);
  protected readonly listening = signal(false);
  protected readonly menuAt = signal<{ x: number; y: number; keyboard?: boolean } | null>(null);
  protected readonly rows = computed(() => this.bookAnnotations()?.() ?? []);
  protected readonly chapterTitle = computed(() => chapterAt(this.outline(), this.sectionIndex() + 1)?.title ?? null);
  protected readonly currentBookmark = computed(() => this.rows().find((a) => a.type === 'bookmark' && a.page === this.sectionIndex() + 1));
  protected readonly menuModel = computed(() => {
    const model = contextMenuModel({ page: this.sectionIndex() + 1, bookmarked: !!this.currentBookmark(), pageMarked: false, markedMode: false, hasSelection: !!this.selection(), reflow: true });
    return { ...model, items: model.items.filter(({ id }) => id !== 'mark' && id !== 'area').map((item) => {
      switch (item.id) {
        case 'sideNote': return { ...item, label: COPY.annotations.sideNote };
        case 'summary': return { ...item, label: translate('Write a section summary', 'كتابة ملخّص للقسم') };
        case 'goto': return { ...item, label: translate('Go to section…', 'الانتقال إلى قسم…') };
        case 'copyPage': return { ...item, label: translate('Copy section text', 'نسخ نص القسم') };
        case 'bookmark': return { ...item, label: this.currentBookmark() ? COPY.annotations.removeBookmark : translate('Bookmark this section', 'إضافة إشارة مرجعية لهذا القسم') };
        default: return item;
      }
    }) };
  });

  constructor() {
    const destroy = inject(DestroyRef);
    const router = inject(Router);
    afterNextRender(() => void this.openRoute());
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) void this.openRoute();
    });
    effect(() => {
      this.applyAppearance(this.theme(), this.fontSize(), this.leading(), this.paginated(), this.pagesRtl());
      untracked(() => this.drawAnnotations(this.rows()));
    });
    effect(() => {
      this.oneTapParagraphSelect();
      this.drawAnnotations(this.rows());
    });
    effect(() => {
      const frame = this.turnPreview()?.nativeElement;
      const chapter = this.chapterHtml();
      if (frame && chapter) frame.srcdoc = chapter;
    });
    this.undo.onConflict = () => this.toast.show(CHROME_COPY.changedElsewhere);
    destroy.onDestroy(() => this.closeBook());
  }

  protected openPanel(panel: PanelTab): void {
    this.panel.set(panel);
    this.tracking?.activity();
  }

  protected readonly beforeBack = () => this.positions.flush();

  protected retry(): void { void this.openRoute(true); }

  protected fetchBook(): void {
    const book = this.book();
    if (!book || this.loading()) return;
    this.loading.set(true);
    void this.files.download(book, { open: false }).then(() => this.openRoute(true)).catch(() => this.openRoute(true));
  }

  private async openRoute(force = false): Promise<void> {
    const id = this.route.snapshot.paramMap.get('bookId');
    if (!id) return;
    const query = this.route.snapshot.queryParamMap;
    const annotationId = query.get('a');
    const selectedPage = Math.floor(Number(query.get('page')));
    if (!force && this.openingId === id) return;
    if (!force && this.book()?.id === id && this.publication) {
      if (annotationId || selectedPage > 0) await this.openFromQuery(id, annotationId, selectedPage);
      return;
    }
    this.closeBook();
    const abort = new AbortController();
    this.openRequest = abort;
    this.openingId = id;
    this.book.set(undefined);
    this.bookAnnotations.set(undefined);
    this.error.set('');
    this.needsFile.set(false);
    this.loading.set(true);
    this.outline.set([]);
    this.searchSource.set(undefined);
    this.total.set(0);
    this.panel.set(undefined);
    try {
      const book = await this.db.books.get(id);
      if (!book || book.deleted || book.format !== 'epub') throw new EpubError('unreadable');
      abort.signal.throwIfAborted();
      this.book.set(book);
      this.bookAnnotations.set(this.annotations.forBook(id));
      const local = await this.db.bookFiles.get(id);
      let blob = local?.blob;
      if (!blob && query.get('source') === 'drive' && book.driveFileId) {
        blob = await this.drive.downloadBlob(book.driveFileId, undefined, abort.signal, book.sizeBytes);
      }
      if (!blob) {
        this.needsFile.set(true);
        this.loading.set(false);
        return;
      }
      const bookFile = await EpubPublication.open(blob);
      if (abort.signal.aborted) { await bookFile.close(); return; }
      this.publication = bookFile;
      this.total.set(bookFile.spine.length);
      this.setOutline(bookFile);
      this.searchSource.set({
        numPages: bookFile.spine.length,
        includeOffsets: true,
        pageText: async (page, signal) => {
          const { path } = bookFile.spine[page - 1];
          return new ChapterText(buildChapter(await bookFile.section(path, signal), path, bookFile.language).main).text;
        },
      });
      const restored = await this.positions.restore(book);
      abort.signal.throwIfAborted();
      const fallback = bookFile.spine[Math.max(0, Math.min(restored.place.page - 1, bookFile.spine.length - 1))].path;
      const restoredPath = restored.epub && bookFile.indexOf(restored.epub.path) >= 0 ? restored.epub.path : fallback;
      const chosen = await this.queryDestination(id, annotationId, selectedPage);
      abort.signal.throwIfAborted();
      void this.positions.markOpened(book).catch(() => undefined);
      operationSucceeded('book_open');
      bookOpened('epub');
      this.tracking = this.sessions.start(book, Math.max(1, bookFile.indexOf(chosen?.path ?? restoredPath) + 1));
      await this.show(chosen ?? { path: restoredPath, fragment: '', anchor: restored.epub }, false);
    } catch (error) {
      if (!abort.signal.aborted) {
        operationFailed('book_open', networkReason(error));
        this.error.set(error instanceof EpubError ? epubErrorMessage(error) : COPY.reader.failed);
        this.loading.set(false);
      }
    } finally {
      if (this.openRequest === abort) { this.openRequest = undefined; this.openingId = undefined; }
    }
  }

  private setOutline(publication: EpubPublication): void {
    this.tocTargets.clear();
    // The first entry for each file keeps its path as the key for existing section summaries.
    const outlineOf = (nodes: readonly EpubNav[], parent = ''): OutlineNode[] => nodes.flatMap((node, index) => {
      const order = publication.indexOf(node.path);
      const entry = `${parent}.${index}`;
      const childrenOf = () => outlineOf(node.children, entry);
      if (order < 0) return childrenOf();
      const key = this.tocTargets.has(node.path) ? `#toc${entry}` : node.path;
      this.tocTargets.set(key, node);
      return [{ key, title: node.title, page: order + 1, children: childrenOf() }];
    });
    const items = publication.contents.length ? publication.contents : publication.spine.map((item, i) => ({
      path: item.path, title: translate(`Section ${i + 1}`, `القسم ${i + 1}`), fragment: '', children: [],
    }));
    this.outline.set(outlineOf(items));
  }

  private async queryDestination(id: ID, annotationId: string | null, page: number): Promise<Destination | undefined> {
    if (annotationId) {
      const a = await this.db.annotations.get(annotationId);
      if (a?.bookId === id && !a.deleted && a.epub) return { path: a.epub.path, fragment: '', anchor: a.epub };
    }
    const item = this.publication?.spine[page - 1];
    return item && { path: item.path, fragment: '' };
  }

  private async openFromQuery(id: ID, annotation: string | null, page: number): Promise<void> {
    const target = await this.queryDestination(id, annotation, page);
    if (this.book()?.id === id && target) await this.show(target, false);
  }

  protected follow(target: Destination): void {
    this.panel.set(undefined);
    this.tracking?.activity();
    if (this.text) {
      this.history.push({ page: this.sectionIndex() + 1, offset: this.currentOffset });
      this.updateHistory();
    }
    void this.show(target, true);
  }

  protected jumpRemote(position: Position): void {
    if (position.epub && this.publication && this.publication.indexOf(position.epub.path) >= 0) {
      this.follow({ path: position.epub.path, fragment: '', anchor: position.epub });
    } else this.jump({ page: position.page, offset: position.offset });
  }

  protected jump(place: Place): void {
    const annotation = place.annotationId ? this.rows().find((item) => item.id === place.annotationId) : undefined;
    if (annotation?.epub) {
      this.follow({ path: annotation.epub.path, fragment: '', anchor: annotation.epub });
      return;
    }
    const outlineTarget = place.outlineKey ? this.tocTargets.get(place.outlineKey) : undefined;
    const section = this.publication?.spine[place.page - 1];
    if (outlineTarget) this.follow(outlineTarget);
    else if (section) this.follow({ path: section.path, fragment: '', offset: place.offset, length: place.matchLength });
  }

  protected turn(step: -1 | 1): void {
    const item = this.publication?.spine[this.sectionIndex() + step];
    if (!item || this.loading()) return;
    this.tracking?.activity();
    void this.show({ path: item.path, fragment: '' }, true);
  }

  protected startTurn(event: PointerEvent, capture = false): void {
    if (!event.isPrimary) {
      if (this.turnDrag) this.resetTurn();
      return;
    }
    const element = event.target as Element | null;
    if (!this.paginated() || !this.scrollEnabled || this.turnStep || event.button !== 0 ||
        this.selection() || element?.closest?.('a, button')) return;
    this.resetTurn();
    const frame = this.frame().nativeElement;
    const pageY = capture ? event.clientY - frame.getBoundingClientRect().top : event.clientY;
    if (capture) (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.turnDrag = { id: event.pointerId, x: event.screenX, y: event.screenY, pageY, time: performance.now() };
  }

  protected moveTurn(event: PointerEvent): void {
    const drag = this.turnDrag;
    if (!drag || event.pointerId !== drag.id || this.selection() || prefersReducedMotion()) return;
    const dx = event.screenX - drag.x;
    const dy = event.screenY - drag.y;
    if (!this.paper() && Math.abs(dx) < 8) return;
    const step = (dx < 0) !== this.pagesRtl() ? 1 : -1;
    if (this.canTurnPage(step)) {
      this.prepareFold(step, drag.pageY);
      this.foldDelta.set({ x: dx, y: dy });
    } else {
      this.foldDelta.set({ x: 0, y: 0 });
    }
  }

  protected releaseTurn(event: PointerEvent): void {
    const drag = this.turnDrag;
    if (!drag || event.pointerId !== drag.id) return;
    this.turnDrag = undefined;
    const result = resolveSwipe({
      dx: event.screenX - drag.x, dy: event.screenY - drag.y, dtMs: performance.now() - drag.time,
      width: this.frame().nativeElement.clientWidth, zoom: 1, rtl: this.pagesRtl(),
    });
    if (result === 'stay' || this.selection()) {
      if (this.fold()) this.settleTurn();
      else this.resetTurn();
      return;
    }
    this.suppressTurnClick = performance.now() + PAGE_CURL_MS;
    this.animatePageTurn(result === 'next' ? 1 : -1, drag.pageY);
  }

  private canTurnPage(step: -1 | 1): boolean {
    const pages = this.pages;
    if (!pages) return false;
    const next = pages.page + step;
    return (next >= 0 && next < pages.count) ||
      !!this.publication?.spine[this.sectionIndex() + step];
  }

  private animatePageTurn(step: -1 | 1, pageY?: number): void {
    if (this.curlSettling()) return;
    if (!this.canTurnPage(step)) {
      this.resetTurn();
      return;
    }
    if (prefersReducedMotion()) {
      this.commitPageTurn(step);
      return;
    }
    this.prepareFold(step, pageY);
    this.settleTurn(step);
  }

  private prepareFold(step: -1 | 1, pageY?: number): void {
    if (this.foldStep() === step && this.paper()) return;
    const frame = this.frame().nativeElement;
    const fromRight = (step === 1) !== this.pagesRtl();
    this.paper.set(foldPaper(frame.clientWidth, frame.clientHeight, pageY ?? frame.clientHeight, fromRight));
    this.foldStep.set(step);
    this.prepareUnderPage();
  }

  private settleTurn(step?: -1 | 1): void {
    this.turnStep = step;
    this.curlSettling.set(true);
    const paper = this.paper();
    const x = paper && step ? (paper.pickup.x === 0 ? 2 : -2) * paper.width : 0;
    this.stopFold = animateFold(this.foldDelta(), { x, y: 0 }, (delta) => this.foldDelta.set(delta), () => {
      if (step) this.commitPageTurn(step);
      this.resetTurn();
    });
  }

  protected resetTurn(): void {
    this.stopFold?.();
    this.stopFold = undefined;
    this.turnDrag = undefined;
    this.turnStep = undefined;
    this.curlSettling.set(false);
    this.paper.set(null);
    this.foldStep.set(null);
    this.foldDelta.set({ x: 0, y: 0 });
    this.underPageReady.set(false);
  }

  /** A sandboxed copy shows the neighboring column through the folded corner. */
  protected prepareUnderPage(): void {
    this.underPageReady.set(false);
    const frame = this.turnPreview()?.nativeElement;
    const preview = frame?.contentDocument;
    const main = preview?.querySelector<HTMLElement>('main[data-epub-ready]');
    const step = this.foldStep();
    const pages = this.pages;
    const current = this.text?.root;
    if (!preview || !main || !pages || !current || step === null || main.dataset['epubReady'] !== String(this.render?.id)) return;
    const next = pages.page + step;
    if (next < 0 || next >= pages.count) return;
    const root = preview.documentElement;
    root.style.cssText = current.ownerDocument.documentElement.style.cssText;
    root.classList.add('epub-paged');
    root.dir = this.pagesRtl() ? 'rtl' : '';
    main.dir = current.dir;
    preview.defaultView?.scrollTo(next * (this.pagesRtl() ? -1 : 1) * root.clientWidth, 0);
    this.underPageReady.set(true);
  }

  private commitPageTurn(step: -1 | 1): void {
    const pages = this.pages;
    if (!pages) return;
    const next = pages.page + step;
    this.tracking?.activity();
    this.clearSelection();
    if (next >= 0 && next < pages.count) {
      this.suppressScroll = performance.now() + 250;
      pages.go(next);
      this.currentOffset = pages.offsetAtPage(next);
      this.savePosition();
      void this.positions.flush().catch(() => undefined);
      return;
    }
    const section = this.publication?.spine[this.sectionIndex() + step];
    if (section) void this.show({ path: section.path, fragment: '', end: step < 0 }, true);
  }

  private async show(target: Destination, record: boolean): Promise<void> {
    this.resetTurn();
    const publication = this.publication;
    if (!publication) return;
    this.chapterRequest?.abort();
    this.markerLayer = undefined;
    this.paraItems = [];
    this.activeParaBtn = null;
    const abort = new AbortController();
    this.chapterRequest = abort;
    this.selection.set(null);
    this.menuAt.set(null);
    this.translateTarget.set(null);
    const id = ++this.renderId;
    this.render = { id, target, record };
    this.loading.set(true);
    this.error.set('');
    this.scrollEnabled = false;
    this.text = undefined;
    this.pages = undefined;
    try {
      const chapter = await chapterDocument(publication, target.path, id, abort.signal);
      if (abort.signal.aborted) { chapter.release(); return; }
      this.releaseChapter?.();
      this.releaseChapter = chapter.release;
      this.chapterHtml.set(chapter.html);
      this.frame().nativeElement.srcdoc = chapter.html;
    } catch (error) {
      if (!abort.signal.aborted) {
        this.error.set(error instanceof EpubError ? epubErrorMessage(error) : epubErrorMessage(new EpubError('unreadable')));
        this.loading.set(false);
      }
    }
  }

  protected frameLoaded(): void {
    const render = this.render;
    const doc = this.frame().nativeElement.contentDocument;
    const main = doc?.querySelector<HTMLElement>('main[data-epub-ready]');
    const viewport = doc?.defaultView;
    if (!main || !viewport || !render || main.dataset['epubReady'] !== String(render.id)) return;
    const index = this.publication?.indexOf(render.target.path) ?? -1;
    if (index >= 0) {
      this.sectionIndex.set(index);
      this.tracking?.pageChanged(index + 1);
    }
    this.text = new ChapterText(main);
    this.pages = new EpubPages(this.text);
    const markers = doc.createElement('div');
    main.after(markers);
    this.markerLayer = markers;
    this.addSectionNavigation(main);
    this.applyAppearance(this.theme(), this.fontSize(), this.leading(), this.paginated(), this.pagesRtl());
    this.drawAnnotations(this.rows());
    this.loading.set(false);
    viewport.requestAnimationFrame(() => {
      if (render !== this.render || !this.text) return;
      const { anchor, offset, fragment, length, end } = render.target;
      const fragmentNode = fragment ? doc.getElementById(fragment) : null;
      const location = end && this.paginated() && this.pages
        ? this.pages.offsetAtPage(this.pages.count - 1)
        : anchor ? this.text.locate(anchor) : offset ?? (fragmentNode ? this.text.offsetOf(fragmentNode) : 0);
      this.currentOffset = Math.max(0, location);
      if (fragmentNode && offset === undefined && !anchor && !this.paginated()) fragmentNode.scrollIntoView();
      else this.scrollToOffset(this.currentOffset);
      const count = anchor && 'quote' in anchor ? anchor.quote.length : length;
      if (count && location >= 0) this.paint('epub-target', [this.text.range(location, location + count)]);
      viewport.requestAnimationFrame(() => {
        if (render !== this.render) return;
        this.scrollEnabled = true;
        if (render.record && index >= 0) this.savePosition();
      });
    });
    doc.addEventListener('click', (event) => {
      if (performance.now() < this.suppressTurnClick) {
        event.preventDefault();
        return;
      }
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[data-epub-path]');
      if (link?.dataset['epubPath']) {
        event.preventDefault();
        this.follow({ path: link.dataset['epubPath'], fragment: link.dataset['epubFragment'] ?? '' });
      } else if (!this.selection()) {
        const annotation = this.annotationAt(event.clientX, event.clientY);
        if (annotation) this.beginNote(annotation);
      }
    });
    doc.addEventListener('selectionchange', () => this.updateSelection());
    doc.addEventListener('contextmenu', (event) => {
      if (this.lastPointerType === 'touch' || (event as PointerEvent).pointerType === 'touch') return;
      event.preventDefault();
      this.updateSelection();
      const frame = this.frame().nativeElement.getBoundingClientRect();
      this.menuAt.set({ x: frame.left + event.clientX, y: frame.top + event.clientY });
    });
    doc.addEventListener('keydown', (event) => this.onReadingKey(event));
    let epubMouseDown = false;
    doc.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch' || !this.paraItems.length) return;
      if (epubMouseDown || (event.buttons & 1) || this.selection() || !(doc.getSelection()?.isCollapsed ?? true)) {
        this.setActivePara(null);
        return;
      }
      const target = event.target as Element | null;
      const hitBtn = target?.closest?.('.para-marker');
      const hit = hitBtn
        ? this.paraItems.find((item) => item.btn === hitBtn)
        : this.paraItems.find((item) => {
            if (target && item.el.contains(target)) return true;
            const r = item.el.getBoundingClientRect();
            return event.clientY >= r.top - 4 && event.clientY <= r.bottom + 4;
          });
      this.setActivePara(hit?.btn ?? null);
    }, { passive: true });
    doc.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'touch') this.setActivePara(null);
    }, { passive: true });
    viewport.addEventListener('touchstart', () => { this.lastPointerType = 'touch'; }, { passive: true });
    viewport.addEventListener('pointerup', (event) => { epubMouseDown = false; this.releaseTurn(event); });
    viewport.addEventListener('pointercancel', () => { epubMouseDown = false; this.resetTurn(); });
    viewport.addEventListener('blur', () => { epubMouseDown = false; });
    viewport.addEventListener('pointerdown', (event) => {
      const target = event.target as Element | null;
      if (event.pointerType !== 'touch' && event.button === 0 && !target?.closest?.('.para-marker')) {
        epubMouseDown = true;
        this.setActivePara(null);
      }
      if (event.pointerType === 'touch' && this.paraItems.length) {
        if (!target?.closest?.('.para-marker')) {
          let hit = this.paraItems.find((item) => target && item.el.contains(target));
          if (!hit) {
            let bestDist = Infinity;
            for (const item of this.paraItems) {
              const r = item.el.getBoundingClientRect();
              const d = event.clientY < r.top ? r.top - event.clientY : event.clientY > r.bottom ? event.clientY - r.bottom : 0;
              if (d < bestDist) {
                bestDist = d;
                hit = item;
              }
            }
          }
          if (hit) this.setActivePara(hit.btn);
        }
      }
      this.startTurn(event);
      this.lastPointerType = event.pointerType || 'mouse';
      this.menuAt.set(null);
      this.toolbar()?.reveal();
      this.tracking?.activity();
    }, { passive: true });
    viewport.addEventListener('pointermove', (event) => {
      this.moveTurn(event);
      const frame = this.frame().nativeElement.getBoundingClientRect();
      if (event.pointerType !== 'touch' && event.clientY + frame.top >= innerHeight - TOOLBAR_NEAR_PX) this.toolbar()?.reveal();
    }, { passive: true });
    viewport.addEventListener('resize', () => {
      if (render !== this.render) return;
      if (this.scrollEnabled) {
        this.suppressScroll = performance.now() + 250;
        this.scrollToOffset(this.currentOffset);
        this.updateSelection();
      }
      this.drawAnnotations(this.rows());
    });
    viewport.addEventListener('scroll', () => {
      if (this.scrollEnabled && performance.now() >= this.suppressScroll) {
        this.tracking?.activity();
        this.menuAt.set(null);
        this.updateSelection();
        this.currentOffset = this.visibleOffset();
        this.savePosition();
      }
    }, { passive: true });
  }

  private addSectionNavigation(main: HTMLElement): void {
    const index = this.sectionIndex();
    const button = (label: string, action: () => void) => {
      const element = main.ownerDocument.createElement('button');
      element.type = 'button';
      element.className = 'nav';
      element.textContent = label;
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        action();
      });
      return element;
    };
    if (index > 0) main.before(button(COPY.reader.prevPage, () => this.turn(-1)));
    if (index + 1 < this.total()) main.after(button(COPY.reader.nextPage, () => this.turn(1)));
    else if (this.book()?.status !== 'finished') {
      const finish = button(translate('Finish book', 'إنهاء الكتاب'), () => {
        void this.finish().then(() => {
          if (this.book()?.status === 'finished') finish.remove();
        });
      });
      main.after(finish);
    }
  }

  private updateSelection(): void {
    const text = this.text;
    const path = this.render?.target.path;
    const selected = text?.root.ownerDocument.getSelection();
    const range = selected?.rangeCount ? selected.getRangeAt(0) : null;
    const anchor = path && range ? text?.selection(path, range) : undefined;
    if (!text || !anchor) { this.selection.set(null); return; }
    const frame = this.frame().nativeElement.getBoundingClientRect();
    let left = frame.width;
    let top = frame.height;
    let right = 0;
    let bottom = 0;
    for (const box of text.textRects(anchor.offset, anchor.end)) {
      if (box.bottom <= 0 || box.top >= frame.height || box.right <= 0 || box.left >= frame.width) continue;
      left = Math.min(left, Math.max(0, box.left));
      top = Math.min(top, Math.max(0, box.top));
      right = Math.max(right, Math.min(frame.width, box.right));
      bottom = Math.max(bottom, Math.min(frame.height, box.bottom));
    }
    if (right <= left || bottom <= top) { this.selection.set(null); return; }
    this.setActivePara(null);
    this.selection.set({ anchor, rect: new DOMRect(frame.left + left, frame.top + top, right - left, bottom - top) });
  }

  private applyAppearance(theme: Settings['readerTheme'], size: number, leading: number, paginated: boolean, rtl: boolean): void {
    if (!this.text) return;
    const position = this.scrollEnabled ? this.currentOffset : undefined;
    const style = this.text.root.ownerDocument.documentElement.style;
    const [tone, link] = themes[theme];
    const appTheme = getComputedStyle(document.documentElement);
    style.setProperty('--paper', appTheme.getPropertyValue(`--paper-${tone}`));
    style.setProperty('--ink', appTheme.getPropertyValue(`--ink-${tone}`));
    for (const color of HIGHLIGHT_COLORS) style.setProperty(`--hl-${color}`, appTheme.getPropertyValue(`--hl-${color}`));
    for (const token of ['--accent', '--accent-fg', '--radius-control', '--ui']) style.setProperty(token, appTheme.getPropertyValue(token));
    style.setProperty('--link', link);
    style.setProperty('--size', `${size}px`);
    style.setProperty('--leading', String(leading));
    this.pages?.configure(paginated, rtl);
    if (position !== undefined) {
      this.currentOffset = position;
      this.suppressScroll = performance.now() + 250;
      this.scrollToOffset(position);
    }
  }

  protected closeReadingSettings(): void {
    this.settingsOpen.set(false);
    this.frame().nativeElement.focus();
  }

  protected stepTextSize(increase: boolean): void {
    const size = Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, this.fontSize() + (increase ? 2 : -2)));
    this.fontSize.set(size);
    setDevicePref('epubFontSize', size);
  }

  protected setSpacing(value: string): void {
    const spacing = Number(value);
    this.leading.set(spacing);
    setDevicePref('epubLineSpacing', spacing);
  }

  private pref(key: string, fallback: number, min: number, max: number): number {
    const value = getDevicePref<unknown>(key, fallback);
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  }

  private visibleOffset(): number {
    const text = this.text;
    const view = text?.root.ownerDocument.defaultView;
    if (this.paginated() && this.pages) return this.pages.offsetAtPage(this.pages.page);
    if (!text || !view || view.scrollY <= 0) return 0;
    let left = 0;
    let right = text.text.length;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      const rect = text.range(middle, middle + 1).getBoundingClientRect();
      if (rect.bottom < 16) left = middle + 1;
      else right = middle;
    }
    return left;
  }

  private scrollToOffset(offset: number): void {
    const text = this.text;
    const window = text?.root.ownerDocument.defaultView;
    if (!window || !text) return;
    if (this.paginated() && this.pages) {
      this.pages.go(this.pages.pageAtOffset(offset));
      return;
    }
    const y = offset === 0 ? 0 : window.scrollY + text.range(offset).getBoundingClientRect().top - 14;
    window.scrollTo(0, Math.max(0, y));
  }

  private savePosition(completed = false): void {
    const book = this.book();
    const path = this.render?.target.path;
    if (!book || !path || !this.text) return;
    const index = this.publication?.indexOf(path) ?? -1;
    if (index < 0) return;
    const offset = this.currentOffset;
    const frame = this.text.root.ownerDocument;
    const scroller = frame.scrollingElement;
    const bottom = !!scroller && scroller.scrollHeight > scroller.clientHeight && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    const lastColumn = this.paginated() && this.pages && this.pages.page >= this.pages.count - 1 && this.pages.count > 1;
    const progress = completed || bottom || lastColumn ? 1 : offset / Math.max(1, this.text.text.length);
    this.positions.schedule(book, { page: index + 1, zoom: 1, view: 'reflow', offset: progress, epubProgress: index + progress, epub: { version: 1, path, offset } });
  }

  protected async finish(): Promise<void> {
    const book = this.book();
    if (!book || this.loading() || !this.text || !this.render || this.publication?.indexOf(this.render.target.path) !== this.total() - 1) return;
    try {
      this.savePosition(true);
      await this.positions.flush();
      const finished = await this.completion.finish(book, book.pageCount);
      if (finished) {
        this.book.set(finished);
        this.toast.show(translate('You finished this book. Well done!', 'أنهيت هذا الكتاب. أحسنت!'));
        this.subjectPrompt.ask(finished);
      }
    } catch { this.toast.show(COPY.annotations.saveFailed); }
  }

  @HostListener('window:pagehide')
  protected onPageHide(): void { void this.positions.flush().catch(() => undefined); }

  @HostListener('window:keydown', ['$event'])
  protected onReadingKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || isReaderKeyIgnored(event)) return;
    if (event.key === 'Escape' && this.menuAt()) { this.menuAt.set(null); return; }
    if (this.panel() || this.settingsOpen() || this.helpOpen() || this.note() || this.textNote() || this.translateTarget()) return;
    const shortcut = shortcutFor(event);
    switch (shortcut) {
      case 'contents': case 'search': case 'bookmark': case 'undo': case 'redo': case 'fullscreen':
        event.preventDefault(); this.onToolbar(shortcut); return;
      case 'notes': event.preventDefault(); this.openPanel('notes'); return;
      case 'help': event.preventDefault(); this.helpOpen.set(true); return;
      case 'goto': event.preventDefault(); this.gotoOpen.set(true); return;
      case 'historyBack': case 'historyForward': event.preventDefault(); this.navigateHistory(shortcut === 'historyBack'); return;
      case 'menu': {
        event.preventDefault();
        const rect = this.selection()?.rect ?? this.frame().nativeElement.getBoundingClientRect();
        this.menuAt.set({ x: rect.left + rect.width / 2, y: rect.top, keyboard: true });
        return;
      }
    }
    if (event.altKey || event.ctrlKey || event.metaKey || !this.text) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (this.paginated()) this.animatePageTurn((event.key === 'ArrowRight') !== this.pagesRtl() ? 1 : -1);
    else this.turn((event.key === 'ArrowRight') !== (this.publication?.direction === 'rtl') ? 1 : -1);
  }

  @HostListener('document:fullscreenchange')
  protected onFullscreenChange(): void { this.fullscreen.set(!!document.fullscreenElement); }

  protected onToolbar(action: ToolbarAction): void {
    switch (action) {
      case 'contents': this.panel.set(this.panel() ? undefined : 'contents'); break;
      case 'search': this.openPanel('search'); break;
      case 'bookmark': void this.bookmark(); break;
      case 'settings': this.panel.set(undefined); this.settingsOpen.set(true); this.settingsSheet()?.advanceGuideFromSettings(); break;
      case 'zoomOut': case 'zoomIn': this.stepTextSize(action === 'zoomIn'); break;
      case 'undo': case 'redo':
        void this.undo[action]().then((command) => {
          if (command) this.toast.show((action === 'undo' ? CHROME_COPY.undid : CHROME_COPY.redid)(command.label));
        }).catch(() => this.toast.show(COPY.annotations.saveFailed));
        break;
      case 'fullscreen':
        if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
        else void document.documentElement.requestFullscreen?.().catch(() => undefined);
        break;
    }
  }

  protected goToSection(section: number): void {
    const item = this.publication?.spine[section - 1];
    if (item) this.follow({ path: item.path, fragment: '' });
  }

  protected navigateHistory(back: boolean): void {
    const current = { page: this.sectionIndex() + 1, offset: this.currentOffset };
    const change = back ? this.history.back(current) : this.history.forward(current);
    const item = change && this.publication?.spine[change.page - 1];
    this.updateHistory();
    if (item && change) void this.show({ path: item.path, fragment: '', offset: change.offset }, true);
  }

  private updateHistory(): void {
    this.canBack.set(this.history.canBack);
    this.canForward.set(this.history.canForward);
  }

  protected pickAction(action: ContextActionId): void {
    this.menuAt.set(null);
    switch (action) {
      case 'note': this.beginNote(); break;
      case 'copySelection': void this.copyText(this.selection()?.anchor.quote); break;
      case 'translate': this.translateSelection(); break;
      case 'sideNote': void this.sectionNote(); break;
      case 'summary': this.editSectionSummary(); break;
      case 'bookmark': void this.bookmark(); break;
      case 'goto': this.gotoOpen.set(true); break;
      case 'copyPage': void this.copyText(this.text?.text); break;
    }
  }

  protected async bookmark(): Promise<void> {
    const path = this.render?.target.path;
    if (!path || !this.text || this.loading()) return;
    const existing = this.currentBookmark();
    if (existing) await this.removeAnnotation(existing);
    else await this.saveAnnotation('bookmark', { version: 1, path, offset: this.currentOffset });
  }

  protected highlight(color: HighlightColor): void {
    const anchor = this.selection()?.anchor;
    this.menuAt.set(null);
    if (anchor) void this.saveAnnotation('highlight', anchor, color);
  }

  protected beginNote(a?: Annotation): void {
    if (a) {
      this.panel.set(undefined);
      this.newNoteId.set(undefined);
      if (a.type === 'side-note' || a.type === 'summary') {
        this.textDraft.set(false);
        this.textNote.set(a);
      } else this.note.set(a);
      return;
    }
    const anchor = this.selection()?.anchor;
    if (anchor) void this.saveAnnotation('note', anchor);
  }

  protected readonly currentLocation = (): EpubLocation | undefined => {
    const path = this.render?.target.path;
    if (!path || this.loading() || !this.text) return undefined;
    return { version: 1, path, offset: this.currentOffset };
  };

  protected async sectionNote(): Promise<void> {
    const location = this.currentLocation();
    if (location) await this.saveAnnotation('side-note', location);
  }

  protected editSectionSummary(): void {
    const location = this.currentLocation();
    const page = this.sectionIndex() + 1;
    if (!location) return;
    const chapter = this.outline();
    const title = chapterAt(chapter, page)?.title ?? translate(`Section ${page}`, `القسم ${page}`);
    this.editSummary({ kind: 'outline', nodeKey: location.path, title, fromPage: page, toPage: page });
  }

  protected editSummary(requested: SummaryScope): void {
    const book = this.book();
    const location = this.currentLocation();
    if (!book || !location) return;
    if (requested.kind === 'pages') { this.editSectionSummary(); return; }
    const target = requested.kind === 'outline' ? this.tocTargets.get(requested.nodeKey) : undefined;
    const epub: EpubLocation = target ? { version: 1, path: target.path, offset: target.path === location.path ? location.offset : 0 } : location;
    this.panel.set(undefined);
    const existing = findSummary(this.rows(), requested);
    if (existing) { this.beginNote(existing); return; }
    this.textDraft.set(true);
    this.newNoteId.set(undefined);
    this.textNote.set({ id: newId(), updatedAt: 0, deviceId: '', bookId: book.id, type: 'summary', tags: [], createdAt: 0, epub, scope: requested });
  }

  protected startSideNote(a: Annotation): void {
    this.beginNote(a);
    this.newNoteId.set(a.id);
    this.recordCreation(a);
  }

  protected closeText(empty: boolean): void {
    const a = this.textNote();
    this.textNote.set(null);
    if (a?.id !== this.newNoteId()) return;
    this.newNoteId.set(undefined);
    if (a && empty) {
      this.undo.discardSubject(a.id);
      void this.annotations.remove(a.id).catch(() => this.toast.show(COPY.annotations.saveFailed));
    }
  }

  private recordCreation(a: Annotation): () => void {
    const action = a.type === 'bookmark' ? 'addBookmark' : a.type === 'side-note' ? 'sideNote' : a.type === 'note' ? 'note' : 'highlight';
    return recordCommand(this.undo, {
      label: CHROME_COPY.actions[action], subject: a.id,
      undo: () => this.annotations.removeIfOurs(a.id),
      redo: () => this.annotations.restoreIfOurs(a),
    });
  }

  private async saveAnnotation(type: 'bookmark' | 'highlight' | 'note' | 'side-note', epub: EpubLocation, color?: HighlightColor): Promise<void> {
    const book = this.book();
    const section = this.publication?.indexOf(epub.path) ?? -1;
    if (!book) return;
    try {
      const saved = await this.annotations.create({ bookId: book.id, page: section === -1 ? this.sectionIndex() + 1 : section + 1, type, epub, ...(color && { color }) });
      this.clearSelection();
      if (type === 'side-note') { this.startSideNote(saved); return; }
      const undo = this.recordCreation(saved);
      if (type === 'note') {
        this.newNoteId.set(saved.id);
        this.note.set(saved);
      } else {
        this.toast.show(type === 'bookmark' ? COPY.annotations.bookmarkAdded : COPY.annotations.highlightSaved, { undo });
      }
    } catch { this.toast.show(COPY.annotations.saveFailed); }
  }

  private clearSelection(): void {
    this.text?.root.ownerDocument.getSelection()?.removeAllRanges();
    this.selection.set(null);
  }

  protected async copyText(text = this.selection()?.anchor.quote): Promise<void> {
    if (!text?.trim()) return;
    try { await navigator.clipboard.writeText(text); this.toast.show(COPY.annotations.copied); }
    catch { this.toast.show(COPY.annotations.copyFailed); }
  }

  protected translateSelection(): void {
    const selected = this.selection();
    if (!selected) return;
    const text = selected.anchor.quote;
    this.translateTarget.set({ text, page: this.sectionIndex() + 1, context: contextSentence(this.text?.text ?? '', text), anchor: selected.rect });
    this.clearSelection();
  }

  protected listenSelection(): void {
    if (this.listening()) { stopSpeaking(); this.listening.set(false); return; }
    const text = this.selection()?.anchor.quote;
    const ended = () => this.listening.set(false);
    if (text && speak(text, detectLang(text), ended, ended)) this.listening.set(true);
  }

  protected async removeAnnotation(a: Annotation): Promise<void> {
    try {
      const removed = await this.annotations.remove(a.id);
      if (removed) this.toast.show(COPY.annotations.deleted, { undo: recordCommand(this.undo, removalCommand(this.annotations, removed)) });
    } catch { this.toast.show(COPY.annotations.saveFailed); }
  }

  private drawAnnotations(annotations: Annotation[]): void {
    const text = this.text;
    const layer = this.markerLayer;
    const view = layer?.ownerDocument.defaultView;
    if (!text || !layer || !view) return;
    const ranges = { yellow: [] as Range[], green: [] as Range[], blue: [] as Range[], pink: [] as Range[], note: [] as Range[] };
    const markers = layer.ownerDocument.createDocumentFragment();
    for (const annotation of annotations) {
      const anchor = annotation.epub;
      if ((annotation.type !== 'highlight' && annotation.type !== 'note') || !anchor || !('quote' in anchor) || anchor.path !== this.render?.target.path) continue;
      const start = text.locate(anchor);
      if (start < 0) continue;
      const range = text.range(start, start + anchor.quote.length);
      ranges[annotation.type === 'note' ? 'note' : annotation.color ?? 'yellow'].push(range);
      if (!hasDetail(annotation)) continue;
      const first = text.textRects(start, start + anchor.quote.length)[0];
      if (!first) continue;
      const documentBox = (box: DOMRect) => ({ x: box.left + view.scrollX, y: box.top + view.scrollY, w: box.width, h: box.height });
      const lines = text.textRects(start - 320, start + 120).map(documentBox);
      const position = noteMarkerPosition(documentBox(first), lines);
      const marker = layer.ownerDocument.createElement('button');
      marker.type = 'button';
      marker.className = 'note-marker';
      marker.setAttribute('aria-label', translate('Open note', 'فتح الملاحظة'));
      if (annotation.body) marker.dataset['notePreview'] = annotation.body;
      marker.style.setProperty('--note-x', `${position.x}px`);
      marker.style.setProperty('--note-y', `${position.y}px`);
      marker.innerHTML = icon('note', NOTE_MARKER_SIZE);
      marker.addEventListener('click', (event) => {
        event.stopPropagation();
        this.clearSelection();
        this.beginNote(annotation);
      });
      markers.append(marker);
    }
    for (const color of HIGHLIGHT_COLORS) this.paint(color === 'yellow' ? 'epub-highlight' : `epub-${color}`, ranges[color]);
    this.paint('epub-note', ranges.note);
    this.paraItems = [];
    this.activeParaBtn = null;
    if (this.oneTapParagraphSelect()) {
      const doc = layer.ownerDocument;
      for (const el of text.root.querySelectorAll<HTMLElement>('p, blockquote')) {
        if ((el.textContent ?? '').trim().length < 12) continue;
        if (el.tagName === 'BLOCKQUOTE' && el.querySelector('p')) continue;
        const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let firstText: Text | null = null;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if ((n as Text).data.trim().length > 0) {
            firstText = n as Text;
            break;
          }
        }
        if (!firstText) continue;
        const range = doc.createRange();
        range.setStart(firstText, 0);
        range.setEnd(firstText, Math.min(firstText.length, 1));
        const rect = Array.from(range.getClientRects()).find((r) => r.width > 0 && r.height > 0);
        if (!rect) continue;
        const isRtl = view.getComputedStyle(el).direction === 'rtl';
        const paraRect = el.getBoundingClientRect();
        const x = isRtl
          ? paraRect.right + view.scrollX + 24
          : Math.max(16, paraRect.left + view.scrollX - 24);
        const y = rect.top + view.scrollY + rect.height / 2;
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'para-marker';
        btn.setAttribute('aria-label', translate('Select paragraph', 'تحديد الفقرة'));
        btn.innerHTML = icon('highlighter', 14);
        btn.style.setProperty('--para-x', `${x}px`);
        btn.style.setProperty('--para-y', `${y}px`);
        btn.addEventListener('pointerdown', (event) => event.stopPropagation());
        btn.addEventListener('click', (event) => {
          event.stopPropagation();
          const sel = view.getSelection();
          if (!sel) return;
          const r = doc.createRange();
          r.selectNodeContents(el);
          sel.removeAllRanges();
          sel.addRange(r);
          this.updateSelection();
        });
        this.paraItems.push({ el, btn });
        markers.append(btn);
      }
    }
    layer.replaceChildren(markers);
  }

  private setActivePara(btn: HTMLButtonElement | null): void {
    if (this.activeParaBtn === btn) return;
    this.activeParaBtn?.classList.remove('active');
    this.activeParaBtn = btn;
    btn?.classList.add('active');
  }

  private annotationAt(x: number, y: number): Annotation | undefined {
    const text = this.text;
    const path = this.render?.target.path;
    if (!text || !path) return undefined;
    return this.rows().find((a) => {
      if (!a.epub || a.epub.path !== path || !('quote' in a.epub)) return false;
      const start = text.locate(a.epub);
      return start >= 0 && text.textRects(start, start + a.epub.quote.length).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
    });
  }

  private paint(name: string, ranges: Range[]): void {
    const view = this.text?.root.ownerDocument.defaultView as (Window & { CSS?: typeof CSS; Highlight?: typeof Highlight }) | null;
    if (view?.CSS?.highlights && view.Highlight) view.CSS.highlights.set(name, new view.Highlight(...ranges));
  }

  private closeBook(): void {
    this.resetTurn();
    this.pages = undefined;
    this.chapterHtml.set(undefined);
    this.openRequest?.abort();
    this.chapterRequest?.abort();
    this.markerLayer = undefined;
    this.paraItems = [];
    this.activeParaBtn = null;
    this.lastPointerType = 'mouse';
    this.releaseChapter?.();
    this.releaseChapter = undefined;
    this.scrollEnabled = false;
    this.text = undefined;
    this.render = undefined;
    this.history.clear();
    this.updateHistory();
    this.undo.clear();
    if (this.listening()) { stopSpeaking(); this.listening.set(false); }
    void this.positions.flush().catch(() => undefined);
    void this.tracking?.end();
    this.tracking = undefined;
    void this.publication?.close().catch(() => undefined);
    this.publication = undefined;
  }
}
