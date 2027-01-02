import { appLanguage, translate } from '../core/app-language';
import { ViewportLayout } from '../core/viewport-layout';
import { amountText, goalHistory, goalPace, goalSentence, periodEndText } from './goal-insight';
import { featureUsed } from '../analytics/events';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { UNCATEGORIZED } from '../books/library/library-query';
import { BookDetailsService } from '../books/details/book-details.service';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import type { BookSubject, Goal, ID } from '../core/models';
import { subjectLabel } from '../books/subject/subjects';
import { Repo } from '../core/repo';
import { SettingsService } from '../core/settings.service';
import { BackLinkDirective } from '../ui/back-link.directive';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { booksOnDay, dayStats, goalProgress } from './aggregate';
import { ChartComponent, type ChartBar } from './chart.component';
import { categoriesRead, distribution, periodBooks, type SplitBy } from './distribution';
import { DonutComponent, type DonutSlice } from './donut.component';
import { StatsFiltersComponent } from './filters.component';
import { formatDuration } from './format';
import { GoalEditorSheet } from './goal-editor.sheet';
import { goalPeriod, goalRange } from './goal-period';
import { goalText } from './goal-text';
import { GoalService } from './goal.service';
import { HeatmapComponent } from './heatmap.component';
import { todayOverview } from './overview';
import {
  canGoNext,
  categoryHue,
  dayLabel,
  filterSessions,
  heatmapDays,
  isCurrentPeriod,
  matchesFilter,
  neighbourDay,
  periodBounds,
  shiftPeriod,
  type HeatFilter,
  type Period,
} from './heatmap';
import { STATS_COPY } from './stats-copy';
import { allTime, streaks } from './streaks';
import { dayKey, formatRange, weekRange } from './week';

type Measure = 'pages' | 'time';
const L = STATS_COPY;
/** The periods Reading activity can show: a calendar period, or everything at once. */
type ActivityPeriod = Period | 'all';
const PERIODS: readonly ActivityPeriod[] = ['week', 'month', 'year', 'all'];
/** Every session ever: All time is a period without edges. */
const ALL_TIME = { from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY };
/** Loading that takes this long counts as failed. */
const LOAD_TIMEOUT_MS = 8000;

/**
 * Reading for a week, month or year: totals, goals and a day-by-day chart for a week, a colour-by-category
 * heat map for a month or year, filters by category and book, and the books in progress.
 */
@Component({
  selector: 'iqra-stats-page',
  imports: [BackLinkDirective, ChartComponent, DonutComponent, GoalEditorSheet, HeatmapComponent, StatsFiltersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page" [attr.data-ready]="ready() ? '' : null">
      <header class="hdr">
        <a class="back" iqraBack="/profile" data-testid="stats-back" [attr.aria-label]="backLabel" [innerHTML]="backIcon"></a>
        <h1>{{ title }}</h1>
      </header>
      @if (!ready() && failed()) {
        <div class="state" role="alert" data-testid="stats-error">
          <p class="state-title">{{ l.loadFailed }}</p>
          <p class="empty">{{ db.blocked() ? l.loadBlockedHint : l.loadFailedHint }}</p>
          <div class="state-actions">
            <button type="button" class="add" data-testid="stats-retry" (click)="retry()">{{ l.retry }}</button>
            <button type="button" class="add" data-testid="stats-reload" (click)="reloadApp()">{{ l.reloadApp }}</button>
          </div>
        </div>
      } @else if (!ready()) {
        <p class="empty" role="status" data-testid="stats-loading">{{ l.loading }}</p>
      }
      @if (ready()) {
        <iqra-stats-filters
          [categories]="categories()"
          [books]="books()"
          [categoryId]="categoryFilter()"
          [bookIds]="selectedBookIds()"
          (categoryChange)="categoryFilter.set($event)"
          (bookChange)="bookFilter.set($event)"
        />

        <div class="stats-sections">
        <div class="stats-summary">
        <section class="card" data-testid="goals-card">
          <h2>{{ l.goalsTitle }}</h2>
          @if (goalRows().length === 0) {
            <p class="empty">{{ l.noGoals }}</p>
          }
          @if (wide()) {
          <ul class="goal-cards" data-testid="goal-cards">
            @for (g of goalRows(); track g.goal.id) {
              <li class="goal-card" [attr.data-pace]="g.pace.kind">
                <button type="button" class="gc-open" (click)="editing.set(g.goal); editorOpen.set(true)" [attr.aria-label]="goalCopy.editTitle + ': ' + g.sentence">
                  <span class="ring" role="img" [attr.aria-label]="g.pct + '%'">
                    <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ring-bg" cx="22" cy="22" r="19" /><circle class="ring-fg" cx="22" cy="22" r="19" pathLength="100" [attr.stroke-dasharray]="g.pct + ' 100'" /></svg>
                    <bdi class="ring-text">{{ g.ringText }}</bdi>
                  </span>
                  <span class="gc-text">
                    <span class="gc-sentence" dir="auto">{{ g.sentence }}</span>
                    <span class="gc-sub" dir="auto">{{ g.scopeName }} · {{ g.valueText }}</span>
                  </span>
                </button>
                <div class="gc-foot">
                  <span class="pace" [attr.data-kind]="g.pace.kind">{{ g.pace.text }}</span>
                  <span class="gc-end">{{ g.end }}</span>
                  <span class="history" role="img" [attr.aria-label]="g.historyLabel">
                    @for (h of g.history; track $index) { <i [attr.data-mark]="h"></i> }
                  </span>
                </div>
              </li>
            }
          </ul>
          } @else {
          <ul class="goals">
            @for (g of goalRows(); track g.goal.id) {
              <li class="goal">
                <button type="button" class="goal-open" (click)="editing.set(g.goal); editorOpen.set(true)">
                  <span class="gl" dir="auto">{{ g.text }}</span>
                  <span class="gs" dir="auto">{{ g.scope }}</span>
                </button>
                <span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="g.pct" [attr.aria-label]="g.text + ', ' + g.scope">
                  <span class="fill" [style.width.%]="g.pct"></span>
                </span>
              </li>
            }
          </ul>
          }
          <button type="button" class="add" data-testid="add-goal" (click)="editing.set(null); editorOpen.set(true)">{{ goalCopy.add }}</button>
        </section>

        <section class="card" data-testid="overview-card">
        <h2>{{ l.overview.title }}</h2>
        <div class="overview" data-testid="overview">
          @for (t of todayTiles(); track t.key) {
            <div class="tile" [attr.data-today]="t.key">
              <span class="k">{{ t.label }}</span>
              <span class="v">{{ t.value }}</span>
              <span class="d">{{ t.sub }}</span>
              @if (t.pct !== null) {
                <span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="t.pct" [attr.aria-label]="t.label + ', ' + t.sub">
                  <span class="fill" [style.width.%]="t.pct"></span>
                </span>
              }
            </div>
          }
          <div class="tile" data-streak="current">
            <span class="k">{{ l.overview.current }}</span>
            <span class="v">{{ l.overview.days(streak().current) }}</span>
          </div>
          <div class="tile" data-streak="longest">
            <span class="k">{{ l.overview.longest }}</span>
            <span class="v">{{ l.overview.days(streak().longest) }}</span>
          </div>
        </div>
        <p class="note">{{ l.overview.streakNote }}</p>
        </section>

        </div>
        <section class="card" data-testid="period-card">
        <h2>{{ l.activityTitle }}</h2>
        <div class="seg periods" role="group" [attr.aria-label]="l.period.label">
          @for (p of periods; track p) {
            <button type="button" [attr.data-period]="p" [attr.aria-pressed]="period() === p" (click)="setPeriod(p)">{{ l.period[p] }}</button>
          }
        </div>
        <div class="nav">
          @if (period() === 'all') {
            <p class="week all" data-testid="period-label" aria-live="polite">{{ periodLabel() }}</p>
          } @else {
            <button type="button" class="step" data-nav="prev" [attr.aria-label]="l.prev[cal()]" (click)="step(-1)" [innerHTML]="prevIcon"></button>
            <p class="week" data-testid="period-label" aria-live="polite">{{ periodLabel() }}</p>
            <button type="button" class="step" data-nav="next" [attr.aria-label]="l.next[cal()]" [disabled]="!canNext()" (click)="step(1)" [innerHTML]="nextIcon"></button>
            @if (!isCurrent()) {
              <button type="button" class="today" (click)="goToday()">{{ l.today }}</button>
            }
          }
        </div>


        <div class="totals">
          <div class="tile" data-total="pages">
            <span class="k">{{ l.pages }}</span>
            <span class="v">{{ totalNow().pages }}</span>
            @if (period() !== 'all') {
              <span class="d" [attr.title]="pagesDelta()">{{ pagesDelta() }}</span>
            }
          </div>
          <div class="tile" data-total="time">
            <span class="k">{{ l.time }}</span>
            <span class="v" [attr.title]="timeText()">{{ timeText() }}</span>
            @if (period() !== 'all') {
              <span class="d" [attr.title]="timeDelta()">{{ timeDelta() }}</span>
            }
          </div>
          <div class="tile" data-total="books">
            <span class="k">{{ l.books }}</span>
            <span class="v">{{ periodBookCount().read }}</span>
            <span class="d">{{ l.booksFinished(periodBookCount().finished) }}</span>
          </div>
        </div>
        @if (periodEmpty()) {
          @if (period() === 'all') {
            <p class="empty" data-testid="all-empty">{{ emptyText() }}</p>
          } @else {
            <div class="period-chart" data-testid="chart-card">
              <h3>{{ period() === 'week' ? l.dayByDay : l.heatTitle[heatPeriod()] }}</h3>
              <p class="empty">{{ emptyText() }}</p>
            </div>
          }
        } @else {
          <div class="activity-body">
            <div class="seg measure-seg" role="group" [attr.aria-label]="period() === 'all' ? l.split.measure : l.dayByDay">
              <button type="button" [attr.aria-pressed]="measure() === 'pages'" (click)="measure.set('pages')">{{ l.pages }}</button>
              <button type="button" [attr.aria-pressed]="measure() === 'time'" (click)="measure.set('time')">{{ l.time }}</button>
            </div>
            <div class="activity-visuals" [class.has-split]="period() !== 'all' && slices().length > 0">
              @if (period() !== 'all') {
                <div class="visual-pane chart-pane" data-testid="chart-card">
                  <h3>{{ period() === 'week' ? l.dayByDay : l.heatTitle[heatPeriod()] }}</h3>
                  @if (period() === 'week') {
                    <iqra-bar-chart
                      class="week-chart"
                      [bars]="bars()"
                      [unit]="measure()"
                      [label]="l.dayByDay"
                      [interactive]="true"
                      [selected]="selectedBar()"
                      (pick)="pickBar($event)"
                    />
                  } @else {
                    <iqra-heatmap
                      [period]="heatPeriod()"
                      [anchor]="shown()"
                      [weekStartsOn]="weekStartsOn()"
                      [days]="heatDays()"
                      [categories]="categories()"
                      [measure]="measure()"
                      [selected]="selectedDay()"
                      [scrollToEnd]="period() === 'year' && isCurrent()"
                      (pick)="pickDay($event)"
                    />
                  }
                  @if (dayRows(); as rows) {
                    <div class="day-detail" data-testid="day-detail">
                      <div class="day-head">
                        <button type="button" class="step" data-testid="day-prev" [attr.aria-label]="l.heat.prevDay" [disabled]="prevDay() === null" (click)="stepDay(-1)" [innerHTML]="prevIcon"></button>
                        <h3>{{ l.heat.readOn(selectedLabel()) }}</h3>
                        <button type="button" class="step" data-testid="day-next" [attr.aria-label]="l.heat.nextDay" [disabled]="nextDay() === null" (click)="stepDay(1)" [innerHTML]="nextIcon"></button>
                      </div>
                      @if (rows.length === 0) {
                        <p class="empty">{{ l.heat.noBooksThatDay }}</p>
                      }
                      <ul class="plist">
                        @for (r of rows; track r.id) {
                          <li>
                            <button type="button" class="progress-row" (click)="details.open(r.id, 'stats')">
                              <span class="bt" dir="auto">{{ r.title }}</span>
                              <span class="bs">{{ r.text }}</span>
                            </button>
                          </li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              }
              @if (slices().length > 0) {
                <div class="visual-pane breakdown-pane" data-testid="distribution">
                  <div class="breakdown-head">
                    <h3>{{ l.breakdownTitle }}</h3>
                    <button type="button" class="split" data-testid="split-toggle" [attr.data-split]="splitBy()"
                      [attr.aria-label]="l.split.switchTo(splitLabel(splitBy()), splitLabel(nextSplit()))" (click)="cycleSplit()">
                      {{ splitLabel(splitBy()) }}<span class="swap" aria-hidden="true">⇄</span>
                    </button>
                  </div>
                  <iqra-donut [slices]="slices()" [expanded]="otherOpen()" (expand)="otherOpen.set(true)" (collapse)="otherOpen.set(false)" />
                </div>
              }
            </div>
          </div>
        }
        </section>
        </div>
      }
      <iqra-goal-editor-sheet [open]="editorOpen()" [goal]="editing()" [categories]="categories()" [sessions]="sessionsRec() ?? []" [books]="books()" [weekStartsOn]="weekStartsOn()" (closed)="editorOpen.set(false)" />
    </section>
  `,
  styleUrl: './stats.desktop.css',
  styles: `
    .period-chart { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); }
    .activity-body { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); }
    .activity-visuals { display: grid; gap: 16px; }
    .visual-pane { min-width: 0; }
    .visual-pane > h3, .breakdown-head h3 { margin: 0; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .visual-pane > h3 { margin-bottom: 10px; }
    .breakdown-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
    .activity-visuals.has-split .breakdown-pane { padding-top: 14px; border-top: 1px solid var(--line); }
    .page { padding: 16px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    h1 { margin: 0; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .hdr { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; }
    .back { display: grid; place-items: center; width: 40px; height: 40px; margin-inline-start: -8px; border-radius: var(--radius-control); color: var(--fg); }
    .back:hover { background: var(--surface-2); }
    .back:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    :host-context([dir='rtl']) .back { transform: scaleX(-1); }
    .card { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-sm); }
    .card > h2:first-child { margin-top: 0; }
    h2 { margin: 24px 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .week.all { min-height: 40px; display: grid; place-items: center; }
    .week { flex: 1; min-width: 0; margin: 0; color: var(--muted); font-size: 14px; text-align: center; overflow-wrap: anywhere; }
    .nav { display: flex; align-items: center; gap: 4px; margin-bottom: 12px; }
    .step { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border: 0; border-radius: 12px; background: none; color: var(--fg); cursor: pointer; }
    .step:hover:not(:disabled) { background: var(--surface-2); }
    .step:disabled { opacity: .35; cursor: default; }
    .step:dir(rtl) svg { transform: scaleX(-1); }
    .today { flex: none; min-height: 40px; padding: 0 12px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--accent); font: 600 13px var(--ui); cursor: pointer; }
    .day-detail { margin-top: 12px; }
    .day-head { display: flex; align-items: center; gap: 4px; }
    .day-detail h3 { flex: 1; margin: 0; font-size: 14px; font-weight: 600; text-align: center; }
    .overview { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
    .note { margin: 6px 2px 0; color: var(--muted); font-size: 12px; }
    .tile .bar { margin-top: 6px; }
    .totals { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .totals .tile { padding: 10px 10px; min-width: 0; }
    .totals .tile > span { overflow-wrap: anywhere; }
    .totals .tile .d { line-height: 1.4; }
    .totals .v { font-size: 20px; }
    .period-chart > h3 { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .split { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 4px 12px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--accent); font: inherit; text-transform: inherit; letter-spacing: inherit; cursor: pointer; }
    .split:hover { background: var(--surface-2); }
    .swap { font-size: 13px; letter-spacing: 0; }
    .tile { display: grid; gap: 2px; padding: 12px 14px; border-radius: 14px; background: var(--surface-2); }
    .k { font-size: 12px; color: var(--muted); }
    .v { font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .d { font-size: 12px; color: var(--muted); }
    .state { margin: 16px 0; padding: 16px; border-radius: 14px; background: var(--surface-2); }
    .state-title { margin: 0 0 4px; font-weight: 600; }
    .state-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .empty { margin: 8px 0; color: var(--muted); font-size: 14px; line-height: 1.5; }
    ul { list-style: none; margin: 0; padding: 0; }
    .goal { padding: 4px 0 10px; border-bottom: 1px solid var(--line); }
    .goal-open, .progress-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; width: 100%; min-height: 44px; padding: 6px 2px; border: 0; background: none; color: var(--fg); font: 15px var(--ui); text-align: start; cursor: pointer; }
    .gs, .bs { color: var(--muted); font-size: 13px; }
    .progress-row { flex-direction: column; align-items: flex-start; gap: 2px; border-bottom: 1px solid var(--line); border-radius: 0; }
    .bt { font-weight: 500; overflow-wrap: anywhere; }
    .bar { display: block; height: 6px; border-radius: 3px; background: var(--surface-2); overflow: hidden; }
    .fill { display: block; height: 100%; background: var(--accent); }
    .add { margin-top: 10px; min-height: 40px; padding: 0 14px; border: 1px dashed var(--line); border-radius: 12px; background: none; color: var(--accent); font: 600 14px var(--ui); cursor: pointer; }
    .seg { display: flex; background: var(--surface-2); border: 1px solid var(--line); border-radius: 12px; padding: 3px; gap: 2px; margin-bottom: 8px; }
    .seg.periods { margin-bottom: 10px; }
    .seg button { flex: 1; min-height: 40px; border: 0; background: none; border-radius: 9px; font-size: 13px; font-weight: 500; color: var(--muted); }
    .seg button[aria-pressed="true"] { background: var(--surface); color: var(--fg); box-shadow: var(--shadow-sm); }
    .step:focus-visible, .today:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class StatsPage {
  protected readonly l = L;
  protected readonly goalCopy = L.goals;
  protected readonly title = COPY.nav.stats;
  protected readonly periods = PERIODS;
  protected readonly details = inject(BookDetailsService);

  protected readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);
  private readonly settings = inject(SettingsService);
  private readonly goalService = inject(GoalService);
  private readonly sanitizer = inject(DomSanitizer);

  // Icon markup comes from the static table in icons.ts, so bypassing the sanitizer is safe.
  protected readonly backIcon = this.sanitizer.bypassSecurityTrustHtml(icon('back', 22));
  protected readonly backLabel = translate('Back to profile', 'العودة إلى الملف الشخصي');
  protected readonly prevIcon = this.sanitizer.bypassSecurityTrustHtml(icon('chevL', 20));
  protected readonly nextIcon = this.sanitizer.bypassSecurityTrustHtml(icon('chevR', 20));

  private readonly sessionsQuery = this.repo.liveResult(() => this.db.sessions.filter((s) => !s.deleted).toArray());
  private readonly booksQuery = this.repo.liveResult(() => this.db.books.filter((b) => !b.deleted).toArray());
  private readonly categoriesQuery = this.repo.liveResult(() => this.db.categories.filter((c) => !c.deleted).sortBy('order'));
  protected readonly sessionsRec = this.sessionsQuery.value;
  private readonly booksRec = this.booksQuery.value;
  private readonly categoriesRec = this.categoriesQuery.value;

  constructor() {
    featureUsed('stats', 'open');
    const refresh = () => this.now.set(this.clock.now());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    this.watchLoading();
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.loadTimer);
      document.removeEventListener('visibilitychange', refresh);
    });
  }

  // ---- loading failures: the page shows an error with Retry instead of staying blank ----
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly timedOut = signal(false);
  /** A query failed, or loading has taken longer than LOAD_TIMEOUT_MS (a database that never opens never answers). */
  protected readonly failed = computed(
    () => this.timedOut() || this.sessionsQuery.error() !== null || this.booksQuery.error() !== null || this.categoriesQuery.error() !== null,
  );

  private watchLoading(): void {
    this.timedOut.set(false);
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.ready()) this.timedOut.set(true);
    }, LOAD_TIMEOUT_MS);
  }

  protected retry(): void {
    this.sessionsQuery.retry();
    this.booksQuery.retry();
    this.categoriesQuery.retry();
    this.watchLoading();
  }

  protected reloadApp(): void {
    location.reload();
  }

  protected readonly measure = signal<Measure>('pages');
  protected readonly editing = signal<Goal | null>(null);
  protected readonly editorOpen = signal(false);
  protected readonly categories = computed(() => this.categoriesRec() ?? []);
  protected readonly books = computed(() => this.booksRec() ?? []);

  protected readonly ready = computed(
    () => this.sessionsRec() !== undefined && this.booksRec() !== undefined && this.categoriesRec() !== undefined && this.goalService.goals()() !== undefined,
  );

  /** Refreshed every minute and when the app comes back to the front, so a screen left open follows midnight and the week rollover. */
  private readonly now = signal(this.clock.now());
  /** Wide web: one column (Overview, Goals, Activity, Breakdown) with richer goal cards. */
  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly weekStartsOn = computed(() => this.settings.settings().weekStartsOn);

  // ---- which period is shown ----
  protected readonly period = signal<ActivityPeriod>('week');
  /** The calendar period for the navigation helpers; All time never navigates, so 'year' is only a placeholder. */
  protected readonly cal = computed<Period>(() => {
    const p = this.period();
    return p === 'all' ? 'year' : p;
  });
  /** Any moment in the period being viewed; null follows the present. */
  private readonly anchor = signal<number | null>(null);
  protected readonly shown = computed(() => this.anchor() ?? this.now());
  private readonly bounds = computed(() => (this.period() === 'all' ? ALL_TIME : periodBounds(this.cal(), this.shown(), this.weekStartsOn())));
  /** The period just before the one shown. The day before its start is always inside it, whatever DST did. */
  private readonly prevBounds = computed(() =>
    this.period() === 'all' ? ALL_TIME : periodBounds(this.cal(), this.bounds().from - 1, this.weekStartsOn()),
  );
  protected readonly isCurrent = computed(() => this.period() === 'all' || isCurrentPeriod(this.cal(), this.shown(), this.now(), this.weekStartsOn()));
  protected readonly canNext = computed(() => this.period() !== 'all' && canGoNext(this.cal(), this.shown(), this.now(), this.weekStartsOn()));
  protected readonly heatPeriod = computed<'month' | 'year'>(() => (this.period() === 'year' ? 'year' : 'month'));

  protected readonly periodLabel = computed(() => {
    const { from, to } = this.bounds();
    const current = this.isCurrent();
    switch (this.period()) {
      case 'week': {
        const range = formatRange(from, to, appLanguage);
        return current ? L.thisWeek(range) : range;
      }
      case 'month': {
        const name = new Intl.DateTimeFormat(appLanguage, { month: 'long', year: 'numeric' }).format(from);
        return current ? L.thisMonth(name) : name;
      }
      case 'year': {
        const name = String(new Date(from).getFullYear());
        return current ? L.thisYear(name) : name;
      }
      case 'all': {
        const first = this.firstReading();
        if (first === null) return L.allTime.title;
        return L.allTime.since(new Intl.DateTimeFormat(appLanguage, { month: 'long', year: 'numeric' }).format(first));
      }
    }
  });

  protected readonly prevLabel = computed(() => (this.isCurrent() ? L.vsCurrent[this.cal()] : L.vsPast[this.cal()]));

  /** The day of the first counted session under the filters; null before any reading. */
  private readonly firstReading = computed(() => {
    const days = dayStats(this.sessions());
    if (days.length === 0) return null;
    const [y, m, d] = days[0].day.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  });

  protected setPeriod(period: ActivityPeriod): void {
    this.period.set(period);
    this.selectedDay.set(null);
  }

  protected step(delta: -1 | 1): void {
    if (delta > 0 && !this.canNext()) return;
    if (this.period() === 'all') return;
    const next = shiftPeriod(this.cal(), this.shown(), delta, this.weekStartsOn());
    this.anchor.set(next);
    this.selectedDay.set(null);
  }

  protected goToday(): void {
    this.anchor.set(null);
    this.selectedDay.set(null);
  }

  // ---- filters ----
  protected readonly categoryFilter = signal<ID | null>(null);
  protected readonly bookFilter = signal<ID[]>([]);
  protected readonly selectedBookIds = computed(() => {
    const live = new Set(this.books().map((book) => book.id));
    return this.bookFilter().filter((id) => live.has(id));
  });
  /** The filter with anything that has since been deleted taken off, so a hidden filter can never empty the screen. */
  private readonly filter = computed<HeatFilter>(() => {
    const categoryId = this.categoryFilter();
    return {
      categoryId: categoryId === UNCATEGORIZED || this.categories().some((c) => c.id === categoryId) ? categoryId : null,
      bookIds: this.selectedBookIds(),
    };
  });

  /** Sessions of books that still exist and pass the filter. */
  private readonly sessions = computed(() => filterSessions(this.sessionsRec() ?? [], this.books(), this.categories(), this.filter()));

  private static sum(days: { pages: number; ms: number }[]): { pages: number; ms: number } {
    return days.reduce((a, d) => ({ pages: a.pages + d.pages, ms: a.ms + d.ms }), { pages: 0, ms: 0 });
  }
  private readonly periodDays = computed(() => dayStats(this.sessions(), this.bounds()));
  protected readonly totalNow = computed(() => StatsPage.sum(this.periodDays()));
  private readonly totalBefore = computed(() => StatsPage.sum(dayStats(this.sessions(), this.prevBounds())));
  protected readonly periodEmpty = computed(() => this.totalNow().pages === 0 && this.totalNow().ms === 0);
  protected readonly emptyText = computed(() => {
    const period = this.period();
    if (period === 'all') return L.noData;
    if (!this.isCurrent()) return L.noReadingPast;
    return period === 'week' ? L.noReading : L.noReadingYet[period];
  });

  protected readonly timeText = computed(() => formatDuration(this.totalNow().ms));
  protected readonly pagesDelta = computed(() => {
    const diff = this.totalNow().pages - this.totalBefore().pages;
    const vs = this.prevLabel();
    return diff === 0 ? L.sameAsLast(vs) : diff > 0 ? L.morePages(diff, vs) : L.lessPages(-diff, vs);
  });
  protected readonly timeDelta = computed(() => {
    // Compare whole minutes so the text never says "+0 min".
    const diff = Math.floor(this.totalNow().ms / 60_000) - Math.floor(this.totalBefore().ms / 60_000);
    const vs = this.prevLabel();
    return diff === 0 ? L.sameAsLast(vs) : diff > 0 ? L.moreTime(formatDuration(diff * 60_000), vs) : L.lessTime(formatDuration(-diff * 60_000), vs);
  });

  protected readonly goalRows = computed(() => {
    const goals = this.goalService.goals()() ?? [];
    const books = this.booksRec() ?? [];
    const categories = this.categories();
    const live = new Set(categories.map((c) => c.id));
    return goals.map((goal) => {
      // A goal whose category is gone is left out of the maths.
      const gone = goal.categoryId !== null && !live.has(goal.categoryId);
      const range = goalRange(goalPeriod(goal), this.now(), this.weekStartsOn());
      const value = gone ? 0 : goalProgress(goal, this.sessions(), books, range).value;
      const fraction = gone || goal.target <= 0 ? 0 : Math.min(1, value / goal.target);
      const names = new Map(categories.map((c) => [c.id, c.name]));
      const scopeName = goal.categoryId === null ? L.allBooks : gone ? L.categoryGone : names.get(goal.categoryId)!;
      const period = goalPeriod(goal);
      const history = gone ? [] : goalHistory(goal, this.sessions(), books, this.now(), this.weekStartsOn()).map((h) => h.mark);
      return {
        goal,
        ...goalText(goal, value, categories),
        pct: Math.round(fraction * 100),
        sentence: goalSentence(goal.measure, goal.target, period, goal.categoryId === null ? null : scopeName),
        scopeName,
        valueText: L.goals.valueOf(amountText(goal.measure, value), amountText(goal.measure, goal.target)),
        ringText: goal.measure === 'books' ? `${Math.floor(value)}/${goal.target}` : `${Math.round(fraction * 100)}%`,
        pace: goalPace(goal, value, range, this.now()),
        end: periodEndText(period, range, this.now()),
        history,
        historyLabel: L.goals.historyLabel(history.filter((m) => m === 'hit').length, history.filter((m) => m !== 'none').length),
      };
    });
  });

  /** Books read and finished in the period shown, under the filters. */
  protected readonly periodBookCount = computed(() => {
    if (this.period() !== 'all') return periodBooks(this.sessions(), this.filteredBooks(), this.bounds());
    // All time also counts books started or finished before their reading was tracked in the app.
    const read = periodBooks(this.sessions(), this.filteredBooks(), ALL_TIME).read;
    return { read: Math.max(read, this.all().started), finished: this.all().finished };
  });

  // ---- distribution ----
  /** The reader's own choice of split, kept while the category filter stays the same. */
  private readonly splitChoice = signal<{ by: SplitBy; category: ID | null } | null>(null);
  /** By book when one category is filtered or only one category was read in the period, else by category. */
  private readonly autoSplit = computed<SplitBy>(() =>
    this.filter().categoryId || categoriesRead(this.sessions(), this.books(), this.categories(), this.bounds()).size <= 1 ? 'book' : 'category',
  );
  protected readonly splitBy = computed<SplitBy>(() => {
    const choice = this.splitChoice();
    return choice !== null && choice.category === this.filter().categoryId ? choice.by : this.autoSplit();
  });

  /** One switch cycles the grouping: book, then category, then genre, then book again. */
  private static readonly SPLIT_ORDER: readonly SplitBy[] = ['book', 'category', 'genre'];
  protected readonly nextSplit = computed<SplitBy>(() => {
    const order = StatsPage.SPLIT_ORDER;
    return order[(order.indexOf(this.splitBy()) + 1) % order.length];
  });

  protected splitLabel(by: SplitBy): string {
    return by === 'book' ? L.split.book : by === 'category' ? L.split.category : L.split.genre;
  }

  protected cycleSplit(): void {
    this.splitChoice.set({ by: this.nextSplit(), category: this.filter().categoryId ?? null });
  }

  /** "Other" opened into slices of its own; closes again whenever the grouping, period, measure or filter changes. */
  protected readonly otherOpen = linkedSignal({
    source: () => [this.splitBy(), this.period(), this.measure(), this.filter().categoryId, this.anchor()] as const,
    computation: () => false,
  });

  protected readonly slices = computed<DonutSlice[]>(() => {
    const by = this.splitBy();
    const categoryId = this.filter().categoryId;
    const forced = categoryId && categoryId !== UNCATEGORIZED ? categoryId : undefined;
    const max = this.otherOpen() ? Number.POSITIVE_INFINITY : undefined;
    const slices = distribution(this.sessions(), this.books(), this.categories(), this.bounds(), this.measure(), by, forced, max);
    const cats = new Map(this.categories().map((c) => [c.id, c]));
    const titles = new Map(this.books().map((b) => [b.id, b.title]));
    const otherColor = 'color-mix(in srgb, var(--muted) 35%, var(--surface))';
    // Up to eight categories keep their own colour, as on the heat map; otherwise slices take the chart palette in order.
    const ownCategoryColors = this.categories().length <= 8;
    const chart = (i: number) => `var(--chart-${(i % 12) + 1})`;
    const name = (key: ID | null): string =>
      by === 'book'
        ? (titles.get(key!) ?? '')
        : by === 'genre'
          ? (key === null ? L.split.noGenre : subjectLabel(key as BookSubject) || key)
          : key === null
            ? L.filters.uncategorized
            : (cats.get(key)?.name ?? '');
    return slices.map((s, i) => {
      if (s.key === 'other') return { key: 'other', label: L.split.other(s.count), pct: s.pct, color: otherColor, count: s.count };
      if (by === 'book' || by === 'genre') return { key: s.key ?? 'none', label: name(s.key), pct: s.pct, color: chart(i) };
      const cat = s.key === null ? undefined : cats.get(s.key);
      return {
        key: s.key ?? 'uncategorized',
        label: cat ? cat.name : L.filters.uncategorized,
        pct: s.pct,
        color: !ownCategoryColors ? chart(i) : cat ? `var(--cat-${categoryHue(cat.order)})` : 'var(--accent)',
      };
    });
  });

  protected readonly bars = computed<ChartBar[]>(() => {
    const byDay = new Map(this.periodDays().map((d) => [d.day, d]));
    const weekday = new Intl.DateTimeFormat(appLanguage, { weekday: 'narrow' });
    const long = new Intl.DateTimeFormat(appLanguage, { weekday: 'long' });
    return weekRange(this.shown(), this.weekStartsOn()).days.map((day) => {
      const [y, m, d] = day.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      const s = byDay.get(day) ?? { pages: 0, ms: 0 };
      const pages = this.measure() === 'pages';
      return {
        label: weekday.format(date),
        value: pages ? s.pages : s.ms / 60_000,
        tooltip: `${long.format(date)}: ${pages ? `${s.pages} ${L.pages.toLowerCase()}` : formatDuration(s.ms)}`,
      };
    });
  });

  // ---- heat map ----
  protected readonly heatDays = computed(() =>
    heatmapDays(this.sessions(), this.books(), this.categories(), this.bounds(), this.measure(), this.filter()),
  );
  protected readonly selectedDay = signal<string | null>(null);
  protected readonly selectedLabel = computed(() => dayLabel(this.selectedDay() ?? '', appLanguage));

  /** The days of the week shown, in bar order. */
  private readonly weekDays = computed(() => weekRange(this.shown(), this.weekStartsOn()).days);
  protected readonly selectedBar = computed(() => {
    const day = this.selectedDay();
    if (this.period() !== 'week' || day === null) return null;
    const i = this.weekDays().indexOf(day);
    return i < 0 ? null : i;
  });

  protected pickBar(index: number): void {
    const day = this.weekDays()[index];
    if (day !== undefined) this.pickDay(day);
  }

  /** Clicking the selected day again closes its list. */
  protected pickDay(day: string): void {
    this.selectedDay.set(this.selectedDay() === day ? null : day);
  }

  protected readonly prevDay = computed(() => this.neighbour(-1));
  protected readonly nextDay = computed(() => this.neighbour(1));
  private neighbour(delta: -1 | 1): string | null {
    const day = this.selectedDay();
    return day === null ? null : neighbourDay(day, delta, this.bounds());
  }

  /** Big previous/next buttons for touch, where the year's small blocks are hard to hit one by one. */
  protected stepDay(delta: -1 | 1): void {
    const next = this.neighbour(delta);
    if (next !== null) this.selectedDay.set(next);
  }

  /** The books read on the selected day; null when no day is selected. */
  protected readonly dayRows = computed(() => {
    const day = this.selectedDay();
    if (day === null) return null;
    const titles = new Map(this.books().map((b) => [b.id, b.title]));
    return booksOnDay(this.sessions(), day).map((r) => ({
      id: r.bookId,
      title: titles.get(r.bookId) ?? '',
      text: L.heat.bookRow(r.pages, formatDuration(r.ms)),
    }));
  });

  // ---- overview and all time ----
  protected readonly todayTiles = computed(() => todayOverview(this.sessions(), this.goalService.goals()() ?? [], this.now(), this.weekStartsOn()));
  /** Streaks are global: they ignore the filters and the period. */
  protected readonly streak = computed(() => streaks(this.sessionsRec() ?? [], this.now()));
  /** Live books that pass the filters. */
  private readonly filteredBooks = computed(() => {
    const categories = this.categories();
    const filter = this.filter();
    return this.books().filter((b) => matchesFilter(b, categories, filter));
  });
  protected readonly all = computed(() => allTime(this.sessions(), this.filteredBooks()));
}
