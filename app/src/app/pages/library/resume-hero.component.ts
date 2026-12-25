import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { appLanguage } from '../../core/app-language';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import { DEVICE_ID } from '../../core/ids';
import type { Book, Position } from '../../core/models';
import { Repo } from '../../core/repo';
import { BookDetailsService } from '../../books/details/book-details.service';
import { FilesService } from '../../books/files.service';
import { bookProgressPercent } from '../../progress/book-progress';
import { relativeTime } from '../../notes/relative-time';
import { chapterAt } from '../../reader/outline';
import { COPY } from '../../ui/copy';
import { icon } from '../../ui/icons';
import type { BookView } from './book-card.component';
import { BookCoverComponent } from './book-cover.component';
import { TOP_COPY } from './top-copy';

/** Where a recent book stands: its page and chapter, and when and where it was last read. */
export interface ResumeFacts {
  page: number | null;
  chapter: string | null;
  lastReadAt: number | null;
  /** True when the newest saved position came from another device. */
  elsewhere: boolean;
}

/** The newest live position wins; a PDF without one falls back to the furthest page opened. EPUB pages are spine items, so they are not shown. */
export function resumeFacts(book: Book, positions: readonly Position[], deviceId: string): ResumeFacts {
  const latest = positions
    .filter((p) => p.bookId === book.id && !p.deleted)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const isPdf = book.format !== 'epub';
  // No saved position yet: the reader resumes at the furthest page reached, and page 1 once the book was opened.
  const fallback = book.lastPageReached > 0 ? book.lastPageReached : book.lastOpenedAt ? 1 : null;
  const page = isPdf ? (latest?.page ?? fallback) : null;
  const chapter = page !== null ? (chapterAt(book.outline ?? [], page)?.title.trim() || null) : null;
  const lastReadAt = Math.max(latest?.updatedAt ?? 0, book.lastOpenedAt ?? 0) || null;
  const elsewhere = !!latest && !latest.id.endsWith(`:${deviceId}`) && latest.updatedAt >= (book.lastOpenedAt ?? 0);
  return { page, chapter, lastReadAt, elsewhere };
}

/**
 * The wide Library's Continue reading: the last book read as a hero (cover, chapter, page, %, Resume and Details,
 * and when and where it was last read), then the other recent books (up to ten) as a "Recently read" list exactly as tall as the hero, scrolling inside. Phone keeps its row.
 */
@Component({
  selector: 'iqra-resume-hero',
  imports: [BookCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hero(); as h) {
      <div class="resume" data-testid="recent">
        <section class="hero" data-testid="resume-hero" aria-labelledby="hero-label">
          <div class="hero-cover-wrap">
            <button type="button" class="hero-cover" tabindex="-1" aria-hidden="true" (click)="open(h.view.book)">
              <iqra-book-cover [book]="h.view.book" />
            </button>
            <button type="button" class="hero-more" aria-haspopup="dialog" [attr.aria-label]="bookActionsFor(h.view.book.title)"
              (click)="details.open(h.view.book.id)" [innerHTML]="moreIcon"></button>
          </div>
          <div class="hero-body">
            <p id="hero-label" class="eyebrow">{{ copy.continue }}</p>
            <h2 class="hero-title" dir="auto">{{ h.view.book.title }}</h2>
            @if (h.view.book.author) { <p class="hero-author" dir="auto">{{ h.view.book.author }}</p> }
            <p class="where">
              <span class="where-text">
                @if (h.facts.chapter; as ch) { <bdi class="chapter">{{ ch }}</bdi><span class="dot" aria-hidden="true">·</span> }
                @if (h.facts.page; as n) { <span data-testid="recent-progress-page">{{ copy.pageOf(n, h.view.book.pageCount) }}</span> }
              </span>
              <span class="pct" data-testid="recent-progress">{{ h.percent }}%</span>
            </p>
            <span class="bar" aria-hidden="true"><i [style.width.%]="h.percent"></i></span>
            <div class="actions">
              <button type="button" class="resume-btn" data-testid="recent-resume" [attr.aria-label]="openLabel(h.view, h.percent)" (click)="open(h.view.book)">
                <i class="play" aria-hidden="true"></i>{{ copy.resume }}
              </button>
              @if (h.facts.lastReadAt; as at) {
                <span class="last" data-testid="resume-last">{{ copy.lastRead(ago(at), h.facts.elsewhere) }}</span>
              }
            </div>
          </div>
        </section>

        @if (others().length > 0) {
          <section class="also" aria-labelledby="also-h" data-testid="also-reading">
            <h2 id="also-h" class="eyebrow">{{ copy.alsoReading }}</h2>
            <ul class="also-list" tabindex="0" aria-labelledby="also-h">
              @for (o of others(); track o.view.book.id) {
                <li>
                  <button type="button" class="row" [attr.aria-label]="openLabel(o.view, o.percent)" (click)="open(o.view.book)">
                    <span class="mini"><iqra-book-cover [book]="o.view.book" [compact]="true" /></span>
                    <span class="row-body">
                      <span class="row-title" dir="auto">{{ o.view.book.title }}</span>
                      <span class="row-sub">{{ subline(o.facts) }}</span>
                      <span class="bar" aria-hidden="true"><i [style.width.%]="o.percent"></i></span>
                    </span>
                    <span class="row-pct">{{ o.percent }}%</span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; margin-bottom: 18px; }
    /* The hero sets the row height (its cover drives it); Recently read stretches to match it exactly and scrolls inside. */
    .resume { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(280px, 1fr); gap: 14px; align-items: stretch; }
    .hero, .also {
      padding: 16px 18px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); box-shadow: var(--shadow-sm);
    }
    .hero {
      display: grid; grid-template-columns: clamp(94px, 8.4vw, 120px) minmax(0, 1fr); gap: 20px; align-items: center; padding-block: 18px;
      background: linear-gradient(135deg, var(--surface-elev, var(--surface)), color-mix(in srgb, var(--surface) 84%, var(--accent-soft)));
    }
    .also { display: flex; flex-direction: column; min-height: 0; }
    .hero-cover-wrap { position: relative; }
    .hero-cover { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
    .hero-more {
      position: absolute; inset-block-end: 4px; inset-inline-end: 4px;
      display: grid; place-items: center; width: 32px; height: 32px; padding: 0;
      border: 1px solid var(--line-strong); border-radius: 50%;
      background: color-mix(in srgb, var(--surface-elev, var(--surface)) 92%, transparent);
      color: var(--fg); box-shadow: var(--shadow-sm);
      transition: opacity 150ms var(--ease-out), background-color 150ms var(--ease-out), transform 150ms var(--ease-out);
    }
    .hero-more:hover, .hero-more:focus-visible { background: var(--accent); color: var(--accent-fg); border-color: transparent; }
    @media (hover: hover) {
      .hero-more { opacity: 0; }
      .hero-cover-wrap:hover .hero-more,
      .hero-cover-wrap:focus-within .hero-more { opacity: 1; }
      .hero-cover-wrap:hover ::ng-deep .book-frame { transform: perspective(680px) rotateY(4deg) translateY(-2px); }
      :host-context([dir='rtl']) .hero-cover-wrap:hover ::ng-deep .book-frame { transform: perspective(680px) rotateY(-4deg) translateY(-2px); }
    }
    .eyebrow { margin: 0 0 4px; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
    .hero-title { margin: 0; font: 700 clamp(19px, 1.5vw, 23px)/1.25 var(--book); overflow-wrap: anywhere; }
    .hero-author { margin: 2px 0 0; color: var(--muted); font-size: 13.5px; }
    .where { display: flex; align-items: baseline; gap: 12px; margin: 10px 0 6px; font-size: 13.5px; }
    .where-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dot { margin-inline: 6px; color: var(--muted); }
    .pct { flex: none; color: var(--muted); font-variant-numeric: tabular-nums; }
    .bar { display: block; height: 6px; border-radius: 6px; overflow: hidden; background: color-mix(in srgb, var(--fg) 10%, transparent); }
    .bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2, var(--accent))); }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 12px; }
    .resume-btn {
      display: inline-flex; flex: none; align-items: center; gap: 8px; min-height: 38px; padding: 0 16px;
      border: 0; border-radius: 999px; background: var(--accent); color: var(--accent-fg);
      font: 600 14px var(--ui); white-space: nowrap; cursor: pointer;
      transition: transform 150ms var(--ease-out), filter 150ms;
    }
    .resume-btn:hover { filter: brightness(1.06); transform: translateY(-1px); }
    .row:hover { background: var(--surface-2); }
    .resume-btn:focus-visible, .row:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    /* A play mark points right in both languages, like media controls. */
    .play { width: 0; height: 0; border-block: 5px solid transparent; border-left: 8px solid currentColor; }
    .last { min-width: 0; color: var(--muted); font-size: 13px; }
    .also ul { margin: 0; padding: 0; list-style: none; }
    /* Stacked, about four and a half rows show; side by side, the list fills the card. The rest scroll, with a thin bar and gentle snapping. */
    .also-list { flex: 1 1 auto; min-height: 0; max-height: 270px; overflow-y: auto; overscroll-behavior: contain; scroll-snap-type: y proximity; scrollbar-width: thin; scrollbar-color: var(--line) transparent; border-radius: var(--radius-control); }
    .also-list li { scroll-snap-align: start; }
    .also-list:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .also li + li { border-top: 1px solid var(--line); }
    .row { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 12px; align-items: center; width: 100%; padding: 7px 4px; border: 0; border-radius: var(--radius-control); background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
    .mini { display: block; width: 30px; }
    .row-body { display: grid; gap: 3px; min-width: 0; }
    .row-title { overflow: hidden; font-weight: 600; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
    .row-sub { color: var(--muted); font-size: 12.5px; }
    .row .bar { height: 3px; margin-top: 3px; }
    .row-pct { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
    @media (max-width: 1180px) { .resume { grid-template-columns: minmax(0, 1fr); } }
    /* contain: size keeps the list's length out of the row height, so the card ends where the hero ends. */
    @media (min-width: 1181px) { .also { contain: size; } .also-list { max-height: none; } }
  `,
})
export class ResumeHeroComponent {
  /** The recently read books, newest first (up to eleven on wide web). */
  readonly recent = input.required<BookView[]>();

  protected readonly copy = TOP_COPY;
  protected readonly details = inject(BookDetailsService);
  protected readonly bookActionsFor = COPY.details.actionsFor;
  protected readonly moreIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('more', 15));
  private readonly files = inject(FilesService);
  private readonly clock = inject(CLOCK);
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly deviceId = inject(DEVICE_ID);
  private readonly positions = this.repo.live(() => this.db.positions.filter((p) => !p.deleted).toArray());

  private readonly items = computed(() => {
    const positions = this.positions() ?? [];
    return this.recent().map((view) => ({
      view,
      percent: bookProgressPercent(view.progress),
      facts: resumeFacts(view.book, positions, this.deviceId),
    }));
  });
  protected readonly hero = computed(() => this.items()[0] ?? null);
  protected readonly others = computed(() => this.items().slice(1));

  protected open(book: Book): void {
    void this.files.openBook(book);
  }

  protected ago(at: number): string {
    return relativeTime(at, this.clock.now(), this.copy.justNow, appLanguage);
  }

  protected subline(f: ResumeFacts): string {
    const where = f.page !== null ? this.copy.pageShort(f.page) : '';
    const when = f.lastReadAt ? this.ago(f.lastReadAt) : '';
    return [where, when].filter(Boolean).join(' · ');
  }

  protected openLabel(view: BookView, percent: number): string {
    return `${this.copy.openBook(view.book.title)}, ${this.copy.percentRead(percent)}`;
  }
}
