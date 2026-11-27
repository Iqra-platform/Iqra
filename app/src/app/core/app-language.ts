import { getDevicePref, setDevicePref } from './device-prefs';

export type AppLanguage = 'ar' | 'en';
export type LanguagePreference = AppLanguage | 'system';

export function languagePreference(): LanguagePreference {
  const saved = getDevicePref<unknown>('language', 'system');
  return saved === 'ar' || saved === 'en' ? saved : 'system';
}

export function resolveLanguage(preference: LanguagePreference, languages: readonly string[]): AppLanguage {
  if (preference !== 'system') return preference;
  for (const locale of languages) {
    const primary = locale.toLowerCase().split('-')[0];
    if (primary === 'ar' || primary === 'en') return primary;
  }
  return 'en';
}

export function deviceLanguages(): readonly string[] {
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

/** One language per app load so eager and lazy screens, services and notifications agree. */
export const appLanguage = resolveLanguage(languagePreference(), deviceLanguages());

export function translate(english: string, arabic: string): string {
  return appLanguage === 'ar' ? arabic : english;
}

export function saveLanguage(preference: LanguagePreference): boolean {
  setDevicePref('language', preference);
  return resolveLanguage(languagePreference(), deviceLanguages()) !== appLanguage;
}
