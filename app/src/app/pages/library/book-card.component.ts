import { translate } from '../../core/app-language';
import { Component, inject, input } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { FilesService } from '../../books/files.service';
import { BookDetailsService } from '../../books/details/book-details.service';
import { statusLine } from '../../books/library/library-query';
import type { Book } from '../../core/models';
import { bookProgressPercent } from '../../progress/book-progress';
import { COPY } from '../../ui/copy';
import { icon } from '../../ui/icons';
import { BookCoverComponent } from './book-cover.component';

/** What a card needs to know about its book. Built by the library page. */
export interface BookView {
  book: Book;
  /** 0..1 */
  progress: number;
  downloaded: boolean;
  /** Upload fraction 0..1 while this book's PDF is going to Drive, otherwise null. */
  uploading: number | null;
  /** The book's first live category and its palette slot (1 to 8, as on Stats), or null when it has none. */
  category: { name: string; hue: number } | null;
}

/** The status line under a title. A book uploaded on another device has no local file to read yet. */
export function bookLine(book: Book, progress: number, downloaded: boolean): string {
  if (!downloaded && book.driveFileId === '') return COPY.library.uploadingElsewhere;
  return statusLine(book, progress);
}

const LONG_PRESS_MS = 480;
const LONG_PRESS_SLOP_PX = 8;
const RING_RADIUS = 8;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * A book in the grid. Tap opens it. A long press or a right-click opens its actions.
 * A long press that opened the actions does not also open the book on release.
 */
@Component({
  selector: 'iqra-book-card',
  imports: [BookCoverComponent],
  template: `
    <div class="tile">
      <button
        type="button"
        class="book"
        (click)="onClick($event)"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="cancelPress()"
        (pointerleave)="cancelPress()"
        (pointercancel)="cancelPress()"
        (contextmenu)="onContextMenu($event)"
      >
        <span class="cover">
          <iqra-book-cover [book]="view().book" />
          @if (view().uploading !== null) {
            <svg class="ring" width="22" height="22" viewBox="0 0 22 22" role="img" [attr.aria-label]="uploadLabel()">
              <circle class="ring-track" cx="11" cy="11" r="8" />
              <circle
                class="ring-arc"
                cx="11"
                cy="11"
                r="8"
                [attr.stroke-dasharray]="ringLength"
                [attr.stroke-dashoffset]="ringOffset()"
              />
            </svg>
          } @else if (!view().downloaded) {
            <span class="cloud" role="img" [attr.aria-label]="notDownloaded" [innerHTML]="cloudIcon"></span>
          }
          @if (pageCountLabel(); as pages) {
            <span class="cover-pages" data-testid="cover-pages">{{ pages }}</span>
          }
        </span>
        <span class="bt" dir="auto" [title]="view().book.title">{{ view().book.title }}</span>
        <span class="metadata">
          <span class="cat">
            @if (view().category; as cat) {
              <i class="dot" aria-hidden="true" [style.background]="'var(--cat-' + cat.hue + ')'"></i>
              <span class="cn" dir="auto">{{ cat.name }}</span>
            } @else {
              <span class="cn">{{ translate('Uncategorized', 'غير مصنّف') }}</span>
            }
          </span>
          <span class="bs">{{ shortStatus() }}</span>
        </span>
        @if (showBar()) {
          <span class="bar" aria-hidden="true"><i [style.width.%]="barPercent()"></i></span>
        }
      </button>
      <div class="cover-actions">
        <button type="button" class="details" aria-haspopup="dialog" [attr.aria-label]="bookActionsFor(view().book.title)"
        aria-haspopup="dialog" (click)="openDetails()" [innerHTML]="moreIcon"></button>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .book {
      display: block;
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      text-align: start;
      -webkit-touch-callout: none;
      user-select: none;
    }
    .tile { --book-cover-ratio: 2 / 3; position: relative; display: grid; grid-template-columns: minmax(0, 1fr); }
    .book { grid-column: 1; grid-row: 1; }
    .cover-actions { grid-column: 1; grid-row: 1; align-self: start; aspect-ratio: var(--book-cover-ratio); position: relative; pointer-events: none; }
    .details {
      position: absolute; inset-block-end: 0; inset-inline-end: 0;
      display: grid; place-items: center; width: 44px; height: 44px; padding: 0;
      color: var(--fg); background: transparent; border: 0; border-radius: 50%; pointer-events: auto;
    }
    .details::before { content: ''; position: absolute; inset: 11px; border-radius: inherit; }
    .details::before, .cloud, .ring {
      background: var(--surface);
      box-shadow: 0 1px 3px color-mix(in srgb, var(--fg) 25%, transparent);
    }
    .details ::ng-deep svg { position: relative; }
    .details:hover::before, .details:focus-visible::before { background: var(--surface-2); }
    .metadata {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-top: 4px;
      min-width: 0;
    }
    .book:focus-visible { border-radius: 8px; }
    .cover-pages {
      position: absolute;
      inset-block-end: 6px;
      inset-inline-start: 6px;
      padding: 2px 7px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--tool-bg) 86%, transparent);
      color: var(--tool-fg);
      font-size: 11px;
      font-weight: 600;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
      transition: opacity 150ms var(--ease-out);
      z-index: 3;
    }
    .tile:hover .cover-pages,
    .tile:focus-within .cover-pages { opacity: 1; }
    /* Wide web: the cover fills the card, and the details button shows on hover or focus (always on touch). */
    :host-context([data-wide-web]) .bt { margin-top: 8px; font-size: 13px; }
    :host-context([data-wide-web]) .cat, :host-context([data-wide-web]) .bs { font-size: 11.5px; }
    @media (hover: hover) {
      :host-context([data-wide-web]) .details { opacity: 0; transition: opacity 140ms var(--ease-out); }
      :host-context([data-wide-web]) .tile:hover .details,
      :host-context([data-wide-web]) .tile:focus-within .details { opacity: 1; }
      .tile:hover .cover ::ng-deep .book-frame {
        transform: perspective(680px) rotateY(4deg) translateY(-3px);
      }
      :host-context([dir='rtl']) .tile:hover .cover ::ng-deep .book-frame {
        transform: perspective(680px) rotateY(-4deg) translateY(-3px);
      }
    }
    .cover { position: relative; display: block; }
    .cloud, .ring {
      position: absolute;
      top: 6px;
      inset-inline-end: 6px;
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      color: var(--fg);
    }
    .ring { transform: rotate(-90deg); }
    .ring circle { fill: none; stroke-width: 3; }
    .ring-track { stroke: var(--line); }
    .ring-arc { stroke: var(--accent); stroke-linecap: round; transition: stroke-dashoffset 200ms linear; }
    .bt {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      margin-top: 6px;
      overflow: hidden;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.35;
      min-height: calc(1.35em * 2);
    }
    .bt:dir(rtl) { font-family: var(--ar); }
    .bs {
      flex: none;
      color: var(--muted);
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .cat { display: inline-flex; align-items: center; gap: 5px; min-width: 0; color: var(--muted); font-size: 11.5px; }
    .dot { flex: none; width: 7px; height: 7px; border-radius: 50%; }
    .cn { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }
    .bar {
      display: block;
      height: 3.5px;
      margin-top: 6px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--surface-2);
    }
    .bar i { display: block; height: 100%; background: var(--accent); }
  `,
})
export class BookCardComponent {
  protected readonly translate = translate;
  readonly view = input.required<BookView>();

  private readonly files = inject(FilesService);
  private readonly details = inject(BookDetailsService);
  protected readonly bookActionsFor = COPY.details.actionsFor;
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly cloudIcon: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(icon('cloud', 14));
  protected readonly moreIcon = this.sanitizer.bypassSecurityTrustHtml(icon('more', 14));
  protected readonly notDownloaded = COPY.library.notDownloaded;

  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  private pressOrigin: { x: number; y: number } | null = null;
  /** Set when a long press opened the details, so the release does not also open the book. */
  private suppressClick = false;

  protected shortStatus(): string {
    const v = this.view();
    if (!v.downloaded && v.book.driveFileId === '') return COPY.library.uploadingElsewhere;
    if (v.book.status === 'reading' || v.book.status === 'paused') return `${bookProgressPercent(v.progress)}%`;
    return statusLine(v.book, v.progress);
  }

  protected pageCountLabel(): string | null {
    const v = this.view();
    const b = v.book;
    if (b.format === 'epub' || b.pageCount <= 0) return null;
    if (b.status !== 'reading' && b.status !== 'paused') return null;
    const p = Math.min(
      b.pageCount,
      Math.max(0, Math.round(b.progressMode === 'marked' ? v.progress * b.pageCount : b.lastPageReached || v.progress * b.pageCount)),
    );
    return translate(`p. ${p}/${b.pageCount}`, `ص. ${p}/${b.pageCount}`);
  }

  protected showBar(): boolean {
    const status = this.view().book.status;
    return status === 'reading' || status === 'paused';
  }

  protected barPercent(): number {
    return Math.max(2, bookProgressPercent(this.view().progress));
  }

  protected uploadLabel(): string {
    return COPY.import.uploading(Math.round((this.view().uploading ?? 0) * 100));
  }

  protected readonly ringLength = RING_LENGTH;

  protected ringOffset(): number {
    return RING_LENGTH * (1 - (this.view().uploading ?? 0));
  }

  protected openDetails(): void {
    this.details.open(this.view().book.id);
  }

  protected onClick(e: MouseEvent): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      // A pointer click right after a long press is the release. A keyboard click (detail 0) is a real tap.
      if (e.detail !== 0) return;
    }
    this.files.openBook(this.view().book);
  }

  protected onPointerDown(e: PointerEvent): void {
    this.suppressClick = false;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.cancelPress();
    this.pressOrigin = { x: e.clientX, y: e.clientY };
    const id = this.view().book.id;
    this.pressTimer = setTimeout(() => {
      this.pressTimer = undefined;
      this.pressOrigin = null;
      this.suppressClick = true;
      this.details.open(id);
    }, LONG_PRESS_MS);
  }

  protected onPointerMove(e: PointerEvent): void {
    if (!this.pressOrigin) return;
    const dx = e.clientX - this.pressOrigin.x;
    const dy = e.clientY - this.pressOrigin.y;
    if (Math.hypot(dx, dy) > LONG_PRESS_SLOP_PX) this.cancelPress();
  }

  /**
   * Right-click, or the context menu that Android sends after a long press. A long press has
   * already opened the details, so the menu event only has to be swallowed.
   */
  protected onContextMenu(e: Event): void {
    e.preventDefault();
    const alreadyOpen = this.suppressClick;
    this.cancelPress();
    if (alreadyOpen) return;
    this.suppressClick = true;
    this.details.open(this.view().book.id);
  }

  protected cancelPress(): void {
    if (this.pressTimer !== undefined) clearTimeout(this.pressTimer);
    this.pressTimer = undefined;
    this.pressOrigin = null;
  }
}
