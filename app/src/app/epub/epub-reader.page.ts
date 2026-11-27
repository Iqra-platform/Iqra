import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, effect, inject, signal, viewChild, type Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { AnnotationService } from '../annotations/annotation.service';
import { FilesService } from '../books/files.service';
import { translate } from '../core/app-language';
import { DB } from '../core/db';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { Annotation, Book, EpubLocation, EpubTextAnchor, ID, Settings } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { BookCompletionService } from '../progress/book-completion.service';
import { PositionService } from '../reader/position.service';
import { SessionService, type ReaderSessionHandle } from '../reader/session.service';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { BackLinkDirective } from '../ui/back-link.directive';
import { COPY } from '../ui/copy';
import { ToastService } from '../ui/toast.service';
import { buildChapter, ChapterText, chapterDocument } from './chapter';
import { EpubError, epubErrorMessage } from './epub-error';
import { EpubPublication, type EpubNav, type EpubTarget } from './publication';

type Panel = 'contents' | 'search' | 'notes' | 'settings';
type Destination = EpubTarget & { offset?: number; anchor?: EpubLocation | EpubTextAnchor; length?: number };
type Render = { id: number; target: Destination; record: boolean };
type SearchHit = Destination & { excerpt: string };
const themes = {
  paper: ['#fbf7ed', '#252421', '#245a68'],
  sepia: ['#f1dfbf', '#3c2b20', '#695026'],
  night: ['#181c20', '#e4dfd6', '#86cfc7'],
} satisfies Record<Settings['readerTheme'], string[]>;

@Component({
  selector: 'iqra-epub-reader',
  imports: [BackLinkDirective],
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
  private readonly settings = inject(SettingsService);
  private readonly sessions = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('frame');
  private publication?: EpubPublication;
  private tracking?: ReaderSessionHandle;
  private text?: ChapterText;
  private openRequest?: AbortController;
  private openingId?: ID;
  private chapterRequest?: AbortController;
  private searchRequest?: AbortController;
  private releaseChapter?: () => void;
  private render?: Render;
  private renderId = 0;
  private scrollEnabled = false;
  private currentOffset = 0;
  private suppressScroll = 0;
  private readonly bookAnnotations = signal<Signal<Annotation[] | undefined> | undefined>(undefined);

  protected readonly translate = translate;
  protected readonly copy = COPY;
  protected readonly book = signal<Book | undefined>(undefined);
  protected readonly toc = signal<(EpubNav & { depth: number })[]>([]);
  protected readonly total = signal(0);
  protected readonly sectionIndex = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly needsFile = signal(false);
  protected readonly panel = signal<Panel | undefined>(undefined);
  protected readonly fontSize = signal(this.pref('epubFontSize', 18, 14, 34));
  protected readonly leading = signal(this.pref('epubLineSpacing', 1.65, 1.25, 2.25));
  protected readonly theme = computed(() => this.settings.settings().readerTheme);
  protected readonly selection = signal<EpubTextAnchor | undefined>(undefined);
  protected readonly draft = signal<{ anchor: EpubLocation | EpubTextAnchor; annotation?: Annotation; body: string } | undefined>(undefined);
  protected readonly searchTerm = signal('');
  protected readonly searchHits = signal<SearchHit[]>([]);
  protected readonly searching = signal(false);
  protected readonly searched = signal(false);
  protected readonly rows = computed(() => this.bookAnnotations()?.() ?? []);
  protected readonly sectionLabel = computed(() => {
    const index = this.sectionIndex();
    return translate(`Section ${index + 1} of ${this.total()}`, `القسم ${index + 1} من ${this.total()}`);
  });

  constructor() {
    const destroy = inject(DestroyRef);
    const router = inject(Router);
    afterNextRender(() => void this.openRoute());
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) void this.openRoute();
    });
    effect(() => this.applyAppearance(this.theme(), this.fontSize(), this.leading()));
    effect(() => this.drawAnnotations(this.rows()));
    destroy.onDestroy(() => this.closeBook());
  }

  protected togglePanel(panel: Panel): void {
    this.panel.update((current) => current === panel ? undefined : panel);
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
    this.toc.set([]);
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
      const toc = this.flatten(bookFile.contents);
      this.toc.set(toc.length ? toc : bookFile.spine.map((item, i) => ({
        path: item.path, title: translate(`Section ${i + 1}`, `القسم ${i + 1}`), depth: 0, fragment: '', children: [],
      })));
      const restored = await this.positions.restore(book);
      abort.signal.throwIfAborted();
      const fallback = bookFile.spine[Math.max(0, Math.min(restored.place.page - 1, bookFile.spine.length - 1))].path;
      const restoredPath = restored.epub && bookFile.indexOf(restored.epub.path) >= 0 ? restored.epub.path : fallback;
      const chosen = await this.queryDestination(id, annotationId, selectedPage);
      abort.signal.throwIfAborted();
      void this.positions.markOpened(book).catch(() => undefined);
      this.tracking = this.sessions.start(book, Math.max(1, bookFile.indexOf(chosen?.path ?? restoredPath) + 1));
      await this.show(chosen ?? { path: restoredPath, fragment: '', anchor: restored.epub }, false);
    } catch (error) {
      if (!abort.signal.aborted) {
        this.error.set(error instanceof EpubError ? epubErrorMessage(error) : COPY.reader.failed);
        this.loading.set(false);
      }
    } finally {
      if (this.openRequest === abort) { this.openRequest = undefined; this.openingId = undefined; }
    }
  }

  private flatten(nodes: readonly EpubNav[], depth = 0): (EpubNav & { depth: number })[] {
    return nodes.flatMap((node) => [{ ...node, depth }, ...this.flatten(node.children, depth + 1)]);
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
    void this.show(target, true);
  }

  protected turn(step: -1 | 1): void {
    const item = this.publication?.spine[this.sectionIndex() + step];
    if (!item || this.loading()) return;
    this.follow({ path: item.path, fragment: '' });
  }

  private async show(target: Destination, record: boolean): Promise<void> {
    const publication = this.publication;
    if (!publication) return;
    this.chapterRequest?.abort();
    const abort = new AbortController();
    this.chapterRequest = abort;
    this.selection.set(undefined);
    this.draft.set(undefined);
    const id = ++this.renderId;
    this.render = { id, target, record };
    this.loading.set(true);
    this.error.set('');
    this.scrollEnabled = false;
    this.text = undefined;
    try {
      const chapter = await chapterDocument(publication, target.path, id, abort.signal);
      if (abort.signal.aborted) { chapter.release(); return; }
      this.releaseChapter?.();
      this.releaseChapter = chapter.release;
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
    if (index >= 0) this.sectionIndex.set(index);
    this.text = new ChapterText(main);
    this.applyAppearance(this.theme(), this.fontSize(), this.leading());
    this.drawAnnotations(this.rows());
    this.loading.set(false);
    viewport.requestAnimationFrame(() => {
      if (render !== this.render || !this.text) return;
      const { anchor, offset, fragment, length } = render.target;
      const fragmentNode = fragment ? doc.getElementById(fragment) : null;
      const location = anchor ? this.text.locate(anchor) : offset ?? (fragmentNode ? this.text.offsetOf(fragmentNode) : 0);
      this.currentOffset = Math.max(0, location);
      if (fragmentNode && offset === undefined && !anchor) fragmentNode.scrollIntoView();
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
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[data-epub-path]');
      if (!link?.dataset['epubPath']) return;
      event.preventDefault();
      this.follow({ path: link.dataset['epubPath'], fragment: link.dataset['epubFragment'] ?? '' });
    });
    doc.addEventListener('selectionchange', () => {
      const active = doc.getSelection();
      this.selection.set(active?.rangeCount ? this.text?.selection(render.target.path, active.getRangeAt(0)) : undefined);
    });
    doc.addEventListener('keydown', (event) => this.onReadingKey(event));
    viewport.addEventListener('pointerdown', () => this.tracking?.activity(), { passive: true });
    viewport.addEventListener('resize', () => {
      if (!this.scrollEnabled || render !== this.render) return;
      this.suppressScroll = performance.now() + 250;
      this.scrollToOffset(this.currentOffset);
    });
    viewport.addEventListener('scroll', () => {
      if (this.scrollEnabled && performance.now() >= this.suppressScroll) {
        this.tracking?.activity();
        this.currentOffset = this.visibleOffset();
        this.savePosition();
      }
    }, { passive: true });
  }

  private applyAppearance(theme: Settings['readerTheme'], size: number, leading: number): void {
    if (!this.text) return;
    const position = this.scrollEnabled ? this.currentOffset : undefined;
    const style = this.text.root.ownerDocument.documentElement.style;
    const [paper, ink, link] = themes[theme];
    style.setProperty('--paper', paper);
    style.setProperty('--ink', ink);
    style.setProperty('--link', link);
    style.setProperty('--size', `${size}px`);
    style.setProperty('--leading', String(leading));
    if (position !== undefined) {
      this.currentOffset = position;
      this.suppressScroll = performance.now() + 250;
      this.scrollToOffset(position);
    }
  }

  protected setSize(value: string): void {
    const size = Number(value);
    this.fontSize.set(size);
    setDevicePref('epubFontSize', size);
  }

  protected setSpacing(value: string): void {
    const spacing = Number(value);
    this.leading.set(spacing);
    setDevicePref('epubLineSpacing', spacing);
  }

  protected setTheme(theme: Settings['readerTheme']): void {
    void this.settings.update({ readerTheme: theme }).catch(() => this.toast.show(COPY.annotations.saveFailed));
  }

  private pref(key: string, fallback: number, min: number, max: number): number {
    const value = getDevicePref<unknown>(key, fallback);
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  }

  private visibleOffset(): number {
    const text = this.text;
    const view = text?.root.ownerDocument.defaultView;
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
    const progress = completed || bottom ? 1 : offset / Math.max(1, this.text.text.length);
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
        this.toast.show(translate('Book finished', 'اكتملت قراءة الكتاب'));
      }
    } catch { this.toast.show(COPY.annotations.saveFailed); }
  }

  @HostListener('window:pagehide')
  protected onPageHide(): void { void this.positions.flush().catch(() => undefined); }

  @HostListener('window:keydown', ['$event'])
  protected onReadingKey(event: KeyboardEvent): void {
    const tag = (event.target as Element | null)?.tagName ?? '';
    if (this.panel() || this.draft() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tag)) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    this.turn((event.key === 'ArrowRight') !== (this.publication?.direction === 'rtl') ? 1 : -1);
  }

  protected async search(): Promise<void> {
    this.searchRequest?.abort();
    const book = this.publication;
    const query = this.searchTerm().trim();
    this.searchHits.set([]);
    this.searching.set(false);
    this.searched.set(false);
    if (!book || query.length < 2) return;
    const abort = new AbortController();
    this.searchRequest = abort;
    this.searching.set(true);
    try {
      const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
      const hits: SearchHit[] = [];
      for (const { path } of book.spine) {
        if (abort.signal.aborted || hits.length >= 200) break;
        const body = await book.section(path, abort.signal);
        const text = buildChapter(body, path, book.language).main.textContent ?? '';
        for (const match of text.matchAll(pattern)) {
          const offset = match.index;
          hits.push({ path, fragment: '', offset, length: match[0].length, excerpt: text.slice(Math.max(0, offset - 52), offset + query.length + 52).trim() });
          if (hits.length >= 200) break;
        }
      }
      if (!abort.signal.aborted) this.searchHits.set(hits);
    } catch {
      if (!abort.signal.aborted) this.toast.show(COPY.reader.failed);
    } finally {
      if (!abort.signal.aborted) { this.searching.set(false); this.searched.set(true); }
    }
  }

  protected quote(a: Annotation | undefined): string {
    return a?.epub && 'quote' in a.epub ? a.epub.quote : '';
  }

  protected async bookmark(): Promise<void> {
    const path = this.render?.target.path;
    if (!path || !this.text) return;
    await this.saveAnnotation('bookmark', { version: 1, path, offset: this.currentOffset });
  }

  protected highlight(): void {
    const anchor = this.selection();
    if (anchor) void this.saveAnnotation('highlight', anchor);
  }

  protected beginNote(a?: Annotation): void {
    const anchor = a?.epub ?? this.selection();
    if (anchor) this.draft.set({ anchor, annotation: a, body: a?.body ?? '' });
  }

  protected async commitNote(): Promise<void> {
    const draft = this.draft();
    if (!draft?.body.trim()) return;
    if (draft.annotation) {
      try {
        await this.annotations.update(draft.annotation.id, { body: draft.body.trim() });
      } catch { this.toast.show(COPY.annotations.saveFailed); return; }
    } else {
      if (!await this.saveAnnotation('note', draft.anchor, draft.body.trim())) return;
    }
    this.draft.set(undefined);
  }

  private async saveAnnotation(type: 'bookmark' | 'highlight' | 'note', epub: EpubLocation, body?: string): Promise<boolean> {
    const book = this.book();
    const section = this.publication?.indexOf(epub.path) ?? -1;
    if (!book) return false;
    try {
      await this.annotations.create({ bookId: book.id, page: section + 1, type, epub, body, ...(type === 'highlight' && { color: 'yellow' as const }) });
      this.text?.root.ownerDocument.getSelection()?.removeAllRanges();
      this.toast.show(type === 'bookmark' ? COPY.annotations.bookmarkAdded : type === 'highlight' ? COPY.annotations.highlightSaved : COPY.reader.saved);
      return true;
    } catch { this.toast.show(COPY.annotations.saveFailed); return false; }
  }

  protected openAnnotation(a: Annotation): void {
    if (a.epub) this.follow({ path: a.epub.path, fragment: '', anchor: a.epub });
  }

  protected async removeAnnotation(a: Annotation): Promise<void> {
    try {
      const removed = await this.annotations.remove(a.id);
      if (removed) this.toast.show(COPY.annotations.deleted, { undo: () => void this.annotations.restoreIfOurs(removed).catch(() => this.toast.show(COPY.annotations.saveFailed)) });
    } catch { this.toast.show(COPY.annotations.saveFailed); }
  }

  private drawAnnotations(annotations: Annotation[]): void {
    if (!this.text) return;
    const ranges = { highlight: [] as Range[], note: [] as Range[] };
    for (const annotation of annotations) {
      const anchor = annotation.epub;
      if ((annotation.type !== 'highlight' && annotation.type !== 'note') || !anchor || !('quote' in anchor) || anchor.path !== this.render?.target.path) continue;
      const start = this.text.locate(anchor);
      if (start >= 0) ranges[annotation.type].push(this.text.range(start, start + anchor.quote.length));
    }
    this.paint('epub-highlight', ranges.highlight);
    this.paint('epub-note', ranges.note);
  }

  private paint(name: string, ranges: Range[]): void {
    const view = this.text?.root.ownerDocument.defaultView as (Window & { CSS?: typeof CSS; Highlight?: typeof Highlight }) | null;
    if (view?.CSS?.highlights && view.Highlight) view.CSS.highlights.set(name, new view.Highlight(...ranges));
  }

  private closeBook(): void {
    this.openRequest?.abort();
    this.chapterRequest?.abort();
    this.searchRequest?.abort();
    this.releaseChapter?.();
    this.releaseChapter = undefined;
    this.scrollEnabled = false;
    this.text = undefined;
    this.render = undefined;
    void this.positions.flush().catch(() => undefined);
    void this.tracking?.end();
    this.tracking = undefined;
    void this.publication?.close().catch(() => undefined);
    this.publication = undefined;
  }
}
