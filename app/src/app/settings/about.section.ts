import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ANDROID_RELEASE, APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { UpdateNotice } from '../core/update-notice';
@Component({
  selector: 'iqra-about-section',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="row">
      <div>
        <strong>Iqra</strong>
        <p class="sub">Version {{ version }} &middot; {{ platform }}</p>
      </div>
    </div>
    @if (updates.update(); as update) {
      <div class="row">
        <span>Update available</span>
        @if (update.kind === 'web') {
          <button type="button" class="link" (click)="update.install()">Update now</button>
        } @else {
          <a [href]="androidRelease">Get update</a>
        }
      </div>
    }
    <nav class="row legal" aria-label="About links">
      <a routerLink="/profile/privacy">Privacy policy</a>
      <a routerLink="/profile/terms">Terms of use</a>
    </nav>
  `,
  styles: `
    .row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; padding: 5px 0; border-top: 1px solid var(--line); }
    .row:first-child { border-top: 0; }
    .sub { margin: 4px 0 0; color: var(--muted); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
    a, .link { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
    a { text-underline-offset: 2px; }
    .link { padding: 0 4px; border: 0; background: none; }
    .legal { justify-content: flex-start; }
  `,
})
export class AboutSection {
  protected readonly updates = inject(UpdateNotice);
  protected readonly version = APP_VERSION;
  protected readonly androidRelease = ANDROID_RELEASE;
  protected readonly platform = isNativeApp() ? 'Android' : 'Web';
}
