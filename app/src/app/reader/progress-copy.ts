import { translate } from '../core/app-language';

/** Strings for reading progress. Lives with the reader so the eager copy.ts stays small. */
export const PROGRESS_COPY = {
  markChapter: translate('Mark chapter read', 'تحديد الفصل كمقروء'),
  unmarkChapter: translate('Unmark chapter', 'إلغاء تحديد الفصل'),
  chapterRead: (n: number) => translate(`${n} % read`, `المقروء ${n}٪`),
  finishedAutomatically: translate('Book marked as finished.', 'تم تحديد الكتاب كمكتمل.'),
  chapterPct: (n: number) => `${n}%`,
  chaptersDone: (done: number, total: number) =>
    translate(`${done} of ${total} chapters done`, `الفصول المكتملة: ${done} من ${total}`),
} as const;
