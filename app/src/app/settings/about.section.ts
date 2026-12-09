import { toSignal } from '@angular/core/rxjs-interop';
import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, Injector, afterNextRender, effect, inject, input, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { analyticsConsent, setAnalyticsConsent } from '../analytics/events';
import { ANDROID_RELEASE, APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { UpdateNotice } from '../core/update-notice';
import { DebugTrigger } from '../debug/debug-trigger';
import { LegalDialog } from './legal.dialog';
import { IconComponent } from '../ui/icon.component';
import { ONBOARDING_COPY } from '../onboarding/onboarding-copy';
@Component({
  selector: 'iqra-about-section',
  imports: [LegalDialog, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (privacyOnly()) {
      <div class="set-list">
        <label class="set-row">
          <span class="set-icon"><f-icon name="stats" /></span>
          <span class="set-text">
            <span class="set-title" id="usage-analytics-label">{{ translate('Share usage analytics', 'مشاركة إحصاءات الاستخدام') }}</span>
            <span class="set-desc" id="usage-analytics-description">{{ translate('Share app activity and failures to help improve Iqra. Analytics exclude book content and notes.', 'شارك نشاط التطبيق وأخطاءه للمساعدة في تحسين اقرأ. تبقى محتويات الكتب والملاحظات خاصة.') }}</span>
          </span>
          <input type="checkbox" role="switch" aria-labelledby="usage-analytics-label" aria-describedby="usage-analytics-description"
            [checked]="consent()" (change)="setConsent($any($event.target).checked)" />
        </label>
        <button class="set-row" type="button" aria-haspopup="dialog" (click)="legal().open('privacy')">
          <span class="set-icon"><f-icon name="lock" /></span>
          <span class="set-text set-title">{{ translate('Privacy policy', 'سياسة الخصوصية') }}</span>
          <span class="set-chev"><f-icon name="chevL" /></span>
        </button>
      </div>
    } @else {
      <div class="set-card app">
        <img class="mark" src="icons/icon-192.png" width="48" height="48" alt="" />
        <span>
          <strong>Iqra</strong>
          <span class="set-desc" data-testid="app-version" (click)="debug.versionTapped()">Version {{ version }} &middot; {{ platform }}</span>
        </span>
      </div>
      @if (updates.update(); as update) {
        <div class="set-list update">
          <div class="set-row">
            <span class="set-icon"><f-icon name="download" /></span>
            <span class="set-text set-title">{{ translate('Update available', 'يتوفر تحديث') }}</span>
            @if (update.kind === 'web') {
              <button type="button" class="set-btn primary" (click)="update.install()">{{ translate('Update now', 'التحديث الآن') }}</button>
            } @else {
              <a class="set-btn primary" [href]="androidRelease">{{ translate('Download update', 'تنزيل التحديث') }}</a>
            }
          </div>
        </div>
      }
      <div class="set-list more">
        <button class="set-row" type="button" data-testid="show-intro" (click)="showIntro()">
          <span class="set-icon"><f-icon name="bookOpen" /></span>
          <span class="set-text set-title">{{ introLabel }}</span>
          <span class="set-chev"><f-icon name="chevL" /></span>
        </button>
        <button class="set-row" type="button" aria-haspopup="dialog" (click)="legal().open('terms')">
          <span class="set-icon"><f-icon name="note" /></span>
          <span class="set-text set-title">{{ translate('Terms of use', 'شروط الاستخدام') }}</span>
          <span class="set-chev"><f-icon name="chevL" /></span>
        </button>
      </div>
    }
    <iqra-legal-dialog />
  `,
  styles: `
    :host { display: block; }
    .app { display: flex; align-items: center; gap: 14px; }
    .app strong { display: block; font: 600 17px var(--ui); }
    .mark { flex: none; border-radius: 14px; }
    .update, .more { margin-top: 16px; }
    .primary { display: inline-flex; align-items: center; background: var(--accent); border-color: var(--accent); color: var(--accent-fg); text-decoration: none; }
  `,
})
export class AboutSection {
  readonly privacyOnly = input(false);
  protected readonly translate = translate;
  protected readonly legal = viewChild.required(LegalDialog);
  protected readonly consent = analyticsConsent;
  protected readonly setConsent = setAnalyticsConsent;
  protected readonly updates = inject(UpdateNotice);
  protected readonly version = APP_VERSION;
  /** Seven taps on the version open the debug screen in Dev builds; production ignores them. */
  protected readonly debug = inject(DebugTrigger);
  protected readonly androidRelease = ANDROID_RELEASE;
  protected readonly platform = isNativeApp() ? 'Android' : 'Web';
  protected readonly introLabel = ONBOARDING_COPY.showIntro;
  private readonly router = inject(Router);

  protected showIntro(): void {
    void this.router.navigate(['/library'], { queryParams: { tour: '1' } });
  }

  constructor() {
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    const injector = inject(Injector);
    const params = toSignal(route.queryParamMap, { initialValue: route.snapshot.queryParamMap });
    effect(() => {
      const type = params().get('legal');
      if ((type === 'privacy' && this.privacyOnly()) || (type === 'terms' && !this.privacyOnly())) {
        afterNextRender(() => {
          if (params().get('legal') !== type) return;
          this.legal().open(type);
          void router.navigate([], {
            relativeTo: route, queryParams: { legal: null, section: type === 'privacy' ? 'privacy' : 'about' },
            queryParamsHandling: 'merge', replaceUrl: true,
          });
        }, { injector });
      }
    });
  }
}
