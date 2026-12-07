import { translate } from '../core/app-language';
import { AR, arCount } from '../core/plural';

/** Strings for reading progress. Lives with the reader so the eager copy.ts stays small. */
export const PROGRESS_COPY = {
  markChapter: translate('Mark chapter as read', 'تحديد الفصل كمقروء'),
  unmarkChapter: translate('Unmark chapter as read', 'إلغاء تحديد الفصل كمقروء'),
  chapterRead: (n: number) => translate(`${n}% read`, `قرأت ${n}٪`),
  finishedAutomatically: translate('You finished this book. Well done!', 'أنهيت هذا الكتاب. أحسنت!'),
  chapterPct: (n: number) => `${n}%`,
  chaptersDone: (done: number, total: number) =>
    translate(`${done} of ${total} chapters done`, `أنهيت ${done} من ${arCount(total, AR.chapter)}`),
} as const;
