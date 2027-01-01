import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { Book } from '../../core/models';
import { CoverCache } from '../../books/cover-cache';

const CLOTH_SLOTS = 6;

function clothSlot(book: Book): number {
  const seed = `${book.title}|${book.author}|${book.id}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return (Math.abs(hash) % CLOTH_SLOTS) + 1;
}

/**
 * A book cover: the real cover image inside a tactile book spine frame when present (unless overridden),
 * or an editorial cloth/paper default cover generated deterministically offline from the book's metadata.
 */
@Component({
  selector: 'iqra-book-cover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showImage(); as src) {
      <span class="book-frame" [class.compact]="compact()">
        <img class="img" [src]="src" alt="" />
      </span>
    } @else {
      <span class="book-frame placeholder" [class.compact]="compact()" [attr.data-cloth]="cloth()">
        @if (!compact()) {
          <span class="inner-border" aria-hidden="true"></span>
          <span class="ornament" aria-hidden="true">✦</span>
        }
        <span class="ed-title" dir="auto">{{ book().title }}</span>
        @if (!compact() && book().author) {
          <span class="ed-author" dir="auto">{{ book().author }}</span>
        }
      </span>
    }
  `,
  styles: `
    :host { display: block; position: relative; }
    .book-frame {
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: var(--book-cover-ratio, 2 / 3);
      border-radius: 3px 6px 6px 3px;
      overflow: hidden;
      border: 1px solid color-mix(in srgb, var(--fg) 11%, transparent);
      box-shadow: var(--shadow-book, 0 4px 12px color-mix(in srgb, var(--fg) 12%, transparent), 0 1px 2px color-mix(in srgb, var(--fg) 8%, transparent));
      transition: transform 260ms var(--ease-out), box-shadow 260ms var(--ease-out);
    }
    :host-context([dir='rtl']) .book-frame { border-radius: 6px 3px 3px 6px; }
    .book-frame.compact {
      border-radius: 2px 4px 4px 2px;
      box-shadow: 0 2px 6px color-mix(in srgb, var(--fg) 11%, transparent);
    }
    :host-context([dir='rtl']) .book-frame.compact { border-radius: 4px 2px 2px 4px; }

    /* Tactile spine crease on both real covers and editorial fallbacks. */
    .book-frame::after {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      width: 7px;
      pointer-events: none;
      background: linear-gradient(to right, rgba(0, 0, 0, .14), rgba(255, 255, 255, .14) 32%, rgba(0, 0, 0, .06) 62%, transparent);
    }
    :host-context([dir='rtl']) .book-frame::after {
      background: linear-gradient(to left, rgba(0, 0, 0, .14), rgba(255, 255, 255, .14) 32%, rgba(0, 0, 0, .06) 62%, transparent);
    }
    .compact.book-frame::after { width: 3px; opacity: 0.65; }

    .img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      background: var(--surface-2);
    }

    /* v1 Editorial Default Cover (offline cloth-bound book look). */
    .placeholder {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 13px 12px 12px 14px;
      color: oklch(0.97 0.012 85);
      background: var(--cloth-bg, linear-gradient(148deg, oklch(0.38 0.075 156), oklch(0.26 0.055 162)));
    }
    :host-context([dir='rtl']) .placeholder { padding: 13px 14px 12px 12px; }
    .placeholder.compact { padding: 4px 5px; justify-content: flex-start; }

    .placeholder[data-cloth='1'] { --cloth-bg: linear-gradient(150deg, oklch(0.39 0.078 156), oklch(0.25 0.058 164)); }
    .placeholder[data-cloth='2'] { --cloth-bg: linear-gradient(150deg, oklch(0.37 0.076 184), oklch(0.24 0.055 192)); }
    .placeholder[data-cloth='3'] { --cloth-bg: linear-gradient(150deg, oklch(0.45 0.11 42), oklch(0.30 0.08 34)); }
    .placeholder[data-cloth='4'] { --cloth-bg: linear-gradient(150deg, oklch(0.38 0.09 18), oklch(0.25 0.065 14)); }
    .placeholder[data-cloth='5'] { --cloth-bg: linear-gradient(150deg, oklch(0.36 0.065 248), oklch(0.24 0.05 256)); }
    .placeholder[data-cloth='6'] { --cloth-bg: linear-gradient(150deg, oklch(0.47 0.095 72), oklch(0.33 0.07 64)); }

    .inner-border {
      position: absolute;
      inset: 6px;
      inset-inline-start: 10px;
      border: 1px solid oklch(0.97 0.015 85 / 0.28);
      border-radius: 5px;
      pointer-events: none;
    }
    .ornament {
      position: relative;
      align-self: flex-end;
      font-size: 10px;
      line-height: 1;
      opacity: .72;
      color: oklch(0.88 0.09 82);
    }
    .ed-title {
      position: relative;
      margin-block: auto;
      font-family: var(--book);
      font-size: clamp(11px, 1.3vw, 14px);
      font-weight: 700;
      line-height: 1.28;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    .ed-title:dir(rtl) { font-family: var(--ar); font-size: clamp(12px, 1.4vw, 15px); }
    .compact .ed-title { font-size: 8px; -webkit-line-clamp: 3; }

    .ed-author {
      position: relative;
      padding-top: 5px;
      border-top: 1px solid oklch(0.97 0.015 85 / 0.24);
      font-size: 10px;
      font-weight: 500;
      opacity: .84;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class BookCoverComponent {
  readonly book = input.required<Book>();
  readonly compact = input(false);
  private readonly covers = inject(CoverCache);
  protected readonly url = computed(() => this.covers.get(this.book())());
  protected readonly showImage = computed(() => (this.book().useDefaultCover ? null : this.url()));
  protected readonly cloth = computed(() => clothSlot(this.book()));
}
