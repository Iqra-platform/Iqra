import { translate } from '../core/app-language';
import type { Settings } from '../core/models';

export const PALETTES = [
  {
    value: 'linen',
    label: translate('Warm Linen', 'مخطوطة وورق'),
    description: translate('Soft warm paper & forest green', 'ورق دافئ ناعم وأخضر هادئ'),
  },
  {
    value: 'modern',
    label: translate('Olive & Navy', 'زيتي وكحلي'),
    description: translate('Crisp off-white, olive & deep navy', 'أبيض ناعم وزيتي وكحلي'),
  },
] as const;

export const THEMES = [
  { value: 'light', label: translate('Light', 'نهاري') },
  { value: 'dark', label: translate('Dark', 'ليلي') },
  { value: 'system', label: translate('System', 'النظام') },
] as const;

export const LANGUAGES = [
  { value: 'system', label: translate('System language', 'لغة النظام') },
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
] as const;

export type PaletteChoice = typeof PALETTES[number]['value'];
export type ThemeChoice = typeof THEMES[number]['value'];

/** Maps stored appTheme (including legacy 'calm') to one of the 3 appearance modes. */
export function effectiveThemeMode(appTheme: Settings['appTheme']): ThemeChoice {
  if (appTheme === 'light' || appTheme === 'calm') return 'light';
  if (appTheme === 'dark') return 'dark';
  return 'system';
}

export function effectivePalette(appPalette: Settings['appPalette']): PaletteChoice {
  if (appPalette === 'modern' || appPalette === 'emerald') return 'modern';
  return 'linen';
}

export function themePatch(appTheme: ThemeChoice): Partial<Pick<Settings, 'appTheme' | 'appLightTheme'>> {
  return appTheme === 'light' ? { appTheme: 'light', appLightTheme: 'light' } : { appTheme };
}

export function palettePatch(appPalette: PaletteChoice): Pick<Settings, 'appPalette'> {
  return { appPalette };
}
