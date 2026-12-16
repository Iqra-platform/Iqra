import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { AuthApi } from '../auth/auth.service';
import { SyncEngine } from '../sync/sync-engine';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { badgeImage, type TrackId } from '../badges/badge-catalog';
import { PROFILE_COPY } from './profile-copy';
import { ProfileSummaryComponent } from './profile-summary.component';
import { BadgeEmblemComponent } from '../badges/badge-emblem.component';
import { BadgesService } from '../badges/badges.service';
import { describeBadge } from '../badges/badge-celebration';
import { appLanguage, translate } from '../core/app-language';
import { Communication } from '../communication/communication';
import { CLOCK } from '../core/clock';
import { ViewportLayout } from '../core/viewport-layout';
import { relativeTime } from '../notes/relative-time';

/** How many of the newest badges the wide badges card tags as Latest. */
const LATEST = 3;

/** The Profile tab: who is signed in, a gear to Settings, the reading summary and the badges to come. */
@Component({
  selector: 'iqra-profile-page',
  imports: [RouterLink, ProfileSummaryComponent, BadgeEmblemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hdr">
        @if (picture(); as src) {
          <img class="avatar" data-testid="avatar" [src]="src" alt="" referrerpolicy="no-referrer" width="52" height="52" />
        } @else {
          <span class="avatar initial" data-testid="avatar" aria-hidden="true">{{ initial() }}</span>
        }
        <div class="who">
          <h1 data-testid="profile-name"><bdi>{{ name() }}</bdi></h1>
          @if (email(); as address) {
            <p class="email" data-testid="profile-email"><bdi>{{ address }}</bdi></p>
          }
          <p class="sync" role="status" data-testid="profile-sync">{{ syncText() }}</p>
        </div>
        <a class="gear" routerLink="/settings" data-testid="open-settings" [attr.aria-label]="c.settings" [innerHTML]="gearIcon"></a>
      </header>

      <iqra-profile-summary />
      @if (communication.contact()) {
        <a class="card contact-link" routerLink="/profile/contact">{{ contactLabel }}</a>
      }

      @if (wide()) {
        <section class="card badges wide-badges" data-testid="badges-card" aria-labelledby="badges-title">
          <div class="head">
            <h2 id="badges-title">{{ c.badges }}</h2>
            <span class="earned-n">{{ earnedText() }}</span>
            <a class="all" routerLink="/profile/badges" data-testid="open-badges">{{ c.allBadges }}<span class="forward" [innerHTML]="forwardIcon"></span></a>
          </div>
          @if (badgeTiles().length) {
            <ul class="tiles" data-testid="earned-badges">
              @for (b of badgeTiles(); track b.key) {
                <li class="tile" [class.latest]="b.latest" [attr.data-latest]="b.latest || null">
                  <iqra-badge-emblem [level]="b.level" [enamel]="b.enamel" [glyph]="b.glyph" [imageUrl]="b.imageUrl" [size]="56" />
                  <bdi class="tile-name">{{ b.name }}</bdi>
                  <span class="tile-when">@if (b.latest) { <span class="tag">{{ c.latestTag }}</span> }{{ b.when }}</span>
                </li>
              }
            </ul>
          } @else {
            <p class="body">{{ c.badgesBody }}</p>
          }
        </section>
      } @else {
      <a class="card badges" routerLink="/profile/badges" data-testid="open-badges" aria-labelledby="badges-title">
        <div class="head">
          <h2 id="badges-title">{{ c.badges }}</h2>
          <span class="count">{{ earnedText() }}<span class="forward" [innerHTML]="forwardIcon"></span></span>
        </div>
        <div class="slots" aria-hidden="true">
          @for (b of topBadges(); track b.key) {
            <iqra-badge-emblem [level]="b.level" [enamel]="b.enamel" [glyph]="b.glyph" [imageUrl]="b.imageUrl" [size]="48" />
          } @empty {
            @for (i of slots; track i) {
              <span class="slot" [innerHTML]="slotIcon"></span>
            }
          }
        </div>
        <p class="body">{{ c.badgesBody }}</p>
      </a>
      }
    </section>
  `,
  styleUrl: './profile.desktop.css',
  styles: `
    .contact-link { display: flex; align-items: center; min-height: 44px; margin-block: 12px; padding-inline: 14px; color: var(--accent); }
    .page { padding: 20px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    .hdr { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px; }
    .avatar { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; background: var(--surface-2); }
    .initial { display: grid; place-items: center; background: var(--accent); color: var(--accent-fg); font-size: 22px; font-weight: 600; }
    .who { flex: 1; min-width: 0; }
    h1 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
    .email { margin: 2px 0 0; color: var(--muted); font-size: 14px; overflow-wrap: anywhere; }
    .sync { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
    .gear { display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); }
    .gear:hover { background: var(--surface-2); }
    .gear:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .card { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    h2 { margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    a.card { display: block; color: inherit; text-decoration: none; }
    a.card:hover { background: var(--surface-2); }
    a.card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .count { display: inline-flex; align-items: center; gap: 4px; flex: none; color: var(--accent); font-size: 13px; font-weight: 600; }
    .forward { display: inline-flex; }
    :host-context([dir="rtl"]) .forward { transform: scaleX(-1); }
    .slots { display: flex; gap: 10px; }
    .slot { display: grid; place-items: center; width: 48px; height: 48px; border: 1.5px dashed var(--line); border-radius: 50%; color: var(--muted); opacity: .7; }
    .body { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
  `,
})
export class ProfilePage {
  protected readonly communication = inject(Communication);
  protected readonly contactLabel = translate('Contact us', 'تواصل معنا');
  private readonly auth = inject(AuthApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly sync = inject(SyncEngine);
  protected readonly syncText = computed(() => COPY.sync[this.sync.status()]);
  protected readonly c = PROFILE_COPY;
  protected readonly slots = [0, 1, 2, 3];
  private readonly badges = inject(BadgesService);
  protected readonly earnedText = computed(() => PROFILE_COPY.earned(this.badges.board()?.earned.size ?? 0));
  /** The highest level reached in each track, best first, then earned specials. */
  private readonly bestBadges = computed(() => {
    const b = this.badges.board();
    if (!b) return [];
    const tracks = b.tracks.filter((t) => t.result.level > 0).sort((x, y) => y.result.level - x.result.level)
      .map((t) => {
        const level = t.entry.levels[t.result.level - 1];
        return { key: t.entry.id, id: `${t.entry.id}:${t.result.level}`, level: t.result.level as number | 'special', enamel: t.entry.id as TrackId | 'special', glyph: t.entry.glyph,
          imageUrl: badgeImage(level), name: describeBadge(`${t.entry.id}:${t.result.level}`)?.name ?? '' };
      });
    const specials = b.specials.filter((s) => s.result.earnedAt !== undefined)
      .map((s) => ({ key: s.entry.id, id: `special:${s.entry.id}`, level: 'special' as const, enamel: 'special' as const, glyph: s.entry.glyph, imageUrl: badgeImage(s.entry),
        name: describeBadge(`special:${s.entry.id}`)?.name ?? '' }));
    return [...tracks, ...specials];
  });
  protected readonly topBadges = computed(() => this.bestBadges().slice(0, 5));

  /**
   * Wide web: one grid of same-size tiles, one per earned badge (the best level of each track, and specials), newest
   * first, each with when it was earned; the three newest carry a Latest tag.
   */
  protected readonly wide = inject(ViewportLayout).wideWeb;
  private readonly clock = inject(CLOCK);
  protected readonly badgeTiles = computed(() => {
    const earned = this.badges.board()?.earned ?? new Map<string, number>();
    const now = this.clock.now();
    return this.bestBadges()
      .map((b) => ({ ...b, at: earned.get(b.id) ?? 0 }))
      .sort((x, y) => y.at - x.at)
      .slice(0, 12)
      .map((b, i) => ({ ...b, latest: i < LATEST && b.at > 0, when: b.at > 0 ? relativeTime(b.at, now, this.c.justNow, appLanguage) : '' }));
  });
  protected readonly forwardIcon = this.sanitizer.bypassSecurityTrustHtml(icon('chevR', 16));
  protected readonly gearIcon = this.sanitizer.bypassSecurityTrustHtml(icon('gear', 22));
  protected readonly slotIcon = this.sanitizer.bypassSecurityTrustHtml(icon('checkCircle', 22));
  protected readonly name = computed(() => this.auth.profile()?.name ?? COPY.nav.profile);
  protected readonly email = computed(() => this.auth.profile()?.email ?? '');
  protected readonly picture = computed(() => this.auth.profile()?.picture ?? null);
  protected readonly initial = computed(() => (this.auth.profile()?.name ?? '?').trim().charAt(0).toUpperCase() || '?');
}
