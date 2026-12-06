import { DEFAULT_PAGE_MODE, DEFAULT_PROGRESS_MODE } from './defaults';
import type { Book, Settings } from './models';

export type PageTurnPreference = Book['pageMode'] | 'curl';

type ReadingSettings = Pick<Settings, 'defaultPageMode' | 'defaultPageCurl' | 'defaultEpubPageCurl' | 'defaultProgressMode'>;

export function defaultTurn(format: Book['format'], settings?: ReadingSettings): PageTurnPreference {
  if (format === 'epub') return settings?.defaultEpubPageCurl ? 'curl' : 'scroll';
  const mode = settings?.defaultPageMode ?? DEFAULT_PAGE_MODE;
  return mode === 'swipe' && settings?.defaultPageCurl ? 'curl' : mode;
}

/** The settings relevant to the format, expressed in the book's backward-compatible fields. */
export function readingDefaults(format: Book['format'], settings?: ReadingSettings): Pick<Book, 'pageMode' | 'pageCurl' | 'progressMode'> {
  const turn = defaultTurn(format, settings);
  return {
    pageMode: turn === 'curl' ? 'swipe' : turn,
    ...(turn === 'curl' ? { pageCurl: true } : {}),
    progressMode: format === 'epub' ? 'last-page' : settings?.defaultProgressMode ?? DEFAULT_PROGRESS_MODE,
  };
}
