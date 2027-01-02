import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { Book } from '../../core/models';
import { CoverCache } from '../../books/cover-cache';

const PALETTE_SLOTS = 6;

function coverSlot(book: Book): number {
  const seed = `${book.title}|${book.author}|${book.id}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return (Math.abs(hash) % PALETTE_SLOTS) + 1;
}

/**
 * A book cover: the real cover image inside a tactile book spine frame when present (unless overridden),
 * or a contemporary duo-tone editorial paper cover generated deterministically offline from metadata.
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
      <span class="book-frame placeholder" [class.compact]="compact()" [attr.data-cloth]="slot()">
        <span class="top-bar" aria-hidden="true"></span>
        <span class="top-paper">
          @if (!compact()) {
            <span class="ed-fmt" dir="ltr">{{ formatBadge() }}</span>
          }
          <span class="ed-title" dir="auto">{{ book().title }}</span>
        </span>
        <span class="lower-band">
          @if (!compact()) {
            @if (book().author) {
              <span class="ed-author" dir="auto">{{ book().author }}</span>
            } @else {
              <span class="ed-meta" dir="ltr">{{ formatBadge() }}</span>
            }
          }
        </span>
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
      border: 1px solid color-mix(in srgb, var(--fg) 12%, transparent);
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
      background: linear-gradient(to right, rgba(0, 0, 0, .14), rgba(255, 255, 255, .20) 34%, rgba(0, 0, 0, .05) 66%, transparent);
    }
    :host-context([dir='rtl']) .book-frame::after {
      background: linear-gradient(to left, rgba(0, 0, 0, .14), rgba(255, 255, 255, .20) 34%, rgba(0, 0, 0, .05) 66%, transparent);
    }
    .compact.book-frame::after { width: 3px; opacity: 0.65; }

    .img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      background: var(--surface-2);
    }

    /* Contemporary literary duo-tone default cover (100% offline CSS/HTML). */
    .placeholder {
      display: flex;
      flex-direction: column;
      background: #FBF9F4;
      color: #1E1C18;
      --band: #3A5E47;
      --band-ink: #1F3226;
    }
    :host-context([data-theme='dark']) .placeholder {
      border-color: color-mix(in srgb, #FFFFFF 14%, transparent);
    }

    .placeholder[data-cloth='1'] { --band: #3A5E47; --band-ink: #1F3226; } /* Eucalyptus Sage */
    .placeholder[data-cloth='2'] { --band: #284C72; --band-ink: #183049; } /* Prussian Slate */
    .placeholder[data-cloth='3'] { --band: #B5563B; --band-ink: #5E2819; } /* Warm Terracotta */
    .placeholder[data-cloth='4'] { --band: #5C4363; --band-ink: #342339; } /* Dusk Plum */
    .placeholder[data-cloth='5'] { --band: #145D61; --band-ink: #0B3A3D; } /* Petrol Teal */
    .placeholder[data-cloth='6'] { --band: #9E6E28; --band-ink: #4A3311; } /* Ochre Sand */

    .top-bar {
      height: 4px;
      flex: none;
      background: var(--band);
    }
    .compact .top-bar { height: 3px; }

    .top-paper {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 12% 11% 8%;
      text-align: center;
    }
    .compact .top-paper { padding: 10% 9%; }

    .ed-fmt {
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: var(--band);
      opacity: 0.85;
    }

    .ed-title {
      font-family: var(--book);
      font-size: clamp(10.5px, 1.05vw, 13px);
      font-weight: 700;
      line-height: 1.32;
      color: var(--band-ink);
      text-wrap: balance;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
      overflow: hidden;
      overflow-wrap: break-word;
      word-break: normal;
      hyphens: auto;
    }
    .ed-title:dir(rtl) { font-family: var(--ar); font-size: clamp(11px, 1.15vw, 13.5px); line-height: 1.38; }
    .compact .ed-title { font-size: 8px; line-height: 1.24; -webkit-line-clamp: 3; }

    .lower-band {
      position: relative;
      height: 33%;
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      padding: 9% 11%;
      overflow: hidden;
      background: linear-gradient(155deg, var(--band), color-mix(in srgb, var(--band) 82%, #111111));
      color: #FAF8F4;
      text-align: center;
    }
    .compact .lower-band { height: 18%; padding: 0; }
    .lower-band::before {
      content: '';
      position: absolute;
      width: 118%;
      aspect-ratio: 1;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.18);
      top: -68%;
      left: -9%;
      pointer-events: none;
    }

    .ed-author, .ed-meta {
      position: relative;
      max-width: 100%;
      font-size: 9px;
      font-weight: 500;
      letter-spacing: 0.01em;
      color: #FAF8F4;
      opacity: 0.94;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ed-meta { letter-spacing: 0.14em; font-size: 8.5px; font-weight: 600; opacity: 0.86; }
  `,
})
export class BookCoverComponent {
  readonly book = input.required<Book>();
  readonly compact = input(false);
  private readonly covers = inject(CoverCache);
  protected readonly url = computed(() => this.covers.get(this.book())());
  protected readonly showImage = computed(() => (this.book().useDefaultCover ? null : this.url()));
  protected readonly slot = computed(() => coverSlot(this.book()));
  protected readonly formatBadge = computed(() => (this.book().format === 'epub' ? 'EPUB' : 'PDF'));
}
