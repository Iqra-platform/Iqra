import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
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
import { hasDetail, occurrenceOf, quoteOf } from '../annotations/anchor';
import { icon } from '../ui/icons';
import type { Annotation } from '../core/models';
import { translate } from '../core/app-language';
import { COPY } from '../ui/copy';
import { isReaderKeyIgnored } from './keys';
import type { PageTheme } from './page-view.component';
import type { PageRenderer } from './pdf-session';
import { splitPageRuns, type RunMark } from './reflow-highlights';
import { REFLOW_NAVIGATION_STYLES } from './reflow-navigation';
import { SelectionService } from './selection.service';
import { buildReflow, hasSelectableText, isArabicParagraph, type Paragraph, type TextItem } from './text';

const BASE_FONT_PX = 17;

type State = { kind: 'loading' } | { kind: 'failed' } | { kind: 'empty' } | { kind: 'text'; paragraphs: Paragraph[]; items: TextItem[] };

const THEME_VARS: Record<PageTheme, { paper: string; ink: string }> = {
  paper: { paper: 'var(--paper-light)', ink: 'var(--ink-light)' },
  sepia: { paper: 'var(--paper-sepia)', ink: 'var(--ink-sepia)' },
  night: { paper: 'var(--paper-night)', ink: 'var(--ink-night)' },
};

@Component({
  selector: 'iqra-reflow-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #scroll
      class="scroll"
      [class.para-select-on]="paragraphSelect()"
      [class.selecting]="selecting() || mouseDragging()"
      [style.background]="colors().paper"
      [style.color]="colors().ink"
      (pointerdown)="onScrollPointerDown($event)"
      (click)="clicked($event)"
    >
      @let kind = state().kind;
      @let canTurn = kind === 'text' || kind === 'empty';
      @if (canTurn && hasPrev()) {
        <button type="button" class="nav prev" (click)="pageChange.emit(page() - 1)">{{ copy.prevPage }}</button>
      }
      @switch (kind) {
        @case ('text') {
          <article class="reflow-article" [attr.data-page]="page()" [style.font-size.px]="fontPx()">
            @for (p of rendered(); track $index; let pi = $index) {
              <div class="para-row" [class.active]="activeParaIndex() === pi" [attr.dir]="p.rtl ? 'rtl' : 'ltr'"
                (pointerdown)="onRowPointerDown($event, pi)">
                @if (paragraphSelect() && p.selectable) {
                  <button
                    type="button"
                    class="para-btn"
                    [attr.aria-label]="selectParaLabel"
                    [innerHTML]="highlighterIcon"
                    (pointerdown)="$event.stopPropagation()"
                    (click)="selectParagraph($event, pi)"
                  ></button>
                }
                <p [attr.dir]="p.rtl ? 'rtl' : 'ltr'" [attr.lang]="p.rtl ? 'ar' : null">
                  @for (r of p.runs; track $index) {
                    @if (r.annotationId) {
                      <mark
                        [attr.data-id]="r.annotationId"
                        [class]="r.color ? 'hl-' + r.color : ''"
                        [class.underline]="!!r.underline"
                        [class.flash]="r.annotationId === flashId()"
                      >{{ r.text }}</mark>@if (r.dot) {
                        <button type="button" class="note-marker" [attr.aria-label]="openNoteLabel" [innerHTML]="noteIcon"
                          [attr.data-note-preview]="noteFor(r.annotationId)?.body || null"
                          (click)="openNote(r.annotationId)"></button>
                      }
                    } @else {{{ r.text }}}
                  }
                </p>
              </div>
            }
          </article>
        }
        @case ('empty') {
          <div class="message">
            <p>{{ copy.noText }}</p>
            <button type="button" class="nav" (click)="showPage.emit()">{{ copy.showPage }}</button>
          </div>
        }
        @case ('failed') {
          <div class="message" role="alert">
            <p>{{ copy.pageFailed }}</p>
          </div>
        }
      }
      @if (canTurn && hasNext()) {
        <button type="button" class="nav next" (click)="pageChange.emit(page() + 1)">{{ copy.nextPage }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; }
    .scroll { width: 100%; height: 100%; overflow-y: auto; padding: 24px 16px 32px; box-sizing: border-box; }
    .scroll.para-select-on { padding-inline: 44px 16px; }
    article { max-width: 560px; margin: 0 auto; font-family: var(--book); line-height: 1.7; }
    .para-row { position: relative; }
    .scroll.para-select-on .para-row { margin-inline-start: -42px; padding-inline-start: 42px; }
    article p { margin: 0 0 1em; }
    .para-btn {
      position: absolute; top: 0.1em; inset-inline-start: 4px; width: 26px; height: 26px; padding: 0;
      border: 1px solid var(--line); border-radius: 50%; display: grid; place-items: center;
      background: color-mix(in srgb, var(--paper) 92%, var(--surface)); color: var(--accent);
      box-shadow: 0 1px 4px rgb(0 0 0 / .1); cursor: pointer;
      opacity: 0; pointer-events: none; user-select: none; -webkit-user-select: none;
      transition: opacity 150ms, background-color 150ms;
    }
    .para-row:hover .para-btn, .para-row:focus-within .para-btn, .para-row.active .para-btn { opacity: .88; pointer-events: auto; }
    .para-btn:hover { opacity: 1; background: var(--accent-soft); }
    .para-btn:focus-visible { opacity: 1; pointer-events: auto; outline: 2px solid var(--accent); outline-offset: -2px; }
    .scroll.selecting .para-btn { opacity: 0 !important; pointer-events: none !important; }
    mark { background: transparent; color: inherit; border-radius: 2px; cursor: pointer; }
    mark.hl-yellow { background: var(--hl-yellow); }
    mark.hl-green { background: var(--hl-green); }
    mark.hl-blue { background: var(--hl-blue); }
    mark.hl-pink { background: var(--hl-pink); }
    mark.underline { text-decoration: underline; text-decoration-color: var(--accent); text-decoration-thickness: .075em; text-underline-offset: .22em; text-decoration-skip-ink: auto; }
    .note-marker { display: inline-grid; place-items: center; width: 24px; height: 24px; vertical-align: middle;
      padding: 0; border: 0; border-radius: 6px; background: none; color: var(--accent); cursor: pointer; }
    .note-marker:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    mark.flash { animation: flash 900ms ease-out; }
    @keyframes flash { 0%, 60% { outline: 2px solid var(--accent); outline-offset: 1px; } 100% { outline: 2px solid transparent; } }
    @media (prefers-reduced-motion: reduce) { mark.flash { animation: none; outline: 2px solid var(--accent); } }
    .message { max-width: 560px; margin: 48px auto 0; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 16px; }
    .message p { margin: 0; opacity: 0.8; }
    ${REFLOW_NAVIGATION_STYLES}
    .nav.prev, .nav.next { width: min(12rem, 100%); }
  `,
})
export class ReflowViewComponent implements OnDestroy {
  protected readonly openNoteLabel = translate('Open note', 'فتح الملاحظة');
  protected readonly selectParaLabel = translate('Select paragraph', 'تحديد الفقرة');
  readonly renderer = input.required<PageRenderer>();
  readonly page = input.required<number>();
  readonly zoom = input<number>(1);
  readonly rtl = input<boolean>(false);
  /** The reader chose a direction for the book (rtl input is then that choice, not a guess). */
  readonly forced = input<boolean>(false);
  readonly paragraphSelect = input(false);
  readonly theme = input<PageTheme>('paper');
  readonly pageChange = output<number>();
  readonly showPage = output<void>();
  readonly tap = output<void>();
  /** The book's annotations; those of this page that carry text are drawn as marks. */
  readonly annotations = input<Annotation[]>([]);
  readonly flashId = input<string | null>(null);
  readonly annotationTap = output<Annotation>();

  protected readonly copy = COPY.reader;
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly noteIcon = this.sanitizer.bypassSecurityTrustHtml(icon('note', 12));
  protected readonly highlighterIcon = this.sanitizer.bypassSecurityTrustHtml(icon('highlighter', 14));
  protected readonly activeParaIndex = signal<number | null>(null);
  protected readonly mouseDragging = signal(false);
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  private readonly selection = inject(SelectionService, { optional: true });
  protected readonly selecting = computed(() => !!this.selection?.active());
  private readonly endMouseDrag = () => {
    if (this.mouseDragging()) this.mouseDragging.set(false);
  };

  protected readonly state = signal<State>({ kind: 'loading' });
  protected readonly paragraphs = computed(() => {
    const s = this.state();
    return s.kind === 'text' ? s.paragraphs : [];
  });
  private readonly pageAnnotations = computed(() =>
    this.annotations().filter((a) => (a.type === 'highlight' || a.type === 'note') && a.text?.page === this.page()),
  );
  protected readonly rendered = computed(() => {
    const s = this.state();
    const items = s.kind === 'text' ? s.items : [];
    const marks: RunMark[] = this.pageAnnotations().map((a) => {
      // Where the annotated text sits among the page's occurrences of it, so repeated text is drawn on the right one.
      const anchor = a.text!;
      const quote = isArabicParagraph(anchor.quote) ? quoteOf(items, anchor.start, anchor.end) || anchor.quote : anchor.quote;
      const where = occurrenceOf(items, quote, anchor.start);
      return {
        id: a.id,
        quote,
        color: a.type === 'highlight' ? a.color : undefined,
        underline: a.type === 'note',
        hasDetail: hasDetail(a),
        ...(where ? { nth: where.nth, wordStart: where.wordStart, wordEnd: where.wordEnd } : {}),
      };
    });
    const paragraphs = this.paragraphs();
    const runs = splitPageRuns(
      paragraphs.map((p) => p.text),
      marks,
    );
    return paragraphs.map((p, i) => ({ rtl: p.rtl, selectable: p.text.trim().length >= 12, runs: runs[i] }));
  });
  protected readonly colors = computed(() => THEME_VARS[this.theme()]);
  protected readonly fontPx = computed(() => Math.round(BASE_FONT_PX * this.zoom() * 100) / 100);
  protected readonly hasPrev = computed(() => this.page() > 1);
  protected readonly hasNext = computed(() => this.page() < this.renderer().numPages);

  private generation = 0;

  constructor() {
    document.addEventListener('pointerup', this.endMouseDrag);
    document.addEventListener('pointercancel', this.endMouseDrag);
    window.addEventListener('blur', this.endMouseDrag);
    effect(() => {
      const renderer = this.renderer();
      const page = this.page();
      const rtl = this.rtl();
      const forced = this.forced();
      const generation = ++this.generation;
      untracked(() => {
        this.activeParaIndex.set(null);
        this.state.set({ kind: 'loading' });
        const el = this.scroll().nativeElement;
        el.scrollTop = 0;
        renderer.textItems(page).then(
          (items) => {
            if (generation !== this.generation) return;
            this.state.set(
              hasSelectableText(items) ? { kind: 'text', paragraphs: buildReflow(items, { rtl, forced }), items } : { kind: 'empty' },
            );
            el.scrollTop = 0;
          },
          () => {
            if (generation === this.generation) this.state.set({ kind: 'failed' });
          },
        );
      });
    });
  }

  protected onScrollPointerDown(e: PointerEvent): void {
    if (e.pointerType !== 'touch' && e.button === 0 && !(e.target as Element | null)?.closest?.('.para-btn')) {
      this.mouseDragging.set(true);
    }
  }

  protected onRowPointerDown(e: PointerEvent, index: number): void {
    if (this.paragraphSelect() && e.pointerType === 'touch') this.activeParaIndex.set(index);
  }

  ngOnDestroy(): void {
    document.removeEventListener('pointerup', this.endMouseDrag);
    document.removeEventListener('pointercancel', this.endMouseDrag);
    window.removeEventListener('blur', this.endMouseDrag);
  }

  protected selectParagraph(e: MouseEvent, index: number): void {
    e.stopPropagation();
    const para = this.scroll().nativeElement.querySelectorAll<HTMLElement>('article p')[index];
    if (!para) return;
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(para);
    sel.removeAllRanges();
    sel.addRange(range);
    this.selection?.refreshNow();
  }

  protected clicked(e: MouseEvent): void {
    if ((e.target as Element | null)?.closest?.('button')) return;
    if (typeof getSelection === 'function' && (getSelection()?.toString() ?? '') !== '') return;
    const id = (e.target as Element | null)?.closest?.<HTMLElement>('mark[data-id]')?.dataset['id'];
    const hit = id ? this.pageAnnotations().find((a) => a.id === id) : undefined;
    if (hit) {
      this.annotationTap.emit(hit);
      return;
    }
    this.tap.emit();
  }

  protected openNote(id: string): void {
    const note = this.noteFor(id);
    if (note) this.annotationTap.emit(note);
  }

  protected noteFor(id: string): Annotation | undefined {
    return this.pageAnnotations().find((a) => a.id === id);
  }

  /** Left/right arrows turn the page, mirrored for rtl books. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if (isReaderKeyIgnored(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = this.rtl() ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
    if (next ? this.hasNext() : this.hasPrev()) {
      this.pageChange.emit(this.page() + (next ? 1 : -1));
      e.preventDefault();
    }
  }
}
