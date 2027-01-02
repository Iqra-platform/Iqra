import { appLanguage } from '../core/app-language';
import type { IqraDb } from '../core/db';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import type { ImportService } from '../books/import/import.service';

export const WELCOME_PDF_SEEDED_KEY = 'welcomePdfSeeded';

export function welcomePdfPath(lang: 'ar' | 'en' = appLanguage === 'ar' ? 'ar' : 'en'): string {
  return `welcome/iqra-welcome-${lang}.pdf`;
}

export function welcomePdfName(lang: 'ar' | 'en' = appLanguage === 'ar' ? 'ar' : 'en'): string {
  return lang === 'ar' ? 'دليل اقرأ التفاعلي.pdf' : 'Iqra Welcome Guide.pdf';
}

let inFlight: Promise<boolean> | null = null;

/**
 * Automatically imports the bundled 3-page illustrated Welcome PDF once for a brand-new reader
 * whose library is completely empty (including tombstones, so deleting it never re-seeds it).
 */
export function seedWelcomePdfIfNeeded(
  db: IqraDb,
  importer: Pick<ImportService, 'importFiles'>,
  suppressed: boolean,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (suppressed || getDevicePref<boolean>(WELCOME_PDF_SEEDED_KEY, false)) return Promise.resolve(false);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const total = await db.books.count();
    if (total > 0) {
      setDevicePref(WELCOME_PDF_SEEDED_KEY, true);
      return false;
    }
    setDevicePref(WELCOME_PDF_SEEDED_KEY, true);
    try {
      const url = new URL(welcomePdfPath(), document.baseURI).href;
      const res = await fetcher(url);
      if (!res.ok) {
        setDevicePref(WELCOME_PDF_SEEDED_KEY, false);
        return false;
      }
      const blob = await res.blob();
      const file = new File([blob], welcomePdfName(), { type: 'application/pdf' });
      const result = await importer.importFiles([file], 'sample', { silent: true });
      return result.added.length > 0;
    } catch {
      setDevicePref(WELCOME_PDF_SEEDED_KEY, false);
      return false;
    }
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}
