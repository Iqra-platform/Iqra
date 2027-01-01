import { translate } from '../core/app-language';
import type { Settings } from '../core/models';

export const PALETTES = [
  {
    value: 'linen',
    label: translate('Warm Linen', 'مخطوطة وورق'),
    description: translate('Ivory paper, olive ink & warm ochre', 'ورق عاجي وزيتوني وعنبر دافئ'),
  },
  {
    value: 'emerald',
    label: translate('Andalusian Emerald', 'حِبر وزُمُرُّد'),
    description: translate('Matte petrol-teal rail & antique brass', 'قائمة بترولية داكنة وذهب نحاسي'),
  },
  {
    value: 'modern',
    label: translate('Reading Lamp', 'مصباح القراءة'),
    description: translate('Daylight alabaster, Prussian blue & terracotta', 'نهاري صافٍ وكحلي كلاسيكي وطيني'),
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

/** Maps stored appPalette (including legacy 'atelier' -> 'modern') to one of the 3 palettes. */
export function effectivePalette(appPalette: Settings['appPalette']): PaletteChoice {
  if (appPalette === 'emerald') return 'emerald';
  if (appPalette === 'modern' || appPalette === 'atelier') return 'modern';
  return 'linen';
}

export function themePatch(appTheme: ThemeChoice): Partial<Pick<Settings, 'appTheme' | 'appLightTheme'>> {
  return appTheme === 'light' ? { appTheme: 'light', appLightTheme: 'light' } : { appTheme };
}

export function palettePatch(appPalette: PaletteChoice): Pick<Settings, 'appPalette'> {
  return { appPalette };
}
