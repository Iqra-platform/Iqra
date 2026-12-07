import { translate } from '../core/app-language';

/** Strings for the Notes hub filters and cards. Lives with the page so the eager copy.ts stays small. */
export const NOTES_COPY = {
  filters: {
    all: translate('All', 'الكل'),
    highlights: translate('Highlights', 'التظليلات'),
    notes: translate('Notes', 'الملاحظات'),
    summaries: translate('Summaries', 'الملخصات'),
    bookmarks: translate('Bookmarks', 'الإشارات المرجعية'),
  },
  typeGroup: translate('Type', 'النوع'),
  categoryGroup: translate('Category', 'التصنيف'),
  uncategorized: translate('Uncategorized', 'غير مصنّف'),
  books: translate('Books', 'الكتب'),
  booksCount: (n: number) => translate(`Books · ${n}`, `الكتب · ${n}`),
  chooseBooks: translate('Choose books', 'اختر كتبًا'),
  clearBooks: translate('Show all books', 'عرض جميع الكتب'),
  done: translate('Done', 'تم'),
  removeBook: (title: string) =>
    translate(`Remove filter: ${title}`, `إزالة عامل التصفية: ${title}`),
  openInBook: translate('Open in book', 'فتح في الكتاب'),
  edit: translate('Edit', 'تعديل'),
  showMore: translate('Show more', 'عرض المزيد'),
  showLess: translate('Show less', 'عرض أقل'),
  justNow: translate('Just now', 'الآن'),
  more: translate('More actions', 'إجراءات أخرى'),
  copyText: translate('Copy text', 'نسخ النص'),
  editNote: translate('Edit note and tags', 'تعديل الملاحظة والوسوم'),
  count: (n: number) => translate(n === 1 ? '1 note' : `${n} notes`, n === 1 ? 'ملاحظة واحدة' : n === 2 ? 'ملاحظتان' : n <= 10 ? `${n} ملاحظات` : `${n} ملاحظة`),
  help: translate('Tips', 'طرق سريعة'),
  helpTitle: translate('Quick ways with cards', 'طرق سريعة مع البطاقات'),
  helpSwipe: (side: 'left' | 'right', action: string) =>
    translate(`Swipe ${side}: ${action}`, `اسحب البطاقة ${side === 'left' ? 'لليسار' : 'لليمين'}: ${action}`),
  gotIt: translate('Got it', 'فهمت'),
} as const;
