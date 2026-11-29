import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { appLanguage, languagePreference, saveLanguage, translate, type LanguagePreference } from '../core/app-language';
import { PAGE_RELOAD } from '../core/chunk-reload';
import { SettingsService } from '../core/settings.service';

@Component({
  selector: 'iqra-appearance-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend>{{ themeLabel }}</legend>
      <div class="options">
        @for (option of themes; track option.value) {
          <label class="option" [class.selected]="theme() === option.value">
            <input type="radio" name="iqra-theme" [value]="option.value" [checked]="theme() === option.value"
              (change)="setTheme(option.value)" />
            <span>{{ option.label }}</span>
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend>{{ languageLabel }}</legend>
      <div class="options">
        @for (option of languages; track option.value) {
          <label class="option" [class.selected]="language() === option.value">
            <input type="radio" name="iqra-language" [value]="option.value" [checked]="language() === option.value"
              (change)="setLanguage(option.value)" />
            <span [lang]="option.value === 'system' ? currentLanguage : option.value">{{ option.label }}</span>
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    fieldset + fieldset { margin-top: 16px; }
    legend { padding: 0; margin-bottom: 8px; color: var(--muted); font-size: 13px; }
    .options { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 4px; padding: 4px;
      background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius-control); }
    .option { position: relative; display: grid; place-items: center; min-height: 44px; padding: 4px;
      border: 1px solid transparent; border-radius: 8px; color: var(--muted); font-size: 14px; cursor: pointer; }
    .option:hover { color: var(--fg); }
    .option.selected { color: var(--accent); border-color: var(--accent); background: var(--surface); font-weight: 600; }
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
