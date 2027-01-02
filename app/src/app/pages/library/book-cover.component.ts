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
        <span class="spine-band" aria-hidden="true"></span>
        @if (!compact()) {
          <span class="inner-border" aria-hidden="true"></span>
          <span class="crest" aria-hidden="true"><i class="crest-line"></i><i class="crest-gem"></i><i class="crest-line"></i></span>
        }
        <span class="ed-title" dir="auto">{{ book().title }}</span>
        @if (!compact()) {
          @if (book().author) {
            <span class="ed-author" dir="auto">{{ book().author }}</span>
          } @else {
            <span class="ed-meta" dir="ltr">{{ formatBadge() }}</span>
          }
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

    /* Refined archival cloth-bound default cover (100% offline CSS/HTML). */
    .placeholder {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 12% 11% 11% 18%;
      color: oklch(0.96 0.014 86);
      background:
        radial-gradient(ellipse at 72% 18%, oklch(1 0 0 / 0.11), transparent 62%),
        var(--cloth-bg, linear-gradient(158deg, oklch(0.35 0.068 156), oklch(0.22 0.048 164)));
    }
    :host-context([dir='rtl']) .placeholder { padding: 12% 18% 11% 11%; }
    .placeholder.compact { padding: 9% 9% 9% 16%; justify-content: center; }
    :host-context([dir='rtl']) .placeholder.compact { padding: 9% 16% 9% 9%; }

    .placeholder[data-cloth='1'] { --cloth-bg: linear-gradient(158deg, oklch(0.35 0.064 156), oklch(0.21 0.045 164)); --cloth-foil: oklch(0.84 0.088 82); }
    .placeholder[data-cloth='2'] { --cloth-bg: linear-gradient(158deg, oklch(0.33 0.066 190), oklch(0.20 0.046 198)); --cloth-foil: oklch(0.85 0.075 84); }
    .placeholder[data-cloth='3'] { --cloth-bg: linear-gradient(158deg, oklch(0.42 0.095 40), oklch(0.26 0.070 32)); --cloth-foil: oklch(0.90 0.065 80); }
    .placeholder[data-cloth='4'] { --cloth-bg: linear-gradient(158deg, oklch(0.34 0.082 18), oklch(0.21 0.056 14)); --cloth-foil: oklch(0.86 0.080 78); }
    .placeholder[data-cloth='5'] { --cloth-bg: linear-gradient(158deg, oklch(0.33 0.058 250), oklch(0.19 0.044 258)); --cloth-foil: oklch(0.85 0.072 82); }
    .placeholder[data-cloth='6'] { --cloth-bg: linear-gradient(158deg, oklch(0.43 0.080 74), oklch(0.28 0.060 66)); --cloth-foil: oklch(0.94 0.042 86); }

    .spine-band {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      width: 11%;
      background: linear-gradient(90deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0.14) 72%, rgba(255, 255, 255, 0.12) 100%);
      border-inline-end: 1px solid color-mix(in srgb, var(--cloth-foil, #d9c292) 38%, transparent);
      pointer-events: none;
    }
    :host-context([dir='rtl']) .spine-band {
      background: linear-gradient(270deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0.14) 72%, rgba(255, 255, 255, 0.12) 100%);
    }

    .inner-border {
      position: absolute;
      inset: 7px 7px 7px 14%;
      border: 1px solid color-mix(in srgb, var(--cloth-foil, #d9c292) 34%, transparent);
      border-radius: 3px;
      pointer-events: none;
    }
    :host-context([dir='rtl']) .inner-border { inset: 7px 14% 7px 7px; }
    .crest {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin-top: 2px;
      opacity: 0.85;
    }
    .crest-line { flex: 1; max-width: 24px; height: 1px; background: color-mix(in srgb, var(--cloth-foil, #d9c292) 55%, transparent); }
    .crest-gem { width: 5px; height: 5px; transform: rotate(45deg); background: var(--cloth-foil, #d9c292); border-radius: 0.5px; }

    .ed-title {
      position: relative;
      margin-block: auto;
      font-family: var(--book);
      font-size: clamp(11px, 1.15vw, 13.5px);
      font-weight: 700;
      line-height: 1.32;
      text-align: center;
      text-wrap: balance;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
      overflow: hidden;
      overflow-wrap: break-word;
      word-break: normal;
      hyphens: auto;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.24);
    }
    .ed-title:dir(rtl) { font-family: var(--ar); font-size: clamp(11.5px, 1.25vw, 14.5px); line-height: 1.38; }
    .compact .ed-title { font-size: 8px; line-height: 1.25; -webkit-line-clamp: 3; }

    .ed-author, .ed-meta {
      position: relative;
      padding-top: 6px;
      border-top: 1px solid color-mix(in srgb, var(--cloth-foil, #d9c292) 28%, transparent);
      font-size: 9.5px;
      font-weight: 500;
      text-align: center;
      letter-spacing: 0.02em;
      color: color-mix(in srgb, var(--cloth-foil, #d9c292) 60%, oklch(0.97 0.01 86));
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ed-meta { letter-spacing: 0.14em; font-size: 8.5px; font-weight: 600; opacity: 0.78; }
  `,
})
export class BookCoverComponent {
  readonly book = input.required<Book>();
  readonly compact = input(false);
  private readonly covers = inject(CoverCache);
  protected readonly url = computed(() => this.covers.get(this.book())());
  protected readonly showImage = computed(() => (this.book().useDefaultCover ? null : this.url()));
  protected readonly cloth = computed(() => clothSlot(this.book()));
  protected readonly formatBadge = computed(() => (this.book().format === 'epub' ? 'EPUB' : 'PDF'));
}
