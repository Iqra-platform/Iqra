import { ChangeDetectionStrategy, Component, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { translate } from '../core/app-language';
import { SheetComponent } from '../ui/sheet.component';
import { SPECIALS, TRACKS, badgeImage, type GlyphName, type TrackId } from './badge-catalog';
import { BadgeEmblemComponent } from './badge-emblem.component';
import { BADGES_COPY, SPECIAL_REQUIREMENT, levelRequirement } from './badges-copy';
import { BadgesService } from './badges.service';

/** Wait for the reader to save the session before badges are checked. */
const AFTER_SESSION_MS = 700;

export interface CelebratedBadge {
  id: string;
  name: string;
  otherName: string;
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
    return { id, name: translate(s.en, s.ar), otherName: translate(s.ar, s.en), description: SPECIAL_REQUIREMENT[s.id](),
      level: 'special', enamel: 'special', glyph: s.glyph, imageUrl: badgeImage(s) };
  }
  const t = TRACKS.find((x) => x.id === kind);
  const level = Number(rest);
  const n = t?.levels[level - 1];
  if (!t || !n) return null;
  return { id, name: translate(n.en, n.ar), otherName: translate(n.ar, n.en), description: levelRequirement(t.id, level),
    level, enamel: t.id, glyph: t.glyph, imageUrl: badgeImage(n) };
}

/**
 * Shows badges earned during a reading session once the reader closes, never inside the reader. Each badge is
 * celebrated once on any device, because the celebrated ids sync with Settings.
 */
@Injectable({ providedIn: 'root' })
export class BadgeCelebrationService {
  private readonly badges = inject(BadgesService);
  private readonly queue = signal<CelebratedBadge[]>([]);
  readonly current = computed(() => this.queue());

  /** Starts watching for the end of reading sessions. Called once by the app shell. */
  watch(router: Router, destroyRef: DestroyRef): void {
    let inReader = router.url.startsWith('/read/');
    const sub = router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const reading = e.urlAfterRedirects.startsWith('/read/');
      if (inReader && !reading) setTimeout(() => void this.check(), AFTER_SESSION_MS);
      inReader = reading;
    });
    destroyRef.onDestroy(() => sub.unsubscribe());
  }

  async check(): Promise<void> {
    try {
      const board = await this.badges.loadBoard();
      const fresh = (await this.badges.takeUncelebrated(board)).map(describeBadge).filter((b): b is CelebratedBadge => !!b);
      if (fresh.length) this.queue.update((q) => [...q, ...fresh]);
    } catch (error) {
      console.warn('Could not check badges', error);
    }
  }

  close(): void {
    this.queue.set([]);
  }
}

@Component({
  selector: 'iqra-badge-celebration',
  imports: [SheetComponent, BadgeEmblemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let list = shown();
    <f-sheet [open]="list.length > 0" [title]="list.length > 1 ? c.newBadges(list.length) : c.newBadgeEarned" (closed)="celebration.close()">
      @if (list.length) {
        <div class="cele" data-testid="badge-celebration">
          <div class="glow">
            <iqra-badge-emblem [level]="list[0].level" [enamel]="list[0].enamel" [glyph]="list[0].glyph" [imageUrl]="list[0].imageUrl" [size]="140" />
          </div>
          <p class="name">{{ list[0].name }}</p>
          <p class="other">{{ list[0].otherName }}</p>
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
          <div class="actions">
            <button type="button" class="btn-ghost" (click)="celebration.close()">{{ c.done }}</button>
            <button type="button" class="btn-primary" (click)="open()">{{ c.viewBadges }}</button>
          </div>
        </div>
      }
    </f-sheet>
  `,
  styles: `
    .cele { display: flex; flex-direction: column; align-items: center; text-align: center; }
    .glow { padding: 8px; border-radius: 50%; background: radial-gradient(circle, rgba(233, 185, 71, .28), transparent 70%); animation: pop .5s ease-out; }
    @keyframes pop { from { transform: scale(.7); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .glow { animation: none; } }
    .name { margin: 10px 0 0; font-family: var(--book); font-size: 22px; font-weight: 600; }
    .other { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
    .desc { margin: 10px 0 0; line-height: 1.6; }
    .more { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 14px; }
    .mini { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 72px; font-size: 11.5px; color: var(--muted); }
    .btn-primary { min-height: 40px; border: 0; border-radius: 12px; padding: 10px 18px; background: var(--accent); color: var(--accent-fg); font: inherit; font-weight: 600; cursor: pointer; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; align-self: stretch; margin-top: 18px; }
    .btn-ghost { border: 0; background: none; color: var(--muted); font: inherit; min-height: 40px; padding: 0 12px; cursor: pointer; }
  `,
})
export class BadgeCelebrationComponent {
  protected readonly celebration = inject(BadgeCelebrationService);
  private readonly router = inject(Router);
  protected readonly c = BADGES_COPY;
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map((e) => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  /** Waiting badges, held back while a book is open so the celebration never covers the reader. */
  protected readonly shown = computed(() => (this.url().startsWith('/read/') ? [] : this.celebration.current()));

  constructor() {
    this.celebration.watch(this.router, inject(DestroyRef));
  }

  protected open(): void {
    this.celebration.close();
    void this.router.navigateByUrl('/profile/badges');
  }
}
