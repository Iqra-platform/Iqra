import { DEFAULT_PAGE_MODE, DEFAULT_PROGRESS_MODE } from './defaults';
import type { Book, Settings } from './models';

export type PageTurnPreference = Book['pageMode'] | 'curl';

type ReadingSettings = Pick<Settings, 'defaultPageMode' | 'defaultPageCurl' | 'defaultEpubPageCurl' | 'defaultProgressMode'>;

export function defaultTurn(format: Book['format'], settings?: ReadingSettings): PageTurnPreference {
  if (format === 'epub') return settings?.defaultEpubPageCurl ? 'curl' : 'scroll';
  const mode = settings?.defaultPageMode ?? DEFAULT_PAGE_MODE;
  return mode === 'swipe' && settings?.defaultPageCurl ? 'curl' : mode;
}

export function pageTurnForBook(book: Pick<Book, 'format' | 'pageMode' | 'pageCurl'>): PageTurnPreference {
  if (book.pageMode === 'swipe' && book.pageCurl) return 'curl';
  return book.format === 'epub' ? 'scroll' : book.pageMode;
}

export function pageTurnFields(turn: PageTurnPreference): Pick<Book, 'pageMode' | 'pageCurl'> {
  return { pageMode: turn === 'curl' ? 'swipe' : turn, pageCurl: turn === 'curl' };
}

/** The settings relevant to the format, expressed in the book's backward-compatible fields. */
export function readingDefaults(format: Book['format'], settings?: ReadingSettings): Pick<Book, 'pageMode' | 'pageCurl' | 'progressMode'> {
  return {
    ...pageTurnFields(defaultTurn(format, settings)),
    progressMode: format === 'epub' ? 'last-page' : settings?.defaultProgressMode ?? DEFAULT_PROGRESS_MODE,
  };
}
