import { translate } from '../core/app-language';

export const THEMES = [
  { value: 'light', label: translate('Modern', 'عصري') },
  { value: 'calm', label: translate('Calm', 'هادئ') },
  { value: 'dark', label: translate('Dark', 'داكن') },
  { value: 'system', label: translate('System', 'النظام') },
] as const;

export const LANGUAGES = [
  { value: 'system', label: translate('System language', 'لغة النظام') },
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
] as const;

export type ThemeChoice = typeof THEMES[number]['value'];

export function themePatch(appTheme: ThemeChoice) {
  // Selecting a light theme also sets the light appearance used by System.
  return appTheme === 'light' || appTheme === 'calm' ? { appTheme, appLightTheme: appTheme } : { appTheme };
}
