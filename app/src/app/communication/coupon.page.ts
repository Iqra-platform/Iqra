import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { translate as t } from '../core/app-language';
import { Communication, CommunicationHttpError } from './communication';

@Component({
  selector: 'iqra-coupon-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './communication.css',
  template: `
    <section class="page" aria-labelledby="coupon-title">
      <a class="back" routerLink="/settings">{{ t('Back to settings', 'الرجوع إلى الإعدادات') }}</a>
      <h1 id="coupon-title">{{ t('Redeem coupon', 'استخدام قسيمة') }}</h1>
      <p>{{ t('Enter your coupon code to claim subscriber access. No payment is taken.', 'أدخل رمز القسيمة للحصول على صلاحية الاشتراك. لن يتم تحصيل مبلغ.') }}</p>
      <form (submit)="$event.preventDefault(); redeem()">
        <label for="reader-coupon">{{ t('Coupon code', 'رمز القسيمة') }}</label>
        <input id="reader-coupon" dir="ltr" required maxlength="64" autocomplete="off"
          [disabled]="busy()" [value]="code()" (input)="code.set($any($event.target).value)">
        <button type="submit" [disabled]="busy() || !code().trim()">{{ t('Redeem', 'استخدام القسيمة') }}</button>
      </form>
      @if (message()) { <p class="status" role="status">{{ message() }}</p> }
    </section>
  `,
})
export class CouponPage {
  readonly t = t;
  private readonly communication = inject(Communication);
  readonly code = signal('');
  readonly busy = signal(false);
  readonly message = signal('');
  private account: string | null = null;

  constructor() {
    effect(() => {
      const account = this.communication.account();
      if (account !== this.account) {
        this.account = account;
        this.code.set('');
        this.message.set('');
      }
    });
  }

  async redeem() {
    if (this.busy()) return;
    const code = this.code().trim();
    if (!/^[A-Za-z0-9-]{3,64}$/.test(code)) {
      this.message.set(t('Enter a valid coupon code.', 'أدخل رمز قسيمة صالحًا.'));
      return;
    }
    const account = this.communication.account();
    this.busy.set(true);
    this.message.set('');
    try {
      const result = await this.communication.redeemCoupon(code);
      if (account !== this.communication.account()) return;
      if (result.status === 'applied') {
        this.message.set(t('Coupon applied. Access ends on ', 'تم استخدام القسيمة. تنتهي الصلاحية في ') + result.expiresAt.slice(0, 10));
        this.code.set('');
      } else if (result.status === 'expired') {
        this.message.set(t('This coupon grant has expired.', 'انتهت صلاحية هذه القسيمة.'));
        this.code.set('');
      } else {
        this.message.set(t('Claim received. Access is pending. Retry the same code after a short wait.', 'تم استلام الطلب. الصلاحية قيد التفعيل. أعد استخدام نفس الرمز بعد قليل.'));
      }
    } catch (error) {
      if (account !== this.communication.account()) return;
      this.message.set(error instanceof CommunicationHttpError && error.status === 409
        ? t('This coupon is unavailable for your account.', 'هذه القسيمة غير متاحة لحسابك.')
        : t('Could not complete the claim. Retry the same code later.', 'تعذّر إتمام الطلب. أعد استخدام نفس الرمز لاحقًا.'));
    } finally { this.busy.set(false); }
  }
}
