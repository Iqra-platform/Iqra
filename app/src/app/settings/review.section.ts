import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { SettingsService } from '../core/settings.service';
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

    <section class="card">
      <label class="toggle">
        <span class="text">
          <span class="title">{{ showDueBadgeTitle }}</span>
          <span class="desc">{{ showDueBadgeHint }}</span>
        </span>
        <input #badgeToggle type="checkbox" role="switch" data-testid="show-review-due-badge"
          [checked]="showReviewDueBadge()" [disabled]="savingBadge()"
          (change)="saveShowDueBadge(badgeToggle)" />
      </label>
      @if (badgeError()) {
        <p class="error" role="alert">{{ saveError }}</p>
      }
      <hr class="sep" aria-hidden="true" />
      <label class="toggle">
        <span class="text">
          <span class="title">{{ deleteWithNoteTitle }}</span>
          <span class="desc">{{ deleteWithNoteHint }}</span>
        </span>
        <input #deleteToggle type="checkbox" role="switch" data-testid="delete-review-with-note"
          [checked]="deleteReviewWithNote()" [disabled]="savingDelete()"
          (change)="saveDeleteWithNote(deleteToggle)" />
      </label>
      @if (deleteError()) {
        <p class="error" role="alert">{{ saveError }}</p>
      }
    </section>
  `,
  styles: `
    :host { display: grid; gap: 14px; }
    form, .card { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); box-shadow: var(--shadow-sm); }
    label { font-weight: 650; }
    p { margin: 0; color: var(--muted); }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    input[type='number'], button { min-height: 44px; border-radius: var(--radius-control); font: inherit; }
    input[type='number'] { width: 8ch; padding-inline: 10px; color: inherit; background: var(--surface); border: 1px solid var(--line); }
    button { padding-inline: 18px; border: 0; color: var(--on-accent, white); background: var(--accent); cursor: pointer; }
    .toggle { display: flex; justify-content: space-between; gap: 16px; align-items: center; min-height: 52px; font-weight: 400; cursor: pointer; }
    .sep { margin: 0; border: 0; border-top: 1px solid var(--line); }
    .text { min-width: 0; }
    .title { display: block; font-weight: 650; }
    .desc { display: block; color: var(--muted); font-size: 13px; margin-top: 2px; }
    .error { color: var(--danger); font-size: 14px; }
  `,
})
export class ReviewSection {
  protected readonly reviews = inject(ReviewService);
  private readonly settings = inject(SettingsService);
  protected readonly saved = signal(false);
  protected readonly showReviewDueBadge = this.settings.showReviewDueBadge;
  protected readonly savingBadge = signal(false);
  protected readonly badgeError = signal(false);
  protected readonly deleteReviewWithNote = this.settings.deleteReviewWithNote;
  protected readonly savingDelete = signal(false);
  protected readonly deleteError = signal(false);
  protected readonly label = translate('Cards per day on this device', 'البطاقات يوميًا على هذا الجهاز');
  protected readonly hint = translate('Choose 1 to 100. Extra cards keep their due dates.', 'اختر من ١ إلى ١٠٠. البطاقات الزائدة تحتفظ بمواعيدها.');
  protected readonly saveLabel = translate('Save', 'حفظ');
  protected readonly savedLabel = translate('Daily limit saved.', 'تم حفظ الحد اليومي.');
  protected readonly showDueBadgeTitle = translate('Show due cards counter', 'إظهار عداد بطاقات المراجعة');
  protected readonly showDueBadgeHint = translate('Show how many cards are due today on the Review tab.', 'يعرض عدد البطاقات المستحقة اليوم على تبويب المراجعة.');
  protected readonly deleteWithNoteTitle = translate('Delete linked review card', 'حذف بطاقة المراجعة المرتبطة');
  protected readonly deleteWithNoteHint = translate('When you delete a highlight or note, also remove its card from Review.', 'عند حذف تظليل أو ملاحظة، تُحذف بطاقتها من المراجعة أيضًا.');
  protected readonly saveError = translate("Couldn't save that setting. Try again.", 'تعذّر حفظ الإعداد. حاول مرة أخرى.');

  protected save(value: number): void {
    this.reviews.setDailyLimit(value);
    this.saved.set(true);
  }

  protected async saveShowDueBadge(toggle: HTMLInputElement): Promise<void> {
    if (this.savingBadge()) return;
    this.savingBadge.set(true);
    this.badgeError.set(false);
    try {
      await this.settings.update({ showReviewDueBadge: toggle.checked });
    } catch {
      toggle.checked = this.showReviewDueBadge();
      this.badgeError.set(true);
    } finally {
      this.savingBadge.set(false);
    }
  }

  protected async saveDeleteWithNote(toggle: HTMLInputElement): Promise<void> {
    if (this.savingDelete()) return;
    this.savingDelete.set(true);
    this.deleteError.set(false);
    try {
      await this.settings.update({ deleteReviewWithNote: toggle.checked });
    } catch {
      toggle.checked = this.deleteReviewWithNote();
      this.deleteError.set(true);
    } finally {
      this.savingDelete.set(false);
    }
  }
}
