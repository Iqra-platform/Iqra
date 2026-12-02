import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { AuthApi } from '../auth/auth.service';
import { SyncEngine } from '../sync/sync-engine';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { PROFILE_COPY } from './profile-copy';
import { ProfileSummaryComponent } from './profile-summary.component';

/** The Profile tab: who is signed in, a gear to Settings, the reading summary and the badges to come. */
@Component({
  selector: 'iqra-profile-page',
  imports: [RouterLink, ProfileSummaryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hdr">
        @if (picture(); as src) {
          <img class="avatar" data-testid="avatar" [src]="src" alt="" referrerpolicy="no-referrer" width="64" height="64" />
        } @else {
          <span class="avatar initial" data-testid="avatar" aria-hidden="true">{{ initial() }}</span>
        }
        <div class="who">
          <h1 dir="auto" data-testid="profile-name">{{ name() }}</h1>
          <p class="email" dir="auto" data-testid="profile-email">{{ email() }}</p>
          <p class="sync" role="status" data-testid="profile-sync">{{ syncText() }}</p>
        </div>
        <a class="gear" routerLink="/settings" data-testid="open-settings" [attr.aria-label]="c.settings" [innerHTML]="gearIcon"></a>
      </header>

      <iqra-profile-summary />

      <section class="card badges" data-testid="badges-soon" aria-labelledby="badges-title">
        <div class="head">
          <h2 id="badges-title">{{ c.badges }}</h2>
          <span class="soon">{{ c.soon }}</span>
        </div>
        <div class="slots" aria-hidden="true">
          @for (i of slots; track i) {
            <span class="slot" [innerHTML]="slotIcon"></span>
          }
        </div>
        <p class="body">{{ c.badgesBody }}</p>
      </section>
    </section>
  `,
  styleUrl: './profile.desktop.css',
  styles: `
    .page { padding: 20px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    .hdr { display: flex; align-items: center; gap: 14px; }
    .avatar { flex: none; width: 64px; height: 64px; border-radius: 50%; object-fit: cover; background: var(--surface-2); }
    .initial { display: grid; place-items: center; background: var(--accent); color: var(--accent-fg); font-size: 26px; font-weight: 600; }
    .who { flex: 1; min-width: 0; }
    h1 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.2; overflow-wrap: anywhere; }
    .email { margin: 2px 0 0; color: var(--muted); font-size: 14px; overflow-wrap: anywhere; }
    .sync { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
    .gear { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); }
    .gear:hover { background: var(--surface-2); }
    .gear:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .card { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    h2 { margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .soon { flex: none; padding: 3px 8px; border-radius: 999px; background: var(--surface-2); color: var(--muted); font-size: 12px; font-weight: 600; }
    .slots { display: flex; gap: 10px; }
    .slot { display: grid; place-items: center; width: 48px; height: 48px; border: 1.5px dashed var(--line); border-radius: 50%; color: var(--muted); opacity: .7; }
    .body { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
  `,
})
export class ProfilePage {
  private readonly auth = inject(AuthApi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly sync = inject(SyncEngine);
  protected readonly syncText = computed(() => COPY.sync[this.sync.status()]);
  protected readonly c = PROFILE_COPY;
  protected readonly slots = [0, 1, 2, 3];
  protected readonly gearIcon = this.sanitizer.bypassSecurityTrustHtml(icon('gear', 22));
  protected readonly slotIcon = this.sanitizer.bypassSecurityTrustHtml(icon('checkCircle', 22));
  protected readonly name = computed(() => this.auth.profile()?.name ?? COPY.nav.profile);
  protected readonly email = computed(() => this.auth.profile()?.email ?? '');
  protected readonly picture = computed(() => this.auth.profile()?.picture ?? null);
  protected readonly initial = computed(() => (this.auth.profile()?.name ?? '?').trim().charAt(0).toUpperCase() || '?');
}
