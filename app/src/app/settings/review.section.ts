import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { ReviewService } from '../review/review.service';

@Component({
  selector: 'iqra-review-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (submit)="$event.preventDefault(); save(limit.valueAsNumber)">
      <label for="daily-review-limit">{{ label }}</label>
      <p id="review-limit-hint">{{ hint }}</p>
      <div class="actions">
        <input id="daily-review-limit" #limit type="number" required min="1" max="100" step="1"
          [value]="reviews.dailyLimit()" aria-describedby="review-limit-hint" (input)="saved.set(false)" />
        <button type="submit">{{ saveLabel }}</button>
      </div>
      @if (saved()) {
        <p role="status">{{ savedLabel }}</p>
      }
    </form>
  `,
  styles: `
    form { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    label { font-weight: 650; }
    p { margin: 0; color: var(--muted); }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    input, button { min-height: 44px; border-radius: var(--radius-control); font: inherit; }
    input { width: 8ch; padding-inline: 10px; color: inherit; background: var(--surface); border: 1px solid var(--line); }
    button { padding-inline: 18px; border: 0; color: var(--on-accent, white); background: var(--accent); cursor: pointer; }
  `,
})
export class ReviewSection {
  protected readonly reviews = inject(ReviewService);
  protected readonly saved = signal(false);
  protected readonly label = translate('Cards per day on this device', 'البطاقات يوميًا على هذا الجهاز');
  protected readonly hint = translate('Choose 1 to 100. Extra cards keep their due dates.', 'اختر من ١ إلى ١٠٠. البطاقات الزائدة تحتفظ بمواعيدها.');
  protected readonly saveLabel = translate('Save', 'حفظ');
  protected readonly savedLabel = translate('Daily limit saved.', 'تم حفظ الحد اليومي.');

  protected save(value: number): void {
    this.reviews.setDailyLimit(value);
    this.saved.set(true);
  }
}
