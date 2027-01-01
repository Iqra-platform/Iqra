import { ChangeDetectionStrategy, Component, inject, linkedSignal, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { SettingsService } from '../core/settings.service';
import { ReviewService } from '../review/review.service';

const PRESETS = [15, 30, 50, 100] as const;

@Component({
  selector: 'iqra-review-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="limit-card" (submit)="$event.preventDefault(); save(limit.valueAsNumber)">
      <div class="limit-head">
        <div class="limit-copy">
          <label for="daily-review-limit">{{ label }}</label>
          <p id="review-limit-hint">{{ hint }}</p>
        </div>
        <span class="limit-pill" aria-hidden="true">{{ perDayBadge(draftLimit()) }}</span>
      </div>

      <div class="presets" role="group" [attr.aria-label]="presetsLabel">
        @for (p of presets; track p) {
          <button
            type="button"
            class="preset-chip"
            [attr.aria-pressed]="draftLimit() === p"
            (click)="setPreset(p)"
          >{{ p }}</button>
        }
      </div>

      <div class="actions">
        <div class="stepper">
          <button type="button" class="step-btn" [disabled]="draftLimit() <= 1" [attr.aria-label]="decreaseLabel" (click)="step(-1)">−</button>
          <input
            id="daily-review-limit"
            #limit
            type="number"
            required
            min="1"
            max="100"
            step="1"
            [value]="draftLimit()"
            aria-describedby="review-limit-hint"
            (input)="onLimitInput(limit.valueAsNumber)"
          />
          <button type="button" class="step-btn" [disabled]="draftLimit() >= 100" [attr.aria-label]="increaseLabel" (click)="step(1)">+</button>
        </div>
        <button type="submit" class="save-btn">{{ saveLabel }}</button>
        @if (saved()) {
          <p class="saved-pill" role="status">✓ {{ savedLabel }}</p>
        }
      </div>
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
    form, .card {
      display: grid; gap: 14px; padding: 18px;
      border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); box-shadow: var(--shadow-sm);
    }
    .limit-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .limit-copy { display: grid; gap: 3px; min-width: 0; }
    label { font-weight: 650; font-size: 15px; }
    p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.45; }
    .limit-pill {
      flex: none; padding: 4px 11px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent);
      font-size: 12.5px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap;
    }
    .presets { display: flex; flex-wrap: wrap; gap: 6px; }
    .preset-chip {
      min-width: 48px; min-height: 34px; padding: 0 12px;
      border: 1px solid var(--line); border-radius: 999px;
      background: var(--surface-2); color: var(--fg);
      font: 600 13px var(--ui); font-variant-numeric: tabular-nums; cursor: pointer;
      transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out);
    }
    .preset-chip:hover { border-color: var(--line-strong); }
    .preset-chip[aria-pressed='true'] {
      background: var(--accent); border-color: var(--accent); color: var(--accent-fg); box-shadow: var(--shadow-sm);
    }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .stepper {
      display: inline-flex; align-items: center;
      border: 1px solid var(--line); border-radius: 999px;
      background: var(--surface-2); padding: 3px;
    }
    .step-btn {
      display: grid; place-items: center; width: 34px; height: 34px; padding: 0;
      border: 0; border-radius: 50%; background: var(--surface); color: var(--fg);
      font: 600 17px var(--ui); cursor: pointer; box-shadow: var(--shadow-sm);
    }
    .step-btn:disabled { opacity: .4; cursor: default; box-shadow: none; }
    .step-btn:hover:not(:disabled) { background: var(--accent-soft); color: var(--accent); }
    input[type='number'] {
      width: 5ch; height: 34px; padding: 0 4px; border: 0; background: transparent;
      color: var(--fg); font: 700 15px var(--ui); font-variant-numeric: tabular-nums; text-align: center;
      appearance: textfield; -moz-appearance: textfield;
    }
    input[type='number']::-webkit-outer-spin-button,
    input[type='number']::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    input[type='number']:focus-visible { outline: 2px solid var(--accent); border-radius: 8px; }
    .save-btn {
      min-height: 40px; padding: 0 22px; border: 0; border-radius: 999px;
      color: var(--accent-fg, white); background: var(--accent); font: 600 13.5px var(--ui);
      box-shadow: var(--shadow-sm); cursor: pointer;
    }
    .save-btn:hover { filter: brightness(1.06); }
    .saved-pill {
      padding: 4px 11px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent);
      font-size: 12.5px; font-weight: 600;
    }
    .toggle { display: flex; justify-content: space-between; gap: 16px; align-items: center; min-height: 52px; font-weight: 400; cursor: pointer; }
    .sep { margin: 0; border: 0; border-top: 1px solid var(--line); }
    .text { min-width: 0; }
    .title { display: block; font-weight: 650; font-size: 14.5px; }
    .desc { display: block; color: var(--muted); font-size: 13px; margin-top: 2px; }
    .error { color: var(--danger); font-size: 14px; }
  `,
})
export class ReviewSection {
  protected readonly reviews = inject(ReviewService);
  private readonly settings = inject(SettingsService);
  protected readonly presets = PRESETS;
  protected readonly draftLimit = linkedSignal(() => this.reviews.dailyLimit());
  protected readonly saved = signal(false);
  protected readonly showReviewDueBadge = this.settings.showReviewDueBadge;
  protected readonly savingBadge = signal(false);
  protected readonly badgeError = signal(false);
  protected readonly deleteReviewWithNote = this.settings.deleteReviewWithNote;
  protected readonly savingDelete = signal(false);
  protected readonly deleteError = signal(false);
  protected readonly label = translate('Cards per day on this device', 'البطاقات يوميًا على هذا الجهاز');
  protected readonly hint = translate('Choose 1 to 100. Extra cards keep their due dates.', 'اختر من ١ إلى ١٠٠. البطاقات الزائدة تحتفظ بمواعيدها.');
  protected readonly presetsLabel = translate('Quick daily limit presets', 'قيم سريعة للحد اليومي');
  protected readonly decreaseLabel = translate('Decrease daily limit', 'تقليل الحد اليومي');
  protected readonly increaseLabel = translate('Increase daily limit', 'زيادة الحد اليومي');
  protected readonly perDayBadge = (n: number) => translate(`${n}/day`, `${n} / يوم`);
  protected readonly saveLabel = translate('Save', 'حفظ');
  protected readonly savedLabel = translate('Daily limit saved.', 'تم حفظ الحد اليومي.');
  protected readonly showDueBadgeTitle = translate('Show due cards counter', 'إظهار عداد بطاقات المراجعة');
  protected readonly showDueBadgeHint = translate('Show how many cards are due today on the Review tab.', 'يعرض عدد البطاقات المستحقة اليوم على تبويب المراجعة.');
  protected readonly deleteWithNoteTitle = translate('Delete linked review card', 'حذف بطاقة المراجعة المرتبطة');
  protected readonly deleteWithNoteHint = translate('When you delete a highlight or note, also remove its card from Review.', 'عند حذف تظليل أو ملاحظة، تُحذف بطاقتها من المراجعة أيضًا.');
  protected readonly saveError = translate("Couldn't save that setting. Try again.", 'تعذّر حفظ الإعداد. حاول مرة أخرى.');

  protected onLimitInput(value: number): void {
    this.saved.set(false);
    if (Number.isFinite(value)) this.draftLimit.set(Math.min(100, Math.max(1, Math.round(value))));
  }

  protected setPreset(value: number): void {
    this.saved.set(false);
    this.draftLimit.set(value);
  }

  protected step(delta: -1 | 1): void {
    this.saved.set(false);
    this.draftLimit.update((v) => Math.min(100, Math.max(1, v + delta)));
  }

  protected save(value: number): void {
    const clamped = Number.isFinite(value) ? Math.min(100, Math.max(1, Math.round(value))) : this.draftLimit();
    this.draftLimit.set(clamped);
    this.reviews.setDailyLimit(clamped);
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
