import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { SettingsService } from '../core/settings.service';
import { SESSION_SUMMARY_COPY } from '../reader/session-summary-copy';

@Component({
  selector: 'iqra-reading-session-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label>
      <span class="text"><span class="title">{{ copy.title }}</span><span class="desc">{{ copy.description }}</span></span>
      <input #toggle type="checkbox" role="switch" [checked]="enabled()" [disabled]="saving()" (change)="save(toggle)" />
    </label>
    @if (error()) { <p role="alert">{{ copy.saveError }}</p> }
  `,
  styles: `
    :host { display: block; }
    label { display: flex; justify-content: space-between; gap: 16px; align-items: center; min-height: 52px; padding-block: 6px; cursor: pointer; }
    .text { min-width: 0; }
    .title { display: block; }
    .desc { display: block; color: var(--muted); font-size: 13px; }
    p { margin: 4px 0 0; color: var(--muted); font-size: 14px; }
    p[role='alert'] { color: var(--danger); }
  `,
})
export class ReadingSessionSection {
  private readonly settings = inject(SettingsService);
  protected readonly copy = SESSION_SUMMARY_COPY;
  protected readonly enabled = this.settings.readingSummaryEnabled;
  protected readonly saving = signal(false);
  protected readonly error = signal(false);

  protected async save(toggle: HTMLInputElement): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(false);
    try {
      await this.settings.update({ showReadingSessionSummary: toggle.checked });
    } catch {
      toggle.checked = this.enabled();
      this.error.set(true);
    } finally {
      this.saving.set(false);
    }
  }
}
