import { ChangeDetectionStrategy, Component, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { BadgeInbox } from '../communication/badge-inbox';
import { SubjectPromptService } from '../books/subject/subject-prompt.service';
import { translate } from '../core/app-language';
import { SettingsService } from '../core/settings.service';
import { SESSION_SUMMARY_COPY, sessionCount, sessionDuration } from '../reader/session-summary-copy';
import { SessionService, type CompletedReading } from '../reader/session.service';
import { ToastService } from '../ui/toast.service';
import { SheetComponent } from '../ui/sheet.component';
import { SPECIALS, TRACKS, badgeImage, type GlyphName, type TrackId } from './badge-catalog';
import { BadgeEmblemComponent } from './badge-emblem.component';
import { BADGES_COPY, SPECIAL_REQUIREMENT, levelRequirement } from './badges-copy';
import { BadgesService } from './badges.service';

export interface CelebratedBadge {
  id: string;
  name: string;
  description: string;
  level: number | 'special';
  enamel: TrackId | 'special';
  glyph: GlyphName;
  imageUrl?: string;
}

export function describeBadge(id: string): CelebratedBadge | null {
  const [kind, rest] = id.split(':');
  if (kind === 'special') {
    const s = SPECIALS.find((x) => x.id === rest);
    if (!s) return null;
    return { id, name: translate(s.en, s.ar), description: SPECIAL_REQUIREMENT[s.id](),
      level: 'special', enamel: 'special', glyph: s.glyph, imageUrl: badgeImage(s) };
  }
  const t = TRACKS.find((x) => x.id === kind);
  const level = Number(rest);
  const n = t?.levels[level - 1];
  if (!t || !n) return null;
  return { id, name: translate(n.en, n.ar), description: levelRequirement(t.id, level),
    level, enamel: t.id, glyph: t.glyph, imageUrl: badgeImage(n) };
}

/**
 * Shows badges earned during a reading session once the reader closes, never inside the reader. Each badge is
 * celebrated once on any device, because the celebrated ids sync with Settings.
 */
@Injectable({ providedIn: 'root' })
export class BadgeCelebrationService {
  private readonly badges = inject(BadgesService);
  private readonly inbox = inject(BadgeInbox);
  private readonly sessions = inject(SessionService);
  private readonly settings = inject(SettingsService);
  private readonly queue = signal<CelebratedBadge[]>([]);
  private readonly completed = signal<CompletedReading | undefined>(undefined);
  readonly summary = this.completed.asReadonly();
  private checking = Promise.resolve();
  readonly current = computed(() => this.queue());

  /** Starts watching for the end of reading sessions. Called once by the app shell. */
  watch(router: Router, destroyRef: DestroyRef): void {
    let inReader = router.url.startsWith('/read/');
    if (!inReader) {
      const pending = this.sessions.takeCompletion();
      if (pending) this.checking = this.check(pending);
    }
    const sub = router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const reading = e.urlAfterRedirects.startsWith('/read/');
      if (inReader && !reading) {
        const outcome = this.sessions.takeCompletion();
        this.checking = this.checking.then(() => this.check(outcome));
      }
      inReader = reading;
    });
    destroyRef.onDestroy(() => sub.unsubscribe());
  }

  async check(outcome?: Promise<CompletedReading | undefined>): Promise<void> {
    const badgeScope = this.inbox.scope();
    const summary = await outcome;
    try {
      const board = await this.badges.loadBoard();
      const fresh = (await this.badges.takeUncelebrated(board)).map(describeBadge).filter((b): b is CelebratedBadge => !!b);
      if (fresh.length) {
        this.queue.update((q) => [...q, ...fresh]);
        if (summary && badgeScope) this.inbox.record(badgeScope, fresh.map(badge => ({
          id: badge.id,
          earnedAt: board.earned.get(badge.id)!,
        })));
      }
    } catch (error) {
      console.warn('Could not check badges', error);
    }
    if (summary && this.settings.readingSummaryEnabled()) this.completed.set(summary);
  }

  hideSummary(): void {
    this.completed.set(undefined);
  }

  close(): void {
    this.hideSummary();
    this.queue.set([]);
  }
}

@Component({
  selector: 'iqra-badge-celebration',
  imports: [SheetComponent, BadgeEmblemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let list = shown();
    @let summary = shownSummary();
    <f-sheet [open]="list.length > 0 || !!summary"
      [title]="summary ? sessionCopy.title : list.length > 1 ? c.newBadges(list.length) : c.newBadgeEarned" (closed)="celebration.close()">
      @if (summary) {
        <section class="summary" data-testid="reading-session-summary">
          <p class="book-title" dir="auto">{{ summary.title }}</p>
          <dl>
            <div><dt>{{ sessionCopy.activeTime }}</dt><dd>{{ duration(summary.activeMs) }}</dd></div>
            <div><dt>{{ summary.format === 'epub' ? sessionCopy.sections : sessionCopy.pages }}</dt><dd>{{ count(summary.readCount) }}</dd></div>
          </dl>
          <p class="encouragement">{{ sessionCopy.encouragement }}</p>
        </section>
      }
      @if (list.length) {
        <div class="cele" [class.combined]="!!summary" data-testid="badge-celebration">
          @if (summary) { <h4>{{ list.length > 1 ? c.newBadges(list.length) : c.newBadgeEarned }}</h4> }
          <div class="glow">
            <iqra-badge-emblem [level]="list[0].level" [enamel]="list[0].enamel" [glyph]="list[0].glyph" [imageUrl]="list[0].imageUrl" [size]="summary ? 76 : 140" />
          </div>
          <p class="name">{{ list[0].name }}</p>
          <p class="desc">{{ list[0].description }}</p>
          @if (list.length > 1) {
            <div class="more">
              @for (b of list.slice(1); track b.id) {
                <span class="mini">
                  <iqra-badge-emblem [level]="b.level" [enamel]="b.enamel" [glyph]="b.glyph" [imageUrl]="b.imageUrl" [size]="48" />
                  <span>{{ b.name }}</span>
                </span>
              }
            </div>
          }
        </div>
      }
      @if (summary || list.length) {
        <div class="actions">
          @if (summary) {
            <button type="button" class="btn-ghost opt-out-button" [disabled]="saving()" (click)="turnOffSummary()">{{ sessionCopy.optOut }}</button>
          }
          <button type="button" [class.btn-primary]="!list.length" [class.btn-ghost]="list.length" (click)="celebration.close()">{{ c.done }}</button>
          @if (list.length) {
            <button type="button" class="btn-primary" (click)="open()">{{ c.viewBadges }}</button>
          }
        </div>
      }
      @if (summary) {
        <p class="opt-out-hint">{{ sessionCopy.optOutHint }}</p>
      }
    </f-sheet>
  `,
  styles: `
    .book-title { margin: 0 0 10px; font-size: 15px; font-weight: 600; }
    .summary dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 0; }
    .summary dl div { display: flex; flex-direction: column-reverse; gap: 2px; padding: 10px 12px; background: var(--surface-2); border-radius: var(--radius-control); }
    dt, .opt-out-hint { color: var(--muted); font-size: 13px; }
    dd { margin: 0; color: var(--fg); font-size: 21px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .encouragement { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
    .combined { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
    .combined h4 { margin: 0 0 3px; font-size: 14px; }
    .combined .name { margin-top: 3px; font-size: 18px; }
    .combined .desc { margin-top: 5px; font-size: 14px; }
    .opt-out-hint { margin: 4px 0 0; text-align: end; }
    .actions .opt-out-button { color: var(--accent); }
    .cele { display: flex; flex-direction: column; align-items: center; text-align: center; }
    .glow { padding: 8px; border-radius: 50%; background: radial-gradient(circle, rgba(233, 185, 71, .28), transparent 70%); animation: pop .5s ease-out; }
    @keyframes pop { from { transform: scale(.7); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .glow { animation: none; } }
    .name { margin: 10px 0 0; font-family: var(--book); font-size: 22px; font-weight: 600; }
    .desc { margin: 10px 0 0; line-height: 1.6; }
    .more { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 14px; }
    .mini { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 72px; font-size: 11.5px; color: var(--muted); }
    .btn-primary { min-height: 40px; border: 0; border-radius: 12px; padding: 10px 18px; background: var(--accent); color: var(--accent-fg); font: inherit; font-weight: 600; cursor: pointer; }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; align-self: stretch; margin-top: 18px; }
    .btn-ghost { border: 0; background: none; color: var(--muted); font: inherit; min-height: 40px; padding: 0 12px; cursor: pointer; }
  `,
})
export class BadgeCelebrationComponent {
  protected readonly celebration = inject(BadgeCelebrationService);
  private readonly router = inject(Router);
  private readonly subjectPrompt = inject(SubjectPromptService);
  protected readonly c = BADGES_COPY;
  protected readonly sessionCopy = SESSION_SUMMARY_COPY;
  protected readonly duration = sessionDuration;
  protected readonly count = sessionCount;
  protected readonly saving = signal(false);
  private readonly settings = inject(SettingsService);
  private readonly toast = inject(ToastService);
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  // The finished-book subject question and the celebration each need their own turn.
  private readonly waiting = computed(() => this.url().startsWith('/read/') || !!this.subjectPrompt.book());
  protected readonly shown = computed(() => this.waiting() ? [] : this.celebration.current());

  protected readonly shownSummary = computed(() => this.waiting() ? undefined : this.celebration.summary());

  protected async turnOffSummary(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await this.settings.update({ showReadingSessionSummary: false });
      this.celebration.hideSummary();
    } catch {
      this.toast.show(SESSION_SUMMARY_COPY.saveError);
    } finally {
      this.saving.set(false);
    }
  }

  constructor() {
    this.celebration.watch(this.router, inject(DestroyRef));
  }

  protected open(): void {
    this.celebration.close();
    void this.router.navigateByUrl('/profile/badges');
  }
}
