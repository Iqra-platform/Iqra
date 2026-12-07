import { Component, inject, input } from '@angular/core';
import { COPY } from '../../ui/copy';
import { FilesService } from '../../books/files.service';
import { bookProgressPercent } from '../../progress/book-progress';
import { BookCoverComponent } from './book-cover.component';
import type { BookView } from './book-card.component';
import { TOP_COPY } from './top-copy';

/**
 * A recently read book in the Continue reading row: cover, title and progress. Tap opens it. The `featured` card, the
 * last book read, is a little larger and carries a Resume label on its cover.
 */
@Component({
  selector: 'iqra-recent-card',
  imports: [BookCoverComponent],
  template: `
    <button type="button" class="card" [class.featured]="featured()" [attr.aria-label]="label()" (click)="files.openBook(view().book)">
      <span class="cover">
        <iqra-book-cover [book]="view().book" />
        @if (featured()) {
          <span class="go" aria-hidden="true" data-testid="recent-resume"><i class="play"></i>{{ resume }}</span>
        }
      </span>
      <span class="t" dir="auto">{{ view().book.title }}</span>
      <span class="p">{{ percent() }}%</span>
      <span class="bar" aria-hidden="true"><i [style.width.%]="percent()"></i></span>
    </button>
  `,
  styles: `
    :host { display: block; }
    .card { display: block; width: 100%; padding: 0; border: 0; background: none; color: inherit; text-align: start; cursor: pointer; }
    :host-context([data-wide-web]) .card { display: grid; grid-template-columns: 34px minmax(0, 1fr); grid-template-rows: auto auto 3px; gap: 2px 8px; align-items: center; min-height: 52px; }
        :host-context([data-wide-web]) .t,
    :host-context([data-wide-web]) .p,
    :host-context([data-wide-web]) .bar { grid-column: 2; margin: 0; }
    .cover { position: relative; display: block; }
    .go {
      position: absolute; inset-inline: 6px; bottom: 6px; display: flex; align-items: center; justify-content: center; gap: 5px;
      min-height: 28px; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-size: 12px; font-weight: 600;
      box-shadow: 0 2px 6px rgba(0, 0, 0, .25);
    }
    /* A play mark points right in both languages, like media controls. */
    .play { width: 0; height: 0; border-block: 4.5px solid transparent; border-left: 7px solid currentColor; }
    /* The Resume label stands in for the percentage on the featured card. */
    .featured .p { display: none; }
    :host-context([data-wide-web]) .go { display: none; }
    :host-context([data-wide-web]) .featured .p { display: block; }
    :host-context([data-wide-web]) .cover { grid-column: 1; grid-row: 1 / 4; }
    .t {
      display: block;
      margin-top: 7px;
      overflow: hidden;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.25;
      block-size: 1lh;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .t:dir(rtl) { font-family: var(--ar); }
    .p { display: block; margin-top: 2px; color: var(--muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .bar { display: block; height: 3px; margin-top: 4px; border-radius: 3px; overflow: hidden; background: color-mix(in srgb, var(--fg) 12%, transparent); }
    .bar i { display: block; height: 100%; background: var(--accent); }
  `,
})
export class RecentCardComponent {
  readonly view = input.required<BookView>();
  readonly featured = input(false);
  protected readonly resume = COPY.library.resume;
  protected readonly files = inject(FilesService);

  protected percent(): number {
    return bookProgressPercent(this.view().progress);
  }

  protected label(): string {
    return `${TOP_COPY.openBook(this.view().book.title)}, ${TOP_COPY.percentRead(this.percent())}`;
  }
}
