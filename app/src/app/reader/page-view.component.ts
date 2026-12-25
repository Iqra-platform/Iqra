import type { CornerFold } from './page-curl';
import { translate } from '../core/app-language';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { hasDetail, hitTest, quoteOf } from '../annotations/anchor';
import type { Annotation, PageCrop, Rect } from '../core/models';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { AreaToolDirective } from './area-tool.directive';
import { HighlightLayerComponent } from './highlight-layer.component';
import { sanitizeCrop, ZERO_CROP } from './margin-crop';
import { MouseSelectionDirective } from './mouse-selection.directive';
import { normalizeArabicForms } from './arabic-text';
import { SelectionService, selectWordAt } from './selection.service';
import { measureSelectionRange, measureTextLayer, selectedLayerText } from './text-layer';
import { groupParagraphs, type TextItem } from './text';
import { noteMarkerPosition, type NoteMarkerPosition } from './note-marker-position';
import type { PdfLink, PageRenderer } from './pdf-session';
import type { Place } from './jump-history';

const ZOOM_DEBOUNCE_MS = 80;
const DEFAULT_RATIO = 1.414;

export type PageTheme = 'paper' | 'sepia' | 'night';

const FILTERS: Record<PageTheme, string> = {
  paper: '',
  sepia: 'sepia(.35) contrast(.95)',
  night: 'invert(1) hue-rotate(180deg) brightness(.92)',
};

@Component({
  selector: 'iqra-page-view',
  imports: [HighlightLayerComponent, AreaToolDirective, MouseSelectionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="crop-frame"
      [style.width.px]="viewWidth()"
      [style.height.px]="viewHeight()"
      [style.clip-path]="fold()?.front ?? null"
    >
      <div
        class="box"
        iqraAreaTool
        [enabled]="areaTool()"
        [page]="page()"
        (areaDrawn)="areaDrawn.emit($event)"
        (pointermove)="onBoxPointerMove($event)"
        (pointerleave)="onBoxPointerLeave($event)"
        (pointerdown)="onBoxPointerDown($event)"
        [class.shimmer]="!painted()"
        [class.selecting]="selecting()"
        [style.width.px]="fullWidth()"
        [style.height.px]="fullHeight()"
        [style.left.px]="-cropLeftPx()"
        [style.top.px]="-cropTopPx()"
      >
        <canvas #canvas [style.filter]="filter()"></canvas>
        <iqra-highlight-layer [annotations]="drawnAnnotations()" [flashId]="flashId()"
          [markerPositions]="markerPositions()"
          [interactive]="interactive() && withText() && !areaTool()" (noteTap)="openAnnotation($event)" />
        @if (selectionRects().length > 0) {
          <div class="sel-group" aria-hidden="true" [style.opacity]="'var(--sel-alpha, 0.24)'">
            @for (r of selectionRects(); track $index) {
              <div class="sel-fill" [style.left.%]="r.x * 100" [style.top.%]="r.y * 100"
                [style.width.%]="r.w * 100" [style.height.%]="r.h * 100"></div>
            }
          </div>
        }
        <div
          #textLayer
          iqraMouseSelection
          class="text-layer"
          [class.inert]="!interactive() || areaTool()"
          [class.custom-sel]="selectionRects().length > 0"
          [attr.data-page]="page()"
          (click)="onClick($event)"
          (copy)="onCopy($event)"
        ></div>
        @if (paragraphMarkers().length > 0) {
          @for (m of paragraphMarkers(); track m.key) {
            <button
              type="button"
              class="para-btn"
              [class.visible]="activeParagraphKey() === m.key && !selecting()"
              [attr.aria-label]="translate('Select paragraph', 'تحديد الفقرة')"
              [innerHTML]="highlighterIcon"
              [style.left]="paraBtnLeft(m.x)"
              [style.top.%]="m.y * 100"
              (pointerdown)="$event.stopPropagation()"
              (click)="selectParagraph($event, m)"
            ></button>
          }
        }
        @if (interactive() && withText() && !areaTool() && painted() && !failed()) {
          @for (link of links(); track $index) {
            <button type="button" class="pdf-link" [attr.aria-label]="translate('Go to linked page', 'الانتقال إلى الصفحة المرتبطة')"
              [style.left.%]="link.rect.x * 100" [style.top.%]="link.rect.y * 100"
              [style.width.%]="link.rect.w * 100" [style.height.%]="link.rect.h * 100"
              (pointerdown)="$event.stopPropagation()" (click)="followLink(link)"></button>
          }
        }
      </div>
      @if (failed()) {
        <div class="failed" role="alert">
          <p>{{ copy.pageFailed }}</p>
          <button type="button" class="retry" (click)="retry()">{{ copy.retry }}</button>
        </div>
      }
    </div>
    @if (fold(); as paper) {
      <div class="fold-shadow" aria-hidden="true">
        <div class="fold-back" [style.clip-path]="paper.back" [style.background-image]="paper.shading"></div>
      </div>
    }
  `,
  styles: `
    :host { display: block; position: relative; }
    .fold-shadow, .fold-back { position: absolute; inset: 0; pointer-events: none; }
    .fold-shadow { filter: drop-shadow(2px 4px 6px #0005); clip-path: inset(0); }
    .fold-back { background-color: var(--paper); }
    .crop-frame { position: relative; overflow: hidden; background: var(--surface-2); }
    .box { position: relative; background: var(--surface-2); overflow: hidden; }
    canvas { display: block; width: 100%; height: 100%; }
    /* pdf.js fills this with absolutely positioned, transparent spans; the browser's own selection works on them. */
    .text-layer {
      position: absolute;
      inset: 0;
      width: 100% !important;
      height: 100% !important;
      overflow: hidden;
      line-height: 1;
      color: transparent;
      /* Each span carries pdf.js's own dir; the layer itself must not force a direction on Arabic text. */
      unicode-bidi: plaintext;
      user-select: none;
      -webkit-user-select: none;
    }
    .text-layer.inert { pointer-events: none; }
    .text-layer ::ng-deep span, .text-layer ::ng-deep br {
      position: absolute; margin: 0; padding: 0; color: transparent; white-space: pre; cursor: text; transform-origin: 0 0;
      /* pdf.js sets --font-height, --scale-x and --rotate per span, and --total-scale-factor on the layer. */
      font-size: calc(var(--font-height, 0px) * var(--total-scale-factor, 1));
      transform: rotate(var(--rotate, 0deg)) scaleX(var(--scale-x, 1));
    }
    .text-layer ::ng-deep span[data-item] { user-select: text; -webkit-user-select: text; }
    .text-layer ::ng-deep .markedContent { display: contents; }
    .text-layer ::ng-deep ::selection { background: var(--sel); color: transparent; }
    .text-layer.custom-sel ::ng-deep ::selection { background: transparent; color: transparent; }
    .sel-group { position: absolute; inset: 0; pointer-events: none; overflow: hidden; mix-blend-mode: multiply; }
    :host-context([data-rt='night']) .sel-group { mix-blend-mode: normal; }
    .sel-fill { position: absolute; background: var(--sel-fill, var(--sel)); }
    .pdf-link { position: absolute; z-index: 1; padding: 0; border: 0; background: none; cursor: pointer; user-select: none; -webkit-user-select: none; }
    .pdf-link:is(:hover, :focus-visible) { background: var(--sel); }
    .para-btn {
      position: absolute; z-index: 2; width: 28px; height: 28px; padding: 0;
      border: 1px solid var(--line); border-radius: 50%; display: grid; place-items: center;
      background: color-mix(in srgb, var(--surface) 88%, transparent); color: var(--accent);
      box-shadow: 0 1px 4px rgb(0 0 0 / .1); cursor: pointer;
      transform: translate(-50%, -50%); opacity: 0; pointer-events: none; user-select: none; -webkit-user-select: none;
      transition: opacity 150ms, background-color 150ms;
    }
    .para-btn.visible, .para-btn:focus-visible { opacity: .9; pointer-events: auto; }
    .para-btn:hover { opacity: 1; background: var(--accent-soft); }
    .para-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .box.selecting .para-btn { opacity: 0 !important; pointer-events: none !important; }
    .shimmer::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--surface) 70%, transparent), transparent);
      animation: shimmer 1.2s infinite;
    }
    @keyframes shimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
    .failed {
      position: absolute;
      z-index: 3;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 16px;
      text-align: center;
      color: var(--fg);
      user-select: none;
      -webkit-user-select: none;
      background: color-mix(in srgb, var(--surface) 85%, transparent);
    }
    .failed p { margin: 0; color: var(--muted); }
    .retry {
      min-height: 40px;
      min-width: 40px;
      padding: 0 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-control);
      background: var(--surface);
      color: var(--fg);
      font: inherit;
      cursor: pointer;
    }
    .retry:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class PageViewComponent implements OnDestroy {
  protected readonly translate = translate;
  readonly fold = input<CornerFold | null>(null);
  readonly renderer = input.required<PageRenderer>();
  readonly page = input.required<number>();
  readonly fitWidthPx = input.required<number>();
  readonly zoom = input<number>(1);
  readonly crop = input<PageCrop>(ZERO_CROP);
  readonly theme = input<PageTheme>('paper');
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly interactive = input(true);
  /**
   * Whether this page needs a text layer now. A text layer is one absolutely positioned span per word (1 500+ on a dense
   * Arabic page), which is what makes a page expensive in memory and layout, so only the page the reader can select on has one.
   */
  readonly withText = input(true);
  /** The area tool is on: drags draw a rectangle and the text layer ignores the pointer. */
  readonly areaTool = input(false);
  readonly paragraphSelect = input(false);
  readonly rtl = input(false);
  readonly forced = input(false);
  readonly rendered = output<number>();
  readonly annotationTap = output<Annotation>();
  readonly areaDrawn = output<{ page: number; rect: Rect }>();
  readonly pageTap = output<void>();
  readonly linkJump = output<Place>();

  protected readonly copy = COPY.reader;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly textLayer = viewChild.required<ElementRef<HTMLElement>>('textLayer');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly selection = inject(SelectionService, { optional: true });
  protected readonly highlighterIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('highlighter', 14));

  protected readonly painted = signal(false);
  protected readonly failed = signal(false);
  protected readonly links = signal<PdfLink[]>([]);
  protected readonly selectionRects = signal<Rect[]>([]);
  protected readonly selecting = computed(() => !!this.selection?.active() || this.selectionRects().length > 0);
  protected readonly activeParagraphKey = signal<string | null>(null);
  private readonly ratio = signal(DEFAULT_RATIO);
  private readonly laidOut = signal<{ page: number; items: TextItem[] } | null>(null);
  private readonly zoomTick = signal(0);

  protected readonly drawnAnnotations = computed(() => {
    const annotations = this.annotations();
    const layout = this.laidOut();
    if (!annotations.length || layout?.page !== this.page()) return annotations;
    const measure = measureTextLayer(this.textLayer().nativeElement);
    if (!measure) return annotations;
    return annotations.map((a) => {
      const text = a.text;
      if (!text || quoteOf(layout.items, text.start, text.end) !== text.quote) return a;
      const rects = measure(text.start, text.end);
      return rects ? { ...a, text: { ...text, rects } } : a;
    });
  });

  protected readonly markerPositions = computed(() => {
    const positions = new Map<string, NoteMarkerPosition>();
    if (this.laidOut()?.page !== this.page() || !this.interactive() || this.areaTool()) return positions;
    const annotations = this.drawnAnnotations().filter((a) => a.text?.rects.length && hasDetail(a));
    if (!annotations.length) return positions;
    const layout = this.noteTextLayout();
    if (!layout) return positions;
    const { width, height, text } = layout;
    for (const { id, text: anchor } of annotations) {
      if (!anchor) continue;
      const rect = anchor.rects[0];
      const position = noteMarkerPosition(
        { x: rect.x * width, y: rect.y * height, w: rect.w * width, h: rect.h * height },
        text,
      );
      positions.set(id, { x: position.x / width, y: position.y / height });
    }
    return positions;
  });

  protected readonly paragraphMarkers = computed(() => {
    this.zoomTick();
    if (!this.paragraphSelect() || !this.interactive() || !this.withText() || this.areaTool() || !this.painted() || this.failed()) {
      return [] as { key: string; x: number; y: number; startItem: number; endItem: number; bounds: { left: number; top: number; right: number; bottom: number } }[];
    }
    const layout = this.laidOut();
    if (layout?.page !== this.page()) return [];
    const layer = this.textLayer().nativeElement;
    const pageBox = layer.getBoundingClientRect();
    if (!pageBox.width || !pageBox.height) return [];
    const spans = new Map<number, HTMLElement>();
    for (const span of layer.querySelectorAll<HTMLElement>('span[data-item]')) {
      if (span.firstChild) spans.set(Number(span.dataset['item']), span);
    }
    if (!spans.size) return [];
    const blocks = groupParagraphs(layout.items, { rtl: this.rtl(), forced: this.forced() });
    const out: { key: string; x: number; y: number; startItem: number; endItem: number; bounds: { left: number; top: number; right: number; bottom: number } }[] = [];
    blocks.forEach((block, bi) => {
      if (block.text.trim().length < 12) return;
      const connected: { item: number; rect: DOMRect }[] = [];
      for (const idx of block.itemIndices) {
        const span = spans.get(idx);
        if (!span) continue;
        const rect = span.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) connected.push({ item: idx, rect });
      }
      if (!connected.length) return;
      const first = connected.reduce((best, cur) => (cur.rect.top < best.rect.top ? cur : best));
      const lineSpans = connected.filter((c) => Math.abs(c.rect.top - first.rect.top) <= 0.5 * first.rect.height);
      const lineLeft = Math.min(...lineSpans.map((c) => c.rect.left));
      const lineRight = Math.max(...lineSpans.map((c) => c.rect.right));
      const lineMidY = (Math.min(...lineSpans.map((c) => c.rect.top)) + Math.max(...lineSpans.map((c) => c.rect.bottom))) / 2;
      const offset = Math.max(24, Math.min(34, pageBox.width * 0.04)) / pageBox.width;
      const x = block.rtl
        ? Math.min(0.97, (lineRight - pageBox.left) / pageBox.width + offset)
        : Math.max(0.03, (lineLeft - pageBox.left) / pageBox.width - offset);
      const y = Math.min(0.98, Math.max(0.02, (lineMidY - pageBox.top) / pageBox.height));
      const bLeft = (Math.min(...connected.map((c) => c.rect.left)) - pageBox.left) / pageBox.width;
      const bRight = (Math.max(...connected.map((c) => c.rect.right)) - pageBox.left) / pageBox.width;
      const bTop = (Math.min(...connected.map((c) => c.rect.top)) - pageBox.top) / pageBox.height;
      const bBottom = (Math.max(...connected.map((c) => c.rect.bottom)) - pageBox.top) / pageBox.height;
      const bounds = {
        left: Math.min(bLeft, x - 0.07),
        right: Math.max(bRight, x + 0.07),
        top: bTop,
        bottom: bBottom,
      };
      const sortedItems = connected.map((c) => c.item).sort((a, b) => a - b);
      out.push({ key: `${bi}:${sortedItems[0]}`, x, y, startItem: sortedItems[0], endItem: sortedItems[sortedItems.length - 1], bounds });
    });
    return out;
  });

  private findParagraphAt(clientX: number, clientY: number, nearestFallback: boolean) {
    const markers = this.paragraphMarkers();
    if (!markers.length) return undefined;
    const box = this.host.nativeElement.querySelector('.box')?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return undefined;
    const nx = (clientX - box.left) / box.width;
    const ny = (clientY - box.top) / box.height;
    const hit = markers.find((m) =>
      nx >= m.bounds.left && nx <= m.bounds.right && ny >= m.bounds.top - 0.008 && ny <= m.bounds.bottom + 0.008,
    );
    if (hit || !nearestFallback) return hit;
    let best: (typeof markers)[number] | undefined;
    let bestDist = 0.12;
    for (const m of markers) {
      const d = ny < m.bounds.top ? m.bounds.top - ny : ny > m.bounds.bottom ? ny - m.bounds.bottom : 0;
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  protected onBoxPointerMove(e: PointerEvent): void {
    if (!this.paragraphSelect() || e.pointerType === 'touch') return;
    if ((e.buttons & 1) || this.selecting()) {
      if (this.activeParagraphKey() !== null) this.activeParagraphKey.set(null);
      return;
    }
    const next = this.findParagraphAt(e.clientX, e.clientY, false)?.key ?? null;
    if (this.activeParagraphKey() !== next) this.activeParagraphKey.set(next);
  }

  protected onBoxPointerLeave(e: PointerEvent): void {
    if (e.pointerType !== 'touch' && this.activeParagraphKey() !== null) this.activeParagraphKey.set(null);
  }

  protected onBoxPointerDown(e: PointerEvent): void {
    if (!this.paragraphSelect()) return;
    if ((e.target as Element | null)?.closest?.('.para-btn')) return;
    if (e.pointerType !== 'touch') {
      if (e.button === 0 && this.activeParagraphKey() !== null) this.activeParagraphKey.set(null);
      return;
    }
    const hit = this.findParagraphAt(e.clientX, e.clientY, true);
    if (hit && this.activeParagraphKey() !== hit.key) this.activeParagraphKey.set(hit.key);
  }

  protected selectParagraph(e: MouseEvent, m: { startItem: number; endItem: number }): void {
    e.stopPropagation();
    const layer = this.textLayer().nativeElement;
    const startSpan = layer.querySelector<HTMLElement>(`span[data-item="${m.startItem}"]`);
    const endSpan = layer.querySelector<HTMLElement>(`span[data-item="${m.endItem}"]`);
    const startNode = startSpan?.firstChild;
    const endNode = endSpan?.firstChild;
    if (!startNode || !endNode) return;
    const endLen = endNode instanceof Text ? endNode.length : (endSpan.textContent ?? '').length;
    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.setBaseAndExtent(startNode, 0, endNode, endLen);
    this.selection?.refreshNow();
  }

  /** Keep the measured lines for this render so editing a note does not remeasure every word. */
  private readonly noteTextLayout = computed(() => {
    this.zoomTick();
    if (this.laidOut()?.page !== this.page()) return undefined;
    const layer = this.textLayer().nativeElement;
    const page = layer.getBoundingClientRect();
    if (!page.width || !page.height) return undefined;
    const range = document.createRange();
    if (typeof range.getBoundingClientRect !== 'function') return undefined;
    const text: Rect[] = [];
    for (const span of layer.querySelectorAll<HTMLElement>('span[data-item]')) {
      if (!span.textContent?.trim()) continue;
      range.selectNodeContents(span);
      const box = range.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        text.push({ x: box.left - page.left, y: box.top - page.top, w: box.width, h: box.height });
      }
    }
    return { width: page.width, height: page.height, text };
  });

  private readonly safeCrop = computed(() => sanitizeCrop(this.crop()));
  protected readonly viewWidth = computed(() => this.fitWidthPx() * this.zoom());
  protected readonly fullWidth = computed(() => {
    const c = this.safeCrop();
    return this.viewWidth() / Math.max(0.4, 1 - c.left - c.right);
  });
  protected readonly fullHeight = computed(() => this.fullWidth() * this.ratio());
  protected readonly viewHeight = computed(() => {
    const c = this.safeCrop();
    return this.fullHeight() * Math.max(0.4, 1 - c.top - c.bottom);
  });
  protected readonly cropLeftPx = computed(() => this.fullWidth() * this.safeCrop().left);
  protected readonly cropTopPx = computed(() => this.fullHeight() * this.safeCrop().top);
  protected paraBtnLeft(xFrac: number): string {
    const c = this.safeCrop();
    if (c.left === 0 && c.right === 0) return `clamp(16px, ${xFrac * 100}%, 100% - 16px)`;
    const lo = Math.round(this.cropLeftPx() + 16);
    const hi = Math.max(lo, Math.round(this.cropLeftPx() + this.viewWidth() - 16));
    return `clamp(${lo}px, ${xFrac * 100}%, ${hi}px)`;
  }
  protected readonly filter = computed(() => FILTERS[this.theme()]);

  private controller: AbortController | undefined;
  private textController: AbortController | undefined;
  private hasText = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastPage: number | undefined;
  private lastOrderChoice: unknown = undefined;
  private pageWidthPt = 0;
  private generation = 0;
  private started = false;
  private readonly selectionListener = () => this.syncSelectionOverlay();

  constructor() {
    document.addEventListener('selectionchange', this.selectionListener);
    this.watchText();
    effect(() => {
      this.zoomTick();
      untracked(() => this.syncSelectionOverlay());
    });
    effect(() => {
      if (!this.paragraphSelect()) this.activeParagraphKey.set(null);
    });
    effect((onCleanup) => {
      const page = this.page();
      const renderer = this.renderer();
      this.links.set([]);
      if (!this.withText() || !this.interactive()) return;
      let current = true;
      onCleanup(() => { current = false; });
      void renderer.pageLinks?.(page).then((links) => {
        if (current) this.links.set(links);
      }, () => undefined);
    });
    // Re-render on every change of page, width or zoom. Page/direction changes rebuild the text layer; zoom-only changes rescale it in place.
    effect(() => {
      const page = this.page();
      const width = this.fullWidth();
      const renderer = this.renderer();
      // A new text direction choice changes the order of the text layer: draw it again.
      const orderChoice = renderer.orderChoice?.();
      untracked(() => {
        const pageChanged = page !== this.lastPage;
        const orderChanged = orderChoice !== this.lastOrderChoice;
        this.lastPage = page;
        this.lastOrderChoice = orderChoice;
        clearTimeout(this.timer);
        this.timer = undefined;
        // Abort now so a stale render never lands while the debounce waits.
        this.controller?.abort();
        this.controller = undefined;
        this.generation++;
        if (pageChanged || orderChanged || !this.started) {
          this.textController?.abort();
          this.textController = undefined;
          this.laidOut.set(null);
          if (this.selectionRects().length) this.selectionRects.set([]);
          this.textLayer().nativeElement.replaceChildren();
          this.hasText = false;
          if (pageChanged) {
            this.pageWidthPt = 0;
            this.activeParagraphKey.set(null);
          }
          void renderer.pageSize(page).then((s) => {
            if (this.page() === page) {
              this.pageWidthPt = s.widthPt;
              this.ratio.set(s.heightPt / s.widthPt);
            }
          }, () => undefined);
          this.start(renderer, page, width, true);
        } else {
          if (this.hasText && this.pageWidthPt > 0) {
            this.textLayer().nativeElement.style.setProperty('--total-scale-factor', String(width / this.pageWidthPt));
            this.zoomTick.update((v) => v + 1);
          }
          this.timer = setTimeout(() => this.start(renderer, page, width, false), ZOOM_DEBOUNCE_MS);
        }
      });
    });
  }

  private watchText(): void {
    // A change of the flag after the first paint adds or drops the text layer without redrawing the page.
    effect(() => {
      const want = this.withText();
      untracked(() => {
        if (!this.painted()) return;
        if (want) {
          if (!this.hasText) this.layText(this.renderer(), this.page(), this.fullWidth());
        } else {
          this.dropText();
        }
      });
    });
  }

  private layText(renderer: PageRenderer, page: number, width: number): void {
    this.textController?.abort();
    const controller = new AbortController();
    this.textController = controller;
    this.hasText = true;
    // The text layer is an extra: a failure here never fails the page, and a page without text just has none.
    void renderer.renderTextLayer(page, this.textLayer().nativeElement, width, controller.signal)
      .then(() => renderer.textItems(page))
      .then((items) => {
        if (!controller.signal.aborted) this.laidOut.set({ page, items });
      }, () => undefined);
  }

  private syncSelectionOverlay(): void {
    if (!this.withText() || !this.interactive() || this.areaTool()) {
      if (this.selectionRects().length) this.selectionRects.set([]);
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      if (this.selectionRects().length) this.selectionRects.set([]);
      return;
    }
    const layer = this.textLayer().nativeElement;
    const range = sel.getRangeAt(0);
    if (!layer.contains(range.startContainer) || !layer.contains(range.endContainer)) {
      if (this.selectionRects().length) this.selectionRects.set([]);
      return;
    }
    this.selectionRects.set(measureSelectionRange(layer, range));
  }

  private dropText(): void {
    this.textController?.abort();
    this.textController = undefined;
    this.laidOut.set(null);
    if (this.selectionRects().length) this.selectionRects.set([]);
    if (this.hasText) this.textLayer().nativeElement.replaceChildren();
    this.hasText = false;
    // The words are still read ahead (cheap, cached), so the page that becomes current gets its layer quickly.
    void this.renderer().textItems(this.page()).catch(() => undefined);
  }

  protected retry(): void {
    this.start(this.renderer(), this.page(), this.fullWidth(), !this.hasText);
  }

  private start(renderer: PageRenderer, page: number, width: number, rebuildText = true): void {
    this.controller?.abort();
    this.failed.set(false);
    if (width <= 0) return;
    this.started = true;
    const controller = new AbortController();
    this.controller = controller;
    const generation = ++this.generation;
    const canvas = this.canvas().nativeElement;
    if (!this.painted() && renderer.paintCached?.(page, canvas)) {
      if (canvas.width > 0 && canvas.height > 0) this.ratio.set(canvas.height / canvas.width);
      this.painted.set(true);
    }
    renderer.renderPage(page, canvas, width, controller.signal).then(
      () => {
        if (generation !== this.generation || controller.signal.aborted) return;
        this.painted.set(true);
        this.rendered.emit(page);
        if (this.withText()) {
          if (rebuildText || !this.hasText) this.layText(renderer, page, width);
        } else {
          this.dropText();
        }
      },
      (err: unknown) => {
        if (generation !== this.generation || controller.signal.aborted) return;
        if ((err as { name?: string } | null)?.name === 'AbortError') return;
        this.failed.set(true);
      },
    );
  }

  /**
   * The browser's own copy of a selection in the layer would run the words together (the layer has no span for a space), and
   * would hand over presentation-form letters as the PDF stores them. Copy what the selection toolbar copies instead: the quote.
   */
  protected onCopy(e: ClipboardEvent): void {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !e.clipboardData) return;
    const layer = this.textLayer().nativeElement;
    const range = sel.getRangeAt(0);
    if (!layer.contains(range.startContainer) && !layer.contains(range.endContainer)) return;
    const pending = this.selection?.pending();
    const text = pending && pending.page === this.page() ? pending.quote : selectedLayerText(layer, range);
    if (text === '') return;
    e.clipboardData.setData('text/plain', normalizeArabicForms(text));
    e.preventDefault();
  }

  protected onClick(e: MouseEvent): void {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString() !== '') return;
    const rect = this.host.nativeElement.querySelector('.box')!.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const hit = hitTest(this.drawnAnnotations(), this.page(), x, y);
    if (hit) {
      this.openAnnotation(hit);
    } else if ((e.target as Element | null)?.closest?.('[data-item]')) {
      // A tap on text selects the word under it (the selection toolbar then offers highlight/copy) instead of toggling the bars.
      selectWordAt(e.clientX, e.clientY);
    } else {
      this.pageTap.emit();
    }
  }

  protected openAnnotation(hit: Annotation): void {
    const annotation = this.annotations().find((a) => a.id === hit.id);
    if (annotation) this.annotationTap.emit(annotation);
  }

  protected async followLink(link: PdfLink): Promise<void> {
    const page = this.page();
    const renderer = this.renderer();
    try {
      const place = await renderer.linkPlace?.(link.destination);
      if (place && this.links().includes(link) && this.page() === page && this.renderer() === renderer) {
        this.linkJump.emit(place);
      }
    } catch (error) {
      console.warn('Could not open the PDF link', error);
    }
  }

  ngOnDestroy(): void {
    document.removeEventListener('selectionchange', this.selectionListener);
    clearTimeout(this.timer);
    this.controller?.abort();
    this.textController?.abort();
    const canvas = this.canvas().nativeElement;
    canvas.width = 0;
    canvas.height = 0;
  }
}
