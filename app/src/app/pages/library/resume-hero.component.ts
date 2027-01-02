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
 * Wide Library's Unified Reading Desk: a single calm card pairing the active book spotlight
 * (cover, chapter, page, %, Resume, hover Details) beside a clean horizontal rail of tactile
 * mini-covers for "Recently read" — replacing the cramped vertical scrolling list.
 */
@Component({
  selector: 'iqra-resume-hero',
  imports: [BookCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hero(); as h) {
      <div class="resume" [class.solo]="others().length === 0" [attr.data-others]="others().length" data-testid="recent">
        <section class="hero" data-testid="resume-hero" aria-labelledby="hero-label">
          <div class="hero-head">
            <p id="hero-label" class="eyebrow">{{ copy.continue }}</p>
            @if (h.facts.lastReadAt; as at) {
              <span class="last" data-testid="resume-last">{{ copy.lastRead(ago(at), h.facts.elsewhere) }}</span>
            }
          </div>
          <div class="hero-main">
            <div class="hero-cover-wrap">
              <button type="button" class="hero-cover" tabindex="-1" aria-hidden="true" (click)="open(h.view.book)">
                <iqra-book-cover [book]="h.view.book" />
              </button>
              <button type="button" class="hero-more" aria-haspopup="dialog" [attr.aria-label]="bookActionsFor(h.view.book.title)"
                (click)="details.open(h.view.book.id)" [innerHTML]="moreIcon"></button>
            </div>
            <div class="hero-body">
              <h2 class="hero-title"><bdi>{{ h.view.book.title }}</bdi></h2>
              @if (h.view.book.author) { <p class="hero-author"><bdi>{{ h.view.book.author }}</bdi></p> }
              @if (h.facts.chapter || h.facts.page) {
                <p class="where-text">
                  @if (h.facts.chapter; as ch) { <bdi class="chapter">{{ ch }}</bdi><span class="dot" aria-hidden="true">·</span> }
                  @if (h.facts.page; as n) { <span data-testid="recent-progress-page">{{ copy.pageOf(n, h.view.book.pageCount) }}</span> }
                </p>
              }
              <div class="progress-row">
                <span class="bar" aria-hidden="true"><i [style.width.%]="h.percent"></i></span>
                <span class="pct" data-testid="recent-progress">{{ h.percent }}%</span>
              </div>
              <div class="actions">
                <button type="button" class="resume-btn" data-testid="recent-resume" [attr.aria-label]="openLabel(h.view, h.percent)" (click)="open(h.view.book)">
                  <i class="play" aria-hidden="true"></i>{{ copy.resume }}
                </button>
              </div>
            </div>
          </div>
        </section>

        @if (others().length > 0) {
          <section class="also" aria-labelledby="also-h" data-testid="also-reading">
            <div class="also-head">
              <h2 id="also-h" class="eyebrow">{{ copy.alsoReading }}</h2>
              <span class="also-count">{{ copy.openBooksCount(others().length) }}</span>
            </div>
            <ul class="also-list" [attr.data-others]="others().length" tabindex="0" aria-labelledby="also-h">
              @for (o of others(); track o.view.book.id) {
                <li>
                  @if (others().length === 1) {
                    <button type="button" class="recent-tile single-card" [attr.aria-label]="openLabel(o.view, o.percent)" (click)="open(o.view.book)">
                      <span class="tile-cover"><iqra-book-cover [book]="o.view.book" [compact]="true" /></span>
                      <span class="tile-info">
                        <span class="tile-title multi"><bdi>{{ o.view.book.title }}</bdi></span>
                        @if (o.view.book.author) {
                          <span class="tile-author"><bdi>{{ o.view.book.author }}</bdi></span>
                        }
                        <span class="tile-where">
                          @if (o.facts.page; as n) { <span>{{ copy.pageShort(n) }}</span><span class="dot" aria-hidden="true">·</span> }
                          <span class="tile-pct">{{ o.percent }}%</span>
                        </span>
                        <span class="bar thin" aria-hidden="true"><i [style.width.%]="o.percent"></i></span>
                      </span>
                    </button>
                  } @else if (others().length === 2) {
                    <button type="button" class="recent-tile row-card" [attr.aria-label]="openLabel(o.view, o.percent)" (click)="open(o.view.book)">
                      <span class="tile-cover"><iqra-book-cover [book]="o.view.book" [compact]="true" /></span>
                      <span class="tile-info">
                        <span class="tile-title"><bdi>{{ o.view.book.title }}</bdi></span>
                        <span class="tile-where">
                          @if (o.facts.page; as n) { <span>{{ copy.pageShort(n) }}</span><span class="dot" aria-hidden="true">·</span> }
                          <span class="tile-pct">{{ o.percent }}%</span>
                        </span>
                      </span>
                    </button>
                  } @else {
                    <button type="button" class="recent-tile" [attr.aria-label]="openLabel(o.view, o.percent)" (click)="open(o.view.book)">
                      <span class="tile-cover"><iqra-book-cover [book]="o.view.book" [compact]="true" /></span>
                      <span class="tile-title"><bdi>{{ o.view.book.title }}</bdi></span>
                      <span class="tile-pct">{{ o.percent }}%</span>
                    </button>
                  }
                </li>
              }
            </ul>
          </section>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; margin-bottom: 16px; }
    .resume {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(300px, 372px);
      align-items: stretch;
      border: 1px solid var(--line);
      border-radius: 20px;
      background: var(--surface);
      box-shadow: var(--shadow-md, var(--shadow-sm));
      overflow: hidden;
    }
    .resume.solo { grid-template-columns: minmax(0, 1fr); }
    .resume[data-others='3'] { grid-template-columns: minmax(0, 1fr) minmax(250px, 310px); }
    .resume[data-others='2'],
    .resume[data-others='1'] { grid-template-columns: minmax(0, 1fr) minmax(260px, 330px); }

    .hero {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px 20px;
      min-width: 0;
    }
    .hero-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 10px;
      font-size: 12px;
    }
    .hero-main {
      display: grid;
      grid-template-columns: 104px minmax(0, 1fr);
      gap: 16px;
      align-items: center;
      min-width: 0;
    }
    .hero-cover-wrap { position: relative; }
    .hero-cover { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
    .hero-more {
      position: absolute; inset-block-end: 4px; inset-inline-end: 4px;
      display: grid; place-items: center; width: 28px; height: 28px; padding: 0;
      border: 1px solid var(--line-strong); border-radius: 50%;
      background: color-mix(in srgb, var(--surface-elev, var(--surface)) 94%, transparent);
      color: var(--fg); box-shadow: var(--shadow-sm);
      cursor: pointer;
      transition: opacity 150ms var(--ease-out), background-color 150ms var(--ease-out);
    }
    .hero-more:hover, .hero-more:focus-visible { background: var(--accent); color: var(--accent-fg); border-color: transparent; }
    @media (hover: hover) {
      .hero-more { opacity: 0; }
      .hero-cover-wrap:hover .hero-more,
      .hero-cover-wrap:focus-within .hero-more { opacity: 1; }
      .hero-cover-wrap:hover ::ng-deep .book-frame { transform: perspective(680px) rotateY(4deg) translateY(-2px); }
      :host-context([dir='rtl']) .hero-cover-wrap:hover ::ng-deep .book-frame { transform: perspective(680px) rotateY(-4deg) translateY(-2px); }
    }

    .hero-body { display: grid; gap: 0; min-width: 0; text-align: start; }
    .eyebrow {
      margin: 0; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: .02em;
    }
    .last { min-width: 0; color: var(--muted); font-size: 12px; }
    .hero-title { margin: 0; font: 700 clamp(17px, 1.3vw, 19px)/1.28 var(--book); overflow-wrap: anywhere; text-align: start; }
    .hero-author { margin: 2px 0 0; color: var(--muted); font-size: 13px; text-align: start; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .where-text {
      margin: 5px 0 0; font-size: 12.5px; color: var(--muted);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start;
    }
    .dot { margin-inline: 5px; opacity: .7; }
    .progress-row {
      display: flex;
      align-items: center;
      gap: 10px;
      max-width: 340px;
      margin-top: 8px;
    }
    .bar { display: block; flex: 1; height: 6px; border-radius: 999px; overflow: hidden; background: var(--surface-2); }
    .bar.thin { height: 4px; margin-top: 6px; }
    .bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), var(--accent-2, var(--accent))); }
    .pct { flex: none; color: var(--accent); font-size: 12.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
    .resume-btn {
      display: inline-flex; flex: none; align-items: center; gap: 7px; min-height: 34px; padding: 0 18px;
      border: 0; border-radius: 999px; background: var(--accent); color: var(--accent-fg);
      font: 600 13.5px var(--ui); white-space: nowrap; cursor: pointer;
      box-shadow: var(--shadow-sm);
      transition: transform 150ms var(--ease-out), filter 150ms;
    }
    .resume-btn:hover { filter: brightness(1.06); transform: translateY(-1px); }
    .resume-btn:focus-visible, .recent-tile:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .play { width: 0; height: 0; border-block: 4.5px solid transparent; border-left: 7px solid currentColor; }

    /* Adaptive Recently Read rail/grid so covers stay compact and always smaller than the hero cover */
    .also {
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: 10px;
      min-width: 0;
      padding: 14px 18px;
      border-inline-start: 1px solid var(--line);
    }
    .also-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .also-head .eyebrow { color: var(--muted); }
    .also-count {
      color: var(--muted); font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums;
    }
    .also-list {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 72px));
      justify-content: space-between;
      gap: 10px;
      margin: 0;
      padding: 2px 0 0;
      list-style: none;
    }
    .also-list[data-others='1'],
    .also-list[data-others='2'] { grid-template-columns: minmax(0, 1fr); gap: 8px; justify-content: stretch; }
    .also-list[data-others='3'] { grid-template-columns: repeat(3, minmax(0, 76px)); justify-content: space-between; gap: 10px; }
    .also-list[data-others='4'] { grid-template-columns: repeat(4, minmax(0, 72px)); justify-content: space-between; gap: 10px; }
    .also-list li { min-width: 0; }
    .recent-tile {
      display: flex; flex-direction: column; gap: 5px; width: 100%; padding: 0;
      border: 0; border-radius: 10px; background: none; color: inherit; font: inherit;
      text-align: start; cursor: pointer;
    }
    .recent-tile.single-card {
      display: grid;
      grid-template-columns: 56px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      padding: 9px 12px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--surface-2);
      transition: border-color 150ms var(--ease-out), background-color 150ms var(--ease-out);
    }
    .recent-tile.row-card {
      display: grid;
      grid-template-columns: 42px minmax(0, 1fr);
      gap: 10px;
      align-items: center;
      padding: 7px 10px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--surface-2);
      transition: border-color 150ms var(--ease-out), background-color 150ms var(--ease-out);
    }
    .recent-tile.single-card:hover,
    .recent-tile.row-card:hover { border-color: var(--line-strong); background: color-mix(in srgb, var(--accent-soft) 50%, var(--surface-2)); }
    .tile-cover { display: block; width: 100%; transition: transform 180ms var(--ease-out); }
    .recent-tile:hover .tile-cover { transform: translateY(-2px); }
    .tile-info { display: grid; gap: 2px; min-width: 0; text-align: start; }
    .tile-title {
      display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 11.5px; font-weight: 600; color: var(--fg); line-height: 1.3; text-align: start;
    }
    .tile-title.multi {
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal;
      font-size: 12.5px; line-height: 1.35;
    }
    .tile-author {
      display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 11.5px; color: var(--muted); text-align: start;
    }
    .tile-where {
      display: flex; align-items: center; font-size: 11.5px; color: var(--muted);
      font-variant-numeric: tabular-nums; margin-top: 2px;
    }
    .tile-pct { font-size: 11px; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; line-height: 1.2; }
    .single-card .tile-pct, .row-card .tile-pct { color: var(--accent); font-weight: 700; }

    @media (max-width: 1120px) {
      .resume,
      .resume[data-others='3'],
      .resume[data-others='2'],
      .resume[data-others='1'] { grid-template-columns: minmax(0, 1fr); }
      .also { border-inline-start: 0; border-top: 1px solid var(--line); }
      .also-list[data-others='3'],
      .also-list[data-others='4'] { justify-content: start; gap: 14px; }
    }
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

  protected openLabel(view: BookView, percent: number): string {
    return `${this.copy.openBook(view.book.title)}, ${this.copy.percentRead(percent)}`;
  }
}
