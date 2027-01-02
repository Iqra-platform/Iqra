import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { icon } from '../../ui/icons';
import { AuthApi } from '../../auth/auth.service';
import { translate } from '../../core/app-language';
import { CLOCK } from '../../core/clock';
import { DB } from '../../core/db';
import { Repo } from '../../core/repo';
import { GoalService } from '../../stats/goal.service';
import { SettingsService } from '../../core/settings.service';
import { SyncStatusComponent } from '../../sync/sync-status.component';
import { getDevicePref, setDevicePref } from '../../core/device-prefs';
import type { BookView } from './book-card.component';
import { greetingText, statLines } from './greeting';
import { fullQuoteOfTheDay } from './quotes';
import { RecentCardComponent } from './recent-card.component';
import { ResumeHeroComponent } from './resume-hero.component';
import { ViewportLayout } from '../../core/viewport-layout';
import { TOP_COPY } from './top-copy';
import { NotificationBellComponent } from '../../communication/notification-bell.component';

/**
 * The top of the Library: the greeting with a manual cycling stat pill (no distracting auto-rotation),
 * and the Continue reading / Unified Reading Desk row.
 */
@Component({
  selector: 'iqra-library-top',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RecentCardComponent, ResumeHeroComponent, SyncStatusComponent, NotificationBellComponent],
  template: `
    <div class="brand" data-testid="brand">
      <img class="logo" src="icons/icon-192.png" width="28" height="28" alt="" />
      <span class="wordmark">Iqra</span>
      <iqra-notification-bell />
    </div>
    <header class="hello card">
      <div class="welcome-head">
        <h1 data-testid="welcome">{{ welcomeText() }}</h1>
        @if (wide()) {
          <iqra-sync-status class="welcome-sync" />
        }
      </div>
      <div class="greeting-row">
        <div class="quote-wrap">
          <button
            type="button"
            class="quote-btn"
            data-testid="quote-btn"
            aria-haspopup="dialog"
            [attr.aria-expanded]="quoteOpen()"
            (click)="quoteOpen.set(!quoteOpen())"
          >
            <span class="qi" aria-hidden="true" [innerHTML]="quoteIcon"></span>{{ copy.todaysQuote }}
          </button>
          @if (quoteOpen()) {
            <div class="quote-pop" role="dialog" [attr.aria-label]="copy.todaysQuote" data-testid="quote-pop">
              <p class="q-text" dir="auto" data-testid="quote">{{ quote().text }}</p>
              @if (quote().author) {
                <p class="q-author" data-testid="quote-author">{{ quote().author }}</p>
              }
              <button type="button" class="q-close" data-testid="quote-close" (click)="closeQuote(true)">{{ copy.closeQuote }}</button>
            </div>
          }
        </div>
        <button
          type="button"
          class="stats"
          data-testid="welcome-stats"
          [attr.title]="cycleStatsHint"
          (click)="nextStat()"
        >
          <span class="line">{{ line() }}</span>
          <svg class="cycle-ic" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 8h10m0 0-2.5-2.5M17 8l-2.5 2.5M17 16H7m0 0 2.5-2.5M7 16l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
      @if (!wide()) {
        <iqra-sync-status />
      }
    </header>

    @if (wide() && recent().length > 0) {
      <iqra-resume-hero [recent]="recent()" />
    } @else if (recent().length > 0) {
      <section class="recent card" data-testid="recent" aria-labelledby="recent-h">
        <h2 id="recent-h" class="sec-h">{{ copy.continue }}</h2>
        <ul class="recent-row scroll-rail">
          @for (v of recent(); track v.book.id; let first = $first) {
            <li [class.featured]="first"><iqra-recent-card [view]="v" [featured]="first" /></li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './library-top.desktop.css',
  styles: `
    :host { display: block; }
    h1 { margin: 2px 0 0; font-size: 26px; font-weight: 600; line-height: 1.15; letter-spacing: -0.02em; overflow-wrap: anywhere; }
    .brand { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; }
    .logo { border-radius: 8px; }
    .wordmark { color: var(--accent); font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .card { padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-sm); }
    .hello { margin-bottom: 14px; }
    .welcome-head { display: block; }
    .greeting-row { display: flex; align-items: center; gap: 8px; margin: 6px 0 4px; }
    .stats {
      display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%;
      margin: 0; padding: 3px 9px; border: 1px solid var(--line); border-radius: 999px;
      background: var(--surface); color: var(--muted); font: inherit; font-size: 12.5px;
      font-variant-numeric: tabular-nums; cursor: pointer;
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out);
    }
    .stats:hover { background: var(--surface-2); border-color: var(--line-strong); color: var(--fg); }
    .stats:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .cycle-ic { flex: none; opacity: .75; transition: color 150ms var(--ease-out), opacity 150ms var(--ease-out), transform 180ms var(--ease-out); }
    .stats:hover .cycle-ic { color: var(--accent); opacity: 1; transform: scaleX(1.08); }
    .quote-wrap { position: relative; flex: none; }
    .quote-btn { display: inline-flex; white-space: nowrap; align-items: center; gap: 5px; min-height: 28px; padding: 2px 8px 2px 6px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--muted); font: inherit; font-size: 12.5px; cursor: pointer; }
    .quote-btn:hover { color: var(--fg); background: color-mix(in srgb, currentColor 8%, transparent); }
    .quote-btn:focus-visible, .q-close:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .qi { display: inline-grid; place-items: center; }
    .quote-pop { position: absolute; z-index: 5; top: calc(100% + 6px); inset-inline-start: 0; box-sizing: border-box; width: min(320px, calc(100vw - 2 * var(--gutter, 16px))); max-height: 60vh; overflow-y: auto; padding: 14px 16px 10px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); color: var(--fg); box-shadow: var(--shadow); }
    .q-text { margin: 0; font-size: 16px; font-style: italic; line-height: 1.5; overflow-wrap: anywhere; }
    .q-author { margin: 6px 0 0; color: var(--muted); font-size: 13px; }
    .q-close { display: block; margin: 10px 0 0 auto; padding: 4px 10px; border: 0; border-radius: var(--radius-control); background: none; color: var(--accent); font: inherit; font-size: 13px; cursor: pointer; }
    .line { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sec-h { margin: 0 0 10px; font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
    .recent { margin-bottom: 14px; }
    .recent-row {
      display: flex;
      gap: 12px;
      margin: 0 -16px;
      padding: 2px 16px 6px;
      overflow-x: auto;
      list-style: none;
      scroll-snap-type: x proximity;
      scroll-padding-inline: 16px;
    }
    /* The last book read is a little larger; the others a little smaller, so the row keeps its height. */
    .recent-row { align-items: flex-start; }
    .recent-row li { flex: none; width: 76px; scroll-snap-align: start; }
    .recent-row li.featured { width: 104px; }
  `,
})
export class LibraryTopComponent {
  /** The recently read books, newest first (up to five). */
  readonly recent = input.required<BookView[]>();
  /** How many books are finished. */
  readonly finished = input.required<number>();

  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly auth = inject(AuthApi);
  private readonly clock = inject(CLOCK);
  protected readonly copy = TOP_COPY;
  protected readonly cycleStatsHint = translate('Show next reading stat', 'عرض الإحصائية التالية');
  /** Wide web shows the Unified Reading Desk; phones keep the Continue reading row. */
  protected readonly wide = inject(ViewportLayout).wideWeb;

  private readonly goalService = inject(GoalService);
  private readonly settings = inject(SettingsService);

  private readonly sessions = this.repo.live(() => this.db.sessions.filter((s) => !s.deleted).toArray());
  private readonly books = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());
  private readonly categories = this.repo.live(() => this.db.categories.filter((c) => !c.deleted).toArray());

  private readonly tick = signal(0);
  private readonly now = signal(this.clock.now());
  private readonly previousVisitAt = (() => {
    const prev = getDevicePref<number | null>('libraryLastVisitAt', null);
    setDevicePref('libraryLastVisitAt', this.clock.now());
    return prev;
  })();

  protected readonly lines = computed(() =>
    statLines({
      sessions: this.sessions() ?? [],
      books: this.books() ?? [],
      categories: this.categories() ?? [],
      goals: this.goalService.goals()() ?? [],
      finished: this.finished(),
      now: this.now(),
      weekStartsOn: this.settings.settings().weekStartsOn,
    }),
  );
  protected readonly line = computed(() => {
    const l = this.lines();
    return l[this.tick() % l.length];
  });

  protected nextStat(): void {
    this.now.set(this.clock.now());
    this.tick.update((n) => n + 1);
  }

  protected readonly quote = computed(() => {
    const [text, author] = fullQuoteOfTheDay(this.now()).split(/\s+\u2014\s+/);
    return { text, author: author ?? '' };
  });
  protected readonly quoteIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('quote', 16));
  protected readonly quoteOpen = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected closeQuote(refocus = false): void {
    this.quoteOpen.set(false);
    if (refocus) this.host.nativeElement.querySelector<HTMLElement>('.quote-btn')?.focus();
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.quoteOpen()) this.closeQuote(true);
  }

  @HostListener('document:pointerdown', ['$event'])
  protected onOutside(e: Event): void {
    if (this.quoteOpen() && !(e.target as Element | null)?.closest('.quote-wrap')) this.quoteOpen.set(false);
  }

  protected readonly welcomeText = computed(() =>
    greetingText(this.auth.profile()?.name, this.now(), this.previousVisitAt),
  );
}
