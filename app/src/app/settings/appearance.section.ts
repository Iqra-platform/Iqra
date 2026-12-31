import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { appLanguage, languagePreference, saveLanguage, translate, type LanguagePreference } from '../core/app-language';
import { PAGE_RELOAD } from '../core/chunk-reload';
import { SettingsService } from '../core/settings.service';
import { IconComponent } from '../ui/icon.component';
import {
  LANGUAGES,
  PALETTES,
  THEMES,
  effectivePalette,
  effectiveThemeMode,
  palettePatch,
  themePatch,
  type PaletteChoice,
  type ThemeChoice,
} from './appearance-options';

@Component({
  selector: 'iqra-appearance-section',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend class="set-group">{{ paletteLabel }}</legend>
      <div class="palette-options">
        @for (option of palettes; track option.value) {
          <label class="option palette-card" [class.selected]="palette() === option.value">
            <input type="radio" name="iqra-palette" [value]="option.value" [checked]="palette() === option.value"
              (change)="setPalette(option.value)" />
            <span class="palette-preview" [attr.data-palette-sample]="option.value" aria-hidden="true">
              <i class="p-spine"></i>
              <i class="p-lines"></i>
              <i class="p-dot"></i>
            </span>
            <span class="palette-meta">
              <span class="palette-name">{{ option.label }}</span>
              <span class="palette-desc">{{ option.description }}</span>
            </span>
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend class="set-group">{{ modeLabel }}</legend>
      <div class="options mode-options">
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
    legend { padding: 0; margin: 0 4px 8px; }
    fieldset + fieldset { margin-top: 22px; }
    .lang.selected { font-weight: 600; }
    .lang:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: -2px; }
    .tick { display: flex; color: var(--accent); }
    .options {
      display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 4px; padding: 4px;
      background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius-control);
    }
    .option {
      position: relative; display: grid; place-items: center; min-height: 44px; padding: 4px 8px;
      border: 1px solid transparent; border-radius: 9px; color: var(--muted); font-size: 14px; cursor: pointer;
      transition: background-color 160ms var(--ease-out), border-color 160ms var(--ease-out), color 160ms var(--ease-out), transform 160ms var(--ease-out);
    }
    .option:hover { color: var(--fg); }
    .option.selected { color: var(--accent); border-color: var(--accent); background: var(--surface-elev); font-weight: 600; box-shadow: var(--shadow-sm); }

    .palette-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .palette-card {
      display: grid; justify-items: stretch; align-content: start; gap: 9px; padding: 10px;
      border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface);
      box-shadow: var(--shadow-sm); text-align: start;
    }
    .palette-card:hover { border-color: var(--line-strong); transform: translateY(-1px); }
    .palette-card.selected { border-color: var(--accent); background: var(--accent-soft); box-shadow: inset 0 0 0 1px var(--accent), var(--shadow-sm); }
    .palette-preview {
      position: relative; display: grid; grid-template-columns: 24% 1fr; gap: 7px; height: 58px; padding: 6px;
      border-radius: 11px; border: 1px solid rgba(0, 0, 0, .09); background: var(--p-bg); color: var(--p-accent);
    }
    .p-spine { border-radius: 5px; background: var(--p-chrome); border-inline-end: 2px solid var(--p-accent); }
    .p-lines { width: 84%; height: 28px; align-self: center; opacity: .45; background: repeating-linear-gradient(to bottom, var(--p-ink) 0 2.5px, transparent 2.5px 9px); }
    .p-dot { position: absolute; bottom: 8px; inset-inline-end: 8px; width: 11px; height: 11px; border-radius: 50%; background: var(--p-accent-2); }
    .palette-preview[data-palette-sample='linen'] { --p-bg: #F3EEE5; --p-chrome: #E5DDD0; --p-ink: #1C1915; --p-accent: #1E5C46; --p-accent-2: #9A5B2C; }
    .palette-preview[data-palette-sample='emerald'] { --p-bg: #EEF3F0; --p-chrome: #DCE6E0; --p-ink: #142622; --p-accent: #135D52; --p-accent-2: #A6792A; }
    .palette-preview[data-palette-sample='modern'] { --p-bg: #EFF3F7; --p-chrome: #DFE6EE; --p-ink: #13263E; --p-accent: #3F5F42; --p-accent-2: #1E3A5F; }
    .palette-meta { display: grid; gap: 2px; padding-inline: 2px; }
    .palette-name { font-size: 14px; font-weight: 600; color: var(--fg); }
    .palette-card.selected .palette-name { color: var(--accent); }
    .palette-desc { font-size: 12px; color: var(--muted); line-height: 1.35; font-weight: 400; }

    .option:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
    input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  `,
})
export class AppearanceSection {
  private readonly settings = inject(SettingsService);
  private readonly reload = inject(PAGE_RELOAD);
  protected readonly palette = computed(() => effectivePalette(this.settings.settings().appPalette));
  protected readonly theme = computed(() => effectiveThemeMode(this.settings.settings().appTheme));
  protected readonly language = signal(languagePreference());
  protected readonly currentLanguage = appLanguage;
  protected readonly paletteLabel = translate('Theme palette', 'الثيم اللوني');
  protected readonly modeLabel = translate('Appearance mode', 'وضع الإضاءة');
  protected readonly languageLabel = translate('App language', 'لغة التطبيق');

  protected readonly palettes = PALETTES;
  protected readonly themes = THEMES;
  protected readonly languages = LANGUAGES;

  protected setPalette(appPalette: PaletteChoice): void { void this.settings.update(palettePatch(appPalette)); }

  protected setTheme(appTheme: ThemeChoice): void { void this.settings.update(themePatch(appTheme)); }

  protected setLanguage(preference: LanguagePreference): void {
    const changed = saveLanguage(preference);
    this.language.set(languagePreference());
    if (changed) this.reload();
  }
}
