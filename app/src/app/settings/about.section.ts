import { toSignal } from '@angular/core/rxjs-interop';
import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, Injector, afterNextRender, effect, inject, input, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { analyticsConsent, setAnalyticsConsent } from '../analytics/events';
import { ANDROID_RELEASE, APP_VERSION } from '../core/app-version';
import { isNativeApp } from '../core/platform';
import { UpdateNotice } from '../core/update-notice';
import { LegalDialog } from './legal.dialog';
@Component({
  selector: 'iqra-about-section',
  imports: [LegalDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!privacyOnly()) {
    <div class="row">
      <div>
        <strong>Iqra</strong>
        <p class="sub">Version {{ version }} &middot; {{ platform }}</p>
      </div>
    </div>
    @if (updates.update(); as update) {
      <div class="row">
        <span>{{ translate('Update available', 'يتوفر تحديث') }}</span>
        @if (update.kind === 'web') {
          <button type="button" class="link" (click)="update.install()">{{ translate('Update now', 'التحديث الآن') }}</button>
        } @else {
          <a [href]="androidRelease">{{ translate('Download update', 'تنزيل التحديث') }}</a>
        }
      </div>
    }
    }
    @if (privacyOnly()) {
    <label class="row analytics">
      <span>
        <strong id="usage-analytics-label">{{ translate('Share usage analytics', 'مشاركة إحصاءات الاستخدام') }}</strong>
        <small id="usage-analytics-description" class="sub">{{ translate('Share app activity and failures to help improve Iqra. Analytics exclude book content and notes.', 'شارك نشاط التطبيق وأخطاءه للمساعدة في تحسين اقرأ. تبقى محتويات الكتب والملاحظات خاصة.') }}</small>
      </span>
      <input type="checkbox" role="switch" aria-labelledby="usage-analytics-label" aria-describedby="usage-analytics-description"
        [checked]="consent()" (change)="setConsent($any($event.target).checked)" />
    </label>
    <button class="document" type="button" aria-haspopup="dialog" (click)="legal().open('privacy')">
      {{ translate('Privacy policy', 'سياسة الخصوصية') }}
    </button>
    } @else {
      <button class="document" type="button" aria-haspopup="dialog" (click)="legal().open('terms')">
        {{ translate('Terms of use', 'شروط الاستخدام') }}
      </button>
    }
    <iqra-legal-dialog />
  `,
  styles: `
    .row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; padding: 5px 0; border-top: 1px solid var(--line); }
    .row:first-child { border-top: 0; }
    .sub { margin: 4px 0 0; color: var(--muted); font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
    a, .link { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
    a { text-underline-offset: 2px; }
    .link { padding: 0 4px; border: 0; background: none; }
    .document {
      display: block; width: 100%; min-height: 44px; padding: 6px 8px; border: 0;
      border-top: 1px solid var(--line); background: none; color: var(--accent);
      text-align: start; font: 600 14px var(--ui); cursor: pointer;
    }
    .document:hover { background: var(--surface-2); }
    .document:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .analytics { flex-wrap: nowrap; min-height: 66px; cursor: pointer; }
    .analytics .sub { display: block; }
    .analytics input { appearance: none; position: relative; flex: none; width: 42px; height: 24px; margin: 0; border: 1px solid var(--muted); border-radius: 999px; background: var(--surface-2); cursor: pointer; }
    .analytics input::before { content: ''; position: absolute; inset-block-start: 3px; inset-inline-start: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--muted); }
    .analytics input:checked { border-color: var(--accent); background: var(--accent); }
    .analytics input:checked::before { inset-inline-start: 21px; background: var(--accent-fg); }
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
  protected readonly androidRelease = ANDROID_RELEASE;
  protected readonly platform = isNativeApp() ? 'Android' : 'Web';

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
