import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { icon } from '../ui/icons';
import { ViewportLayout } from '../core/viewport-layout';
import { COPY } from '../ui/copy';
import { RouterLink } from '@angular/router';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { Repo } from '../core/repo';
import { SettingsService } from '../core/settings.service';
import { GoalService } from '../stats/goal.service';
import { goalText } from '../stats/goal-text';
import { nextGoal } from '../stats/next-goal';
import { todayOverview } from '../stats/overview';
import { STATS_COPY } from '../stats/stats-copy';
import { streaks } from '../stats/streaks';
import { PROFILE_COPY } from './profile-copy';

/** Profile's reading summary: the Stats overview (today and streaks, over all books) and the next goal, with a link to all stats. */
@Component({
  selector: 'iqra-profile-summary',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card" data-testid="profile-summary" aria-labelledby="summary-title">
      <div class="head">
        <h2 id="summary-title">{{ l.overview.title }}</h2>
        <a class="more" routerLink="/profile/stats" data-testid="all-stats">{{ wide() ? statsLabel : c.allStats }}<span class="forward" [innerHTML]="forwardIcon"></span></a>
      </div>
      <div class="tiles">
        @for (t of tiles(); track t.key) {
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
      @if (goal() || ready()) {
        <div class="goals">
          @if (wide()) { <h2>{{ l.goalsTitle }}</h2> }
          @if (goal(); as g) {
            <div class="goal" data-testid="next-goal" [attr.data-reached]="g.reached ? '' : null">
              <div class="goal-line">
                <span class="gl" dir="auto">{{ g.text }}</span>
                <span class="tag">{{ g.reached ? c.goalReached : c.nextGoal }}</span>
              </div>
              <span class="gs" dir="auto">{{ g.scope }}</span>
              <span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="g.pct" [attr.aria-label]="g.text + ', ' + g.scope">
                <span class="fill" [style.width.%]="g.pct"></span>
              </span>
            </div>
          } @else {
            <a class="set-goal" routerLink="/profile/stats" data-testid="set-goal">{{ c.setGoal }}</a>
          }
        </div>
      }
    </section>
  `,
  styleUrl: './profile-summary.desktop.css',
  styles: `
    .card { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    h2 { margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .more, .set-goal { display: inline-flex; align-items: center; min-height: 40px; padding: 0 6px; border-radius: 10px; color: var(--accent); font-weight: 600; font-size: 14px; text-decoration: none; }
    .more { gap: 4px; }
    .forward { display: inline-flex; flex: none; }
    :host-context([dir="rtl"]) .forward { transform: scaleX(-1); }
    .more:hover, .set-goal:hover { background: var(--surface-2); }
    .more:focus-visible, .set-goal:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .tile { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 10px 12px; border-radius: 12px; background: var(--surface-2); }
    .k { font-size: 12px; color: var(--muted); }
    .v { font-size: 20px; font-weight: 600; }
    .d { font-size: 12px; color: var(--muted); }
    .bar { display: block; height: 6px; margin-top: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
    .fill { display: block; height: 100%; background: var(--accent); }
    .goal { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
    .goal-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .gl { font-weight: 600; font-size: 14px; }
    .tag { flex: none; font-size: 12px; color: var(--muted); }
    .gs { display: block; font-size: 12px; color: var(--muted); }
    .set-goal { margin-top: 8px; }
  `,
})
export class ProfileSummaryComponent {
  protected readonly l = STATS_COPY;
  protected readonly forwardIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('chevR', 16));
  protected readonly wide = inject(ViewportLayout).wideWeb;
  protected readonly statsLabel = COPY.nav.stats;
  protected readonly c = PROFILE_COPY;
  private readonly repo = inject(Repo);
  private readonly db = inject(DB);
  private readonly settings = inject(SettingsService);
  private readonly goalService = inject(GoalService);
  private readonly clock = inject(CLOCK);
  /** Refreshed every minute and when the app comes back, so today and the streak roll over at midnight. */
  private readonly now = signal(this.clock.now());

  constructor() {
    const refresh = () => this.now.set(this.clock.now());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    });
  }

  private readonly sessions = this.repo.liveResult(() => this.db.sessions.filter((s) => !s.deleted).toArray()).value;
  private readonly books = this.repo.liveResult(() => this.db.books.filter((b) => !b.deleted).toArray()).value;
  private readonly categories = this.repo.liveResult(() => this.db.categories.filter((c) => !c.deleted).toArray()).value;
  private readonly goals = this.goalService.goals();
  private readonly weekStartsOn = computed(() => this.settings.settings().weekStartsOn);

  protected readonly ready = computed(() => this.sessions() !== undefined && this.goals() !== undefined && this.categories() !== undefined && this.books() !== undefined);
  protected readonly tiles = computed(() => todayOverview(this.sessions() ?? [], this.goals() ?? [], this.now(), this.weekStartsOn()));
  protected readonly streak = computed(() => streaks(this.sessions() ?? [], this.now()));
  protected readonly goal = computed(() => {
    const categories = this.categories() ?? [];
    const next = nextGoal({ goals: this.goals() ?? [], categories, sessions: this.sessions() ?? [], books: this.books() ?? [], now: this.now(), weekStartsOn: this.weekStartsOn() });
    return next && { ...goalText(next.goal, next.value, categories), pct: next.pct, reached: next.reached };
  });
}
