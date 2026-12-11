import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { appLanguage, languagePreference, saveLanguage, translate, type LanguagePreference } from '../core/app-language';
import { PAGE_RELOAD } from '../core/chunk-reload';
import { SettingsService } from '../core/settings.service';
import { IconComponent } from '../ui/icon.component';

@Component({
  selector: 'iqra-appearance-section',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend class="set-group">{{ themeLabel }}</legend>
      <div class="options theme-options">
        @for (option of themes; track option.value) {
          <label class="option" [class.selected]="theme() === option.value">
            <input type="radio" name="iqra-theme" [value]="option.value" [checked]="theme() === option.value"
              (change)="setTheme(option.value)" />
            <span class="theme-preview" [attr.data-sample]="option.value" aria-hidden="true"><i></i></span>
            <span>{{ option.label }}</span>
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend class="set-group">{{ languageLabel }}</legend>
      <div class="set-list">
        @for (option of languages; track option.value) {
          <label class="set-row lang" [class.selected]="language() === option.value">
            <input type="radio" name="iqra-language" [value]="option.value" [checked]="language() === option.value"
              (change)="setLanguage(option.value)" />
            <span class="set-icon"><f-icon [name]="option.value === 'system' ? 'device' : 'globe'" /></span>
            <span class="set-text set-title"><bdi [lang]="option.value === 'system' ? currentLanguage : option.value">{{ option.label }}</bdi></span>
            @if (language() === option.value) { <span class="tick"><f-icon name="check" /></span> }
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    legend { padding: 0; margin: 0 4px 6px; }
    fieldset + fieldset { margin-top: 22px; }
    .lang.selected { font-weight: 600; }
    .lang:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px; }
    .tick { display: flex; color: var(--accent); }
    .options { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 4px; padding: 4px;
      background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius-control); }
    .option { position: relative; display: grid; place-items: center; min-height: 44px; padding: 4px;
      border: 1px solid transparent; border-radius: 8px; color: var(--muted); font-size: 14px; cursor: pointer; }
    .option:hover { color: var(--fg); }
    .option.selected { color: var(--accent); border-color: var(--accent); background: var(--surface); font-weight: 600; }
    .theme-options { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row; gap: 8px; padding: 0; border: 0; background: none; }
    .theme-options .option { display: grid; justify-items: stretch; gap: 7px; padding: 8px; border-color: var(--line); background: var(--surface); }
    .theme-options .option.selected { border-color: var(--accent); background: var(--accent-soft); box-shadow: inset 0 0 0 1px var(--accent); }
    .theme-preview { display: grid; grid-template-columns: 20% 1fr; gap: 7px; height: 52px; padding: 6px; border-radius: 6px; background: var(--sample-bg); color: var(--sample-ink); }
    .theme-preview::before { content: ''; border-radius: 2px; background: currentColor; opacity: .25; }
    .theme-preview i { width: 80%; height: 28px; margin-top: 4px; opacity: .55; background: repeating-linear-gradient(to bottom, currentColor 0 2px, transparent 2px 9px); }
    .theme-preview[data-sample='light'] { --sample-bg: #dce7e3; --sample-ink: #245950; }
    .theme-preview[data-sample='calm'] { --sample-bg: #eee8d8; --sample-ink: #546544; }
    .theme-preview[data-sample='dark'] { --sample-bg: #2d3931; --sample-ink: #c0d5b6; }
    .theme-preview[data-sample='system'] { --sample-bg: linear-gradient(90deg, #eee8d8 50%, #354638 50%); --sample-ink: #829479; }
    :host-context([data-wide-web]) .theme-options { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .option:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
    input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  `,
})
export class AppearanceSection {
  private readonly settings = inject(SettingsService);
  private readonly reload = inject(PAGE_RELOAD);
  protected readonly theme = computed(() => this.settings.settings().appTheme ?? 'system');
  protected readonly language = signal(languagePreference());
  protected readonly currentLanguage = appLanguage;
  protected readonly themeLabel = translate('Theme', 'المظهر');
  protected readonly languageLabel = translate('App language', 'لغة التطبيق');

  /** 'light' is the stored value for Modern, kept so existing selections carry over unchanged. */
  protected readonly themes = [
    { value: 'light', label: translate('Modern', 'عصري') },
    { value: 'calm', label: translate('Calm', 'هادئ') },
    { value: 'dark', label: translate('Dark', 'داكن') },
    { value: 'system', label: translate('System', 'النظام') },
  ] as const;

  protected readonly languages = [
    { value: 'system', label: translate('System language', 'لغة النظام') },
    { value: 'ar', label: 'العربية' },
    { value: 'en', label: 'English' },
  ] as const;

  protected setTheme(appTheme: 'light' | 'calm' | 'dark' | 'system'): void {
    // Choosing Modern or Calm also sets the light theme System uses by day.
    const patch = appTheme === 'light' || appTheme === 'calm' ? { appTheme, appLightTheme: appTheme } : { appTheme };
    void this.settings.update(patch);
  }

  protected setLanguage(preference: LanguagePreference): void {
    const changed = saveLanguage(preference);
    this.language.set(languagePreference());
    if (changed) this.reload();
  }
}
