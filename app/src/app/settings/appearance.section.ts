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
            <span class="palette-preview" [attr.data-palette-sample]="option.value" [attr.data-sample-mode]="effectiveDark() ? 'dark' : 'light'" aria-hidden="true">
              <span class="p-rail">
                <i class="p-nav-on"></i>
                <i class="p-nav"></i>
                <i class="p-nav"></i>
              </span>
              <span class="p-canvas">
                <span class="p-card">
                  <i class="p-line lg"></i>
                  <i class="p-line"></i>
                  <span class="p-actions">
                    <i class="p-btn"></i>
                    <i class="p-badge"></i>
                  </span>
                </span>
              </span>
            </span>
            <span class="p-swatches" [attr.data-palette-sample]="option.value" [attr.data-sample-mode]="effectiveDark() ? 'dark' : 'light'" aria-hidden="true">
              <i class="sw sw-bg"></i>
              <i class="sw sw-rail"></i>
              <i class="sw sw-accent"></i>
              <i class="sw sw-accent2"></i>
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
      position: relative; display: grid; grid-template-columns: 28% 1fr; gap: 6px; height: 74px; padding: 6px;
      border-radius: 12px; border: 1px solid rgba(0, 0, 0, .10); background: var(--p-bg); overflow: hidden;
    }
    .p-rail {
      display: grid; align-content: start; gap: 4px; padding: 6px 5px;
      border-radius: 7px; background: var(--p-rail);
    }
    .p-nav-on { display: block; height: 6px; border-radius: 999px; background: var(--p-accent); opacity: .95; }
    .p-nav { display: block; height: 4px; width: 78%; border-radius: 999px; background: var(--p-ink); opacity: .24; }
    .p-canvas { display: grid; align-items: stretch; min-width: 0; }
    .p-card {
      display: grid; align-content: space-between; gap: 5px; padding: 7px;
      border-radius: 8px; border: 1px solid rgba(0, 0, 0, .07); background: var(--p-surface);
      box-shadow: 0 1px 4px rgba(0, 0, 0, .05);
    }
    .p-line { display: block; height: 4px; width: 70%; border-radius: 999px; background: var(--p-ink); opacity: .22; }
    .p-line.lg { width: 92%; height: 5px; opacity: .55; }
    .p-actions { display: flex; align-items: center; gap: 5px; margin-top: 2px; }
    .p-btn { display: block; height: 9px; width: 28px; border-radius: 999px; background: var(--p-accent); }
    .p-badge { display: block; width: 9px; height: 9px; border-radius: 50%; background: var(--p-accent-2); }
    .p-swatches { display: flex; align-items: center; gap: 6px; padding-inline: 2px; }
    .sw { width: 16px; height: 16px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, .14); }
    .sw-bg { background: var(--p-bg); }
    .sw-rail { background: var(--p-rail); }
    .sw-accent { background: var(--p-accent); }
    .sw-accent2 { background: var(--p-accent-2); }
    [data-palette-sample='linen'][data-sample-mode='light'] { --p-bg: #FAF8F4; --p-rail: #F1EEE8; --p-surface: #FFFFFF; --p-ink: #1D1B18; --p-accent: #3A5E47; --p-accent-2: #C77B34; }
    [data-palette-sample='linen'][data-sample-mode='dark'] { --p-bg: #151412; --p-rail: #100F0D; --p-surface: #1E1C19; --p-ink: #EFECE6; --p-accent: #7EBA91; --p-accent-2: #DFA05A; }
    [data-palette-sample='emerald'][data-sample-mode='light'] { --p-bg: #F8FAFA; --p-rail: #13272A; --p-surface: #FFFFFF; --p-ink: #132426; --p-accent: #0F6063; --p-accent-2: #C28A32; }
    [data-palette-sample='emerald'][data-sample-mode='dark'] { --p-bg: #0E1719; --p-rail: #081012; --p-surface: #152326; --p-ink: #ECF4F5; --p-accent: #56C2C4; --p-accent-2: #E2B662; }
    [data-palette-sample='modern'][data-sample-mode='light'] { --p-bg: #F7F8FA; --p-rail: #ECF0F5; --p-surface: #FFFFFF; --p-ink: #15202E; --p-accent: #254A73; --p-accent-2: #C45B3A; }
    [data-palette-sample='modern'][data-sample-mode='dark'] { --p-bg: #11161E; --p-rail: #0C1017; --p-surface: #19202B; --p-ink: #ECF1F7; --p-accent: #7CA6D6; --p-accent-2: #E38262; }
    [data-sample-mode='dark'].palette-preview { border-color: rgba(255, 255, 255, .12); }
    [data-sample-mode='dark'] .p-card { border-color: rgba(255, 255, 255, .08); }
    [data-sample-mode='dark'] .sw { border-color: rgba(255, 255, 255, .18); }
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
  protected readonly effectiveDark = computed(() => {
    const mode = this.theme();
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  });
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
