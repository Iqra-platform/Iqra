import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { AuthApi } from '../auth/auth.service';
import { isGuestMode } from '../auth/guest-mode';
import { SyncEngine } from '../sync/sync-engine';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { badgeImage, type TrackId } from '../badges/badge-catalog';
import { PROFILE_COPY } from './profile-copy';
import { ProfileSummaryComponent } from './profile-summary.component';
import { BadgeEmblemComponent } from '../badges/badge-emblem.component';
import { BadgesService, nextLevel } from '../badges/badges.service';
import { describeBadge } from '../badges/badge-celebration';
import { appLanguage, translate } from '../core/app-language';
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
      <header class="hdr-card">
        @if (picture(); as src) {
          <img class="avatar" data-testid="avatar" [src]="src" alt="" referrerpolicy="no-referrer" width="54" height="54" />
        } @else {
          <span class="avatar initial" data-testid="avatar" aria-hidden="true">{{ initial() }}</span>
        }
        <div class="who">
          <h1 data-testid="profile-name"><bdi>{{ name() }}</bdi></h1>
          @if (email(); as address) {
            <p class="email" data-testid="profile-email"><bdi>{{ address }}</bdi></p>
          }
          <p class="sync" [attr.data-status]="syncStatus()" role="status" data-testid="profile-sync"><span class="sync-dot" aria-hidden="true"></span>{{ syncText() }}</p>
        </div>
        <a class="gear" routerLink="/settings" data-testid="open-settings" [attr.aria-label]="c.settings" [innerHTML]="gearIcon"></a>
      </header>

      <iqra-profile-summary />

      @if (wide()) {
        <section class="card badges wide-badges" data-testid="badges-card" aria-labelledby="badges-title">
          <div class="head">
            <h2 id="badges-title">{{ c.badges }}</h2>
            <span class="earned-n">{{ earnedText() }}</span>
            <a class="all" routerLink="/profile/badges" data-testid="open-badges">{{ c.allBadges }}<span class="forward" [innerHTML]="forwardIcon"></span></a>
          </div>
          @if (wideShowcase().length) {
            <ul class="tiles" data-testid="earned-badges">
              @for (b of wideShowcase(); track b.key) {
                <li class="tile" [class.latest]="b.latest" [class.upcoming]="b.upcoming" [attr.data-latest]="b.latest || null">
                  <iqra-badge-emblem [level]="b.level" [enamel]="b.enamel" [glyph]="b.glyph" [imageUrl]="b.imageUrl" [state]="b.upcoming ? 'next' : 'earned'" [size]="56" />
                  <bdi class="tile-name">{{ b.name }}</bdi>
                  <span class="tile-when">
                    @if (b.upcoming) { <span class="tag next-tag">{{ nextUpLabel }}</span> }
                    @else if (b.latest) { <span class="tag">{{ c.latestTag }}</span> }{{ b.when }}
                  </span>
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
          @for (b of compactShowcase(); track b.key) {
            <iqra-badge-emblem [level]="b.level" [enamel]="b.enamel" [glyph]="b.glyph" [imageUrl]="b.imageUrl" [state]="b.upcoming ? 'next' : 'earned'" [size]="48" />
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
    .page { padding: 20px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    .hdr-card {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px;
      padding: 16px 18px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface-elev, var(--surface)); box-shadow: var(--shadow-sm);
    }
    .avatar { width: 54px; height: 54px; border-radius: 50%; object-fit: cover; background: var(--surface-2); }
    .initial {
      display: grid; place-items: center;
      background: linear-gradient(135deg, var(--accent), var(--accent-2, var(--accent)));
      color: var(--accent-fg); font-family: var(--book); font-size: 22px; font-weight: 700;
    }
    .who { flex: 1; min-width: 0; }
    h1 { margin: 0; font-family: var(--book); font-size: 22px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; }
    .email { margin: 2px 0 0; color: var(--muted); font-size: 13.5px; overflow-wrap: anywhere; }
    .sync { display: inline-flex; align-items: center; gap: 6px; margin: 4px 0 0; color: var(--muted); font-size: 12.5px; font-weight: 500; }
    .sync-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); flex: none; }
    .sync[data-status='synced'] .sync-dot { background: var(--ok); }
    .sync[data-status='saving'] .sync-dot, .sync[data-status='pending'] .sync-dot { background: var(--accent); }
    .sync[data-status='paused'] .sync-dot, .sync[data-status='held'] .sync-dot { background: var(--warn); }
    .sync[data-status='error'] .sync-dot { background: var(--danger); }
    .gear {
      display: grid; place-items: center; width: 42px; height: 42px;
      border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg);
      transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out);
    }
    .gear:hover { background: var(--surface-2); border-color: var(--line-strong); }
    .gear:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .card {
      margin-top: 14px; padding: 16px 18px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); box-shadow: var(--shadow-sm);
    }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
    h2 { margin: 0; font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    a.card { display: block; color: inherit; text-decoration: none; transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out); }
    a.card:hover { background: var(--surface-elev, var(--surface-2)); border-color: var(--line-strong); }
    a.card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .count { display: inline-flex; align-items: center; gap: 4px; flex: none; color: var(--accent); font-size: 13px; font-weight: 600; }
    .forward { display: inline-flex; }
    :host-context([dir="rtl"]) .forward { transform: scaleX(-1); }
    .slots { display: flex; flex-wrap: wrap; gap: 10px; }
    .slot { display: grid; place-items: center; width: 48px; height: 48px; border: 1.5px dashed var(--line); border-radius: 50%; color: var(--muted); opacity: .7; }
    .body { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
  `,
})
export class ProfilePage {
  private readonly auth = inject(AuthApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly sync = inject(SyncEngine);
  protected readonly localGuest = computed(() => this.auth.state() === 'signed-out' && isGuestMode());
  protected readonly syncStatus = computed(() => this.localGuest() ? 'local' : this.sync.status());
  protected readonly syncText = computed(() =>
    this.localGuest() ? translate('Saved on this device only', 'محفوظ على هذا الجهاز فقط') : COPY.sync[this.sync.status()],
  );
  protected readonly nextUpLabel = translate('Next up', 'القريب');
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
  /** Up to 2 upcoming track levels closest to completion, shown after earned badges. */
  private readonly upcomingBadges = computed(() => {
    const b = this.badges.board();
    if (!b) return [];
    return b.tracks
      .map((t) => ({ t, next: nextLevel(t.result) }))
      .filter((x): x is { t: typeof x.t; next: NonNullable<typeof x.next> } => x.next !== null)
      .sort((a, b) => b.next.fraction - a.next.fraction)
      .slice(0, 2)
      .map(({ t, next }) => {
        const lvl = t.entry.levels[next.level - 1];
        return {
          key: `next:${t.entry.id}:${next.level}`,
          id: `${t.entry.id}:${next.level}`,
          level: next.level as number | 'special',
          enamel: t.entry.id as TrackId | 'special',
          glyph: t.entry.glyph,
          imageUrl: badgeImage(lvl),
          name: describeBadge(`${t.entry.id}:${next.level}`)?.name ?? '',
          upcoming: true,
          latest: false,
          when: `${Math.round(next.fraction * 100)}%`,
        };
      });
  });

  protected readonly compactShowcase = computed(() => {
    const earned = this.bestBadges().slice(0, 4).map((b) => ({ ...b, upcoming: false }));
    return earned.length ? [...earned, ...this.upcomingBadges()] : [];
  });

  /**
   * Wide web: up to 4 earned badges (newest first) followed by up to 2 upcoming badges closest to completion.
   */
  protected readonly wide = inject(ViewportLayout).wideWeb;
  private readonly clock = inject(CLOCK);
  protected readonly wideShowcase = computed(() => {
    const earned = this.badges.board()?.earned ?? new Map<string, number>();
    const now = this.clock.now();
    const earnedTiles = this.bestBadges()
      .map((b) => ({ ...b, at: earned.get(b.id) ?? 0 }))
      .sort((x, y) => y.at - x.at)
      .slice(0, 4)
      .map((b, i) => ({
        ...b,
        upcoming: false,
        latest: i < LATEST && b.at > 0,
        when: b.at > 0 ? relativeTime(b.at, now, this.c.justNow, appLanguage) : '',
      }));
    return earnedTiles.length ? [...earnedTiles, ...this.upcomingBadges()] : [];
  });
  protected readonly forwardIcon = this.sanitizer.bypassSecurityTrustHtml(icon('chevR', 16));
  protected readonly gearIcon = this.sanitizer.bypassSecurityTrustHtml(icon('gear', 22));
  protected readonly slotIcon = this.sanitizer.bypassSecurityTrustHtml(icon('checkCircle', 22));
  protected readonly name = computed(() =>
    this.localGuest() ? translate('Local reader', 'قارئ محلي') : (this.auth.profile()?.name ?? COPY.nav.profile),
  );
  protected readonly email = computed(() => this.localGuest() ? '' : (this.auth.profile()?.email ?? ''));
  protected readonly picture = computed(() => this.localGuest() ? null : (this.auth.profile()?.picture ?? null));
  protected readonly initial = computed(() => this.name().trim().charAt(0).toUpperCase() || '?');
}
