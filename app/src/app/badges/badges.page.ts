import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { translate } from '../core/app-language';
import { DB } from '../core/db';
import { Repo } from '../core/repo';
import { SubjectPromptService } from '../books/subject/subject-prompt.service';
import { isSubject } from '../books/subject/subjects';
import { BackLinkDirective } from '../ui/back-link.directive';
import { icon } from '../ui/icons';
import { SheetComponent } from '../ui/sheet.component';
import { GROUPS, badgeImage, specialBadgeId, trackBadgeId, type SpecialEntry, type TrackEntry, type TrackGroup } from './badge-catalog';
import { BadgeEmblemComponent, type BadgeState } from './badge-emblem.component';
import { THRESHOLDS, type SpecialResult, type TrackResult } from './badge-rules';
import { BADGES_COPY, SPECIAL_REQUIREMENT, formatEarnedDate, levelRequirement, measureText } from './badges-copy';
import { BadgesService, nextLevel } from './badges.service';

const LEVELS = [1, 2, 3, 4, 5, 6] as const;

type Selection =
  | { kind: 'track'; entry: TrackEntry; result: TrackResult; level: number }
  | { kind: 'special'; entry: SpecialEntry; result: SpecialResult };

/** The badges page: one card per track with its six levels, then the special badges. */
@Component({
  selector: 'iqra-badges-page',
  imports: [BackLinkDirective, SheetComponent, BadgeEmblemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hdr">
        <a class="back" iqraBack="/profile" data-testid="badges-back" [attr.aria-label]="backLabel" [innerHTML]="backIcon"></a>
        <h1>{{ c.title }}</h1>
        <button type="button" class="about" data-testid="badges-about" [attr.aria-label]="c.about" (click)="aboutOpen.set(true)">!</button>
      </header>

      @if (board(); as b) {
        @for (g of groups; track g.id) {
          @let cards = tracksIn(g.id);
          @if (cards.length) {
            <h2 class="group">{{ translate(g.en, g.ar) }}</h2>
            @for (t of cards; track t.entry.id) {
              @let next = nextOf(t.result);
              <article class="card" [attr.data-testid]="'track-' + t.entry.id">
                <div class="card-head">
                  <h3>{{ name(t.entry.levels[5]) }}</h3>
                  <span class="lvl">{{ t.result.level ? c.level(t.result.level) : c.noLevel }}</span>
                </div>
                <div class="row">
                  @for (l of levels; track l) {
                    <button type="button" class="slot" [attr.aria-label]="name(t.entry.levels[l - 1]) + ', ' + stateLabel(stateOf(t.result, l))"
                      (click)="select({ kind: 'track', entry: t.entry, result: t.result, level: l })">
                      <iqra-badge-emblem [level]="l" [enamel]="t.entry.id" [glyph]="t.entry.glyph" [state]="stateOf(t.result, l)"
                        [imageUrl]="img(t.entry.levels[l - 1])" [size]="82" />
                      @if (isNew(trackId(t.entry, l))) {
                        <span class="new" data-testid="badge-new">{{ c.newBadge }}</span>
                      }
                    </button>
                  }
                </div>
                @if (next) {
                  <div class="progress">
                    <span class="bar"><span [style.width.%]="next.fraction * 100"></span></span>
                    <span class="ptext">{{ c.nextLevel(whole(t.entry.id, next.value), measure(t.entry.id, next.target)) }}</span>
                  </div>
                }
                @if ((t.entry.id === 'horizons' || t.entry.id === 'specialist') && missingSubjects().length) {
                  <p class="missing">
                    {{ c.missingSubjects(missingSubjects().length) }}
                    <button type="button" class="link" data-testid="add-subjects" (click)="askSubjects()">{{ c.addSubjects }}</button>
                  </p>
                }
              </article>
            }
          }
        }

        @if (b.specials.length) {
          <h2 class="group">{{ c.specials }}</h2>
          <article class="card" data-testid="track-specials">
            <div class="row">
              @for (s of b.specials; track s.entry.id) {
                <button type="button" class="slot" [attr.aria-label]="name(s.entry) + ', ' + stateLabel(s.result.earnedAt !== undefined ? 'earned' : 'locked')"
                  (click)="select({ kind: 'special', entry: s.entry, result: s.result })">
                  <iqra-badge-emblem level="special" enamel="special" [glyph]="s.entry.glyph" [imageUrl]="img(s.entry)"
                    [state]="s.result.earnedAt !== undefined ? 'earned' : 'locked'" [size]="82" />
                  @if (!img(s.entry)) {
                    <span class="sname">{{ name(s.entry) }}</span>
                  }
                  @if (isNew(specialId(s.entry))) {
                    <span class="new" data-testid="badge-new">{{ c.newBadge }}</span>
                  }
                </button>
              }
            </div>
          </article>
        }
      }
    </section>

    <f-sheet [open]="aboutOpen() || introOpen()" [title]="c.about" (closed)="closeAbout()">
      <div class="about-body" data-testid="badges-intro">
        <p class="motto">{{ c.motto }}</p>
        <p>{{ c.aboutBody }}</p>
        @if (introOpen() && priorCount()) {
          <div class="prior">
            <div class="prior-row" aria-hidden="true">
              @for (p of priorPreview(); track p.key) {
                <iqra-badge-emblem [level]="p.level" [enamel]="p.enamel" [glyph]="p.glyph" [imageUrl]="p.imageUrl" [size]="48" />
              }
            </div>
            <p>{{ c.priorEarned(priorCount()) }}</p>
          </div>
        }
        <div class="actions">
          <button type="button" class="btn-primary" (click)="closeAbout()">{{ introOpen() ? c.start : c.close }}</button>
        </div>
      </div>
    </f-sheet>

    @let sel = selected();
    <f-sheet [open]="!!sel" [title]="sel ? selName(sel) : ''" (closed)="selected.set(null)">
      @if (sel) {
        <div class="detail" data-testid="badge-detail">
          @if (sel.kind === 'track') {
            <iqra-badge-emblem [level]="sel.level" [enamel]="sel.entry.id" [glyph]="sel.entry.glyph"
              [state]="stateOf(sel.result, sel.level) === 'earned' ? 'earned' : 'next'" [imageUrl]="img(sel.entry.levels[sel.level - 1])" [size]="176" />
            <p class="other-name">{{ otherName(sel.entry.levels[sel.level - 1]) }}</p>
            <p class="track-line">{{ name(sel.entry.levels[5]) }} · {{ c.level(sel.level) }}</p>
            <p class="earned-line">{{ earnedLine(sel.result.earnedAt[sel.level - 1]) }}</p>
            <h4>{{ c.howToEarn }}</h4>
            <p>{{ requirement(sel) }}</p>
            @if (sel.result.earnedAt[sel.level - 1] === undefined) {
              @let p = progressTo(sel.result, sel.level);
              <div class="progress">
                <span class="bar"><span [style.width.%]="p.fraction * 100"></span></span>
                <span class="ptext">{{ c.nextLevel(whole(sel.entry.id, p.value), measure(sel.entry.id, p.target)) }}</span>
              </div>
            }
            <h4>{{ c.ladder }}</h4>
            <div class="ladder">
              @for (l of levels; track l) {
                <button type="button" class="rung" [attr.aria-pressed]="l === sel.level" [attr.aria-label]="name(sel.entry.levels[l - 1])"
                  (click)="select({ kind: 'track', entry: sel.entry, result: sel.result, level: l })">
                  <iqra-badge-emblem [level]="l" [enamel]="sel.entry.id" [glyph]="sel.entry.glyph" [state]="stateOf(sel.result, l)"
                    [imageUrl]="img(sel.entry.levels[l - 1])" [size]="48" />
                </button>
              }
            </div>
          } @else {
            <iqra-badge-emblem level="special" enamel="special" [glyph]="sel.entry.glyph" [imageUrl]="img(sel.entry)"
              [state]="sel.result.earnedAt !== undefined ? 'earned' : 'next'" [size]="176" />
            <p class="other-name">{{ otherName(sel.entry) }}</p>
            <p class="earned-line">{{ earnedLine(sel.result.earnedAt) }}</p>
            <h4>{{ c.howToEarn }}</h4>
            <p>{{ requirement(sel) }}</p>
          }
          <div class="actions">
            <button type="button" class="btn-primary" (click)="selected.set(null)">{{ c.done }}</button>
          </div>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .page { padding: 16px var(--gutter) 28px; max-width: 760px; margin: 0 auto; }
    .hdr { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; }
    h1 { flex: 1; margin: 0; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .back { display: grid; place-items: center; width: 40px; height: 40px; margin-inline-start: -8px; border-radius: var(--radius-control); color: var(--fg); }
    .back:hover { background: var(--surface-2); }
    :host-context([dir='rtl']) .back { transform: scaleX(-1); }
    .about {
      flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%;
      border: 1.5px solid var(--ochre, var(--accent)); background: var(--surface); color: var(--ochre-fg, var(--accent));
      font: 700 16px var(--ui); cursor: pointer;
    }
    .about:hover { background: var(--surface-2); }
    .about:focus-visible, .back:focus-visible, .slot:focus-visible, .rung:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .group { margin: 22px 2px 8px; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .card { margin-top: 10px; padding: 12px 12px 14px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 0 4px; }
    h3 { margin: 0; font-size: 16px; font-weight: 600; }
    .lvl { flex: none; color: var(--muted); font-size: 12.5px; }
    /* Four badges show on a phone; the rest scroll sideways. Wide screens fit all six. */
    .row {
      display: grid; grid-auto-flow: column; grid-auto-columns: minmax(80px, 1fr); gap: 2px; margin: 8px -6px 0; padding: 2px 6px;
      overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; overscroll-behavior-x: contain;
    }
    .row::-webkit-scrollbar { display: none; }
    .slot { position: relative; display: grid; place-items: center; min-height: 80px; scroll-snap-align: start; padding: 2px 0; border: 0; border-radius: 12px; background: none; cursor: pointer; }
    .slot:hover { background: var(--surface-2); }
    .new {
      position: absolute; top: -2px; inset-inline-end: 0; padding: 1px 6px; border-radius: 999px;
      background: var(--accent); color: var(--accent-fg, #fff); font-size: 10.5px; font-weight: 700; line-height: 1.5;
    }
    .progress { display: flex; align-items: center; gap: 10px; margin: 10px 4px 0; }
    .bar { flex: 1; height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
    .bar > span { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
    .ptext { flex: none; color: var(--muted); font-size: 12.5px; }
    .missing { margin: 10px 4px 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
    .link { border: 0; background: none; padding: 0 4px; color: var(--accent); font: inherit; font-weight: 600; cursor: pointer; }
    .sname { margin-top: 2px; text-align: center; font-size: 11px; color: var(--muted); line-height: 1.3; }
    .about-body p { line-height: 1.75; margin: 0 0 12px; }
    .motto { font-family: var(--book); font-size: 18px; font-weight: 600; color: var(--fg); }
    .prior { margin-top: 6px; padding: 12px; border-radius: 14px; background: var(--surface-2); }
    .prior p { margin: 8px 0 0; }
    .prior-row { display: flex; flex-wrap: wrap; gap: 4px; }
    .btn-primary { min-height: 40px; border: 0; border-radius: 12px; padding: 10px 18px; background: var(--accent); color: var(--accent-fg); font: inherit; font-weight: 600; cursor: pointer; }
    .actions { display: flex; justify-content: flex-end; margin-top: 16px; }
    .detail { display: flex; flex-direction: column; align-items: center; text-align: center; }
    .detail h4 { align-self: stretch; margin: 18px 0 6px; text-align: start; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .detail > p { align-self: stretch; margin: 0; text-align: start; line-height: 1.6; }
    .detail > .other-name, .detail > .track-line, .detail > .earned-line { text-align: center; }
    .other-name { color: var(--muted); font-size: 13px; margin-top: 4px !important; }
    .track-line { margin-top: 8px !important; font-weight: 600; }
    .earned-line { margin-top: 4px !important; color: var(--muted); font-size: 13px; }
    .detail .progress { align-self: stretch; margin: 10px 0 0; }
    .detail .actions { align-self: stretch; }
    .ladder { display: flex; justify-content: space-between; align-self: stretch; }
    .rung { border: 0; border-radius: 10px; background: none; padding: 4px; cursor: pointer; }
    .rung[aria-pressed='true'] { background: var(--accent-soft, var(--surface-2)); }
  `,
})
export class BadgesPage {
  private readonly badges = inject(BadgesService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly subjectPrompt = inject(SubjectPromptService);

  protected readonly c = BADGES_COPY;
  protected readonly img = badgeImage;
  protected readonly translate = translate;
  protected readonly groups = GROUPS;
  protected readonly levels = LEVELS;
  protected readonly backIcon = this.sanitizer.bypassSecurityTrustHtml(icon('back', 22));
  protected readonly backLabel = translate('Back to profile', 'العودة إلى الملف الشخصي');

  protected readonly board = this.badges.board;
  protected readonly aboutOpen = signal(false);
  protected readonly introOpen = signal(false);
  protected readonly selected = signal<Selection | null>(null);
  /** Badges new on this visit. They keep the marker until the reader leaves the page. */
  private readonly newIds = signal<ReadonlySet<string>>(new Set());
  private snapshotTaken = false;

  private readonly books = this.repo.live(() => this.db.books.filter((b) => !b.deleted).toArray());
  protected readonly missingSubjects = computed(() => (this.books() ?? []).filter((b) => b.status === 'finished' && !isSubject(b.subject)));

  protected readonly priorCount = computed(() => this.board()?.earned.size ?? 0);
  protected readonly priorPreview = computed(() => {
    const b = this.board();
    if (!b) return [];
    const out: { key: string; level: number | 'special'; enamel: TrackEntry['id'] | 'special'; glyph: TrackEntry['glyph']; imageUrl?: string }[] = [];
    for (const t of b.tracks) if (t.result.level) out.push({ key: t.entry.id, level: t.result.level, enamel: t.entry.id, glyph: t.entry.glyph, imageUrl: badgeImage(t.entry.levels[t.result.level - 1]) });
    for (const s of b.specials) if (s.result.earnedAt !== undefined) out.push({ key: s.entry.id, level: 'special', enamel: 'special', glyph: s.entry.glyph, imageUrl: badgeImage(s.entry) });
    return out.slice(0, 8);
  });

  constructor() {
    // Once the badges load: remember which are new on this visit, mark them seen, and show the introduction the first time.
    effect(() => {
      const b = this.board();
      if (!b || this.snapshotTaken) return;
      this.snapshotTaken = true;
      untracked(() => {
        const viewed = this.badges.viewed();
        this.newIds.set(new Set([...b.earned.keys()].filter((id) => !viewed.has(id))));
        void this.badges.markViewed(b.earned.keys());
        if (!this.badges.introSeen()) this.introOpen.set(true);
      });
    });
  }

  protected tracksIn(group: TrackGroup) {
    return this.board()?.tracks.filter((t) => t.entry.group === group) ?? [];
  }

  protected name(n: { ar: string; en: string }): string {
    return translate(n.en, n.ar);
  }

  protected otherName(n: { ar: string; en: string }): string {
    return translate(n.ar, n.en);
  }

  protected selName(sel: Selection): string {
    return sel.kind === 'track' ? this.name(sel.entry.levels[sel.level - 1]) : this.name(sel.entry);
  }

  protected trackId(entry: TrackEntry, level: number): string {
    return trackBadgeId(entry.id, level);
  }

  protected specialId(entry: SpecialEntry): string {
    return specialBadgeId(entry.id);
  }

  protected isNew(id: string): boolean {
    return this.newIds().has(id);
  }

  protected stateOf(result: TrackResult, level: number): BadgeState {
    if (result.earnedAt[level - 1] !== undefined) return 'earned';
    return level === result.level + 1 ? 'next' : 'locked';
  }

  protected stateLabel(state: BadgeState): string {
    return state === 'earned' ? translate('earned', 'مكتسب') : state === 'next' ? translate('next', 'التالي') : this.c.locked;
  }

  protected nextOf(result: TrackResult) {
    return nextLevel(result);
  }

  protected progressTo(result: TrackResult, level: number) {
    const target = THRESHOLDS[result.track][level - 1];
    return { value: result.value, target, fraction: Math.max(0, Math.min(1, result.value / target)) };
  }

  /** The current value as a bare number. */
  protected whole(track: TrackEntry['id'], value: number): string {
    return String(track === 'hours' ? Math.floor(value) : Math.round(value));
  }

  protected measure(track: TrackEntry['id'], value: number): string {
    return measureText(track, value);
  }

  protected requirement(sel: Selection): string {
    return sel.kind === 'track' ? levelRequirement(sel.entry.id, sel.level) : SPECIAL_REQUIREMENT[sel.entry.id]();
  }

  protected earnedLine(at: number | undefined): string {
    return at === undefined ? this.c.notEarned : this.c.earnedOn(formatEarnedDate(at));
  }

  protected select(sel: Selection): void {
    this.selected.set(sel);
  }

  protected askSubjects(): void {
    this.subjectPrompt.askAll(this.missingSubjects());
  }

  protected closeAbout(): void {
    if (this.introOpen()) {
      this.introOpen.set(false);
      void this.badges.finishIntro(this.board()?.earned.keys() ?? []);
    }
    this.aboutOpen.set(false);
  }
}
