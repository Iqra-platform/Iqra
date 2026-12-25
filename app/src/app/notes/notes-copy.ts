import { translate } from '../core/app-language';
import { AR, arCount } from '../core/plural';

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
  share: translate('Share', 'مشاركة'),
  clearSearch: translate('Clear search', 'مسح البحث'),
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
  /** Wide layout: the header count, facet column and sort. */
  itemsInBooks: (items: number, books: number) =>
    translate(
      `${items === 1 ? '1 item' : `${items} items`} in ${books === 1 ? '1 book' : `${books} books`}`,
      `${items === 1 ? 'عنصر واحد' : items === 2 ? 'عنصران' : items <= 10 ? `${items} عناصر` : `${items} عنصرًا`} في ${arCount(books, AR.book)}`,
    ),
  filtersLabel: translate('Filter notes', 'تصفية الملاحظات'),
  allBooks: translate('All books', 'جميع الكتب'),
  /** Wide Books filter: how many are picked, and the action that picks none again. */
  booksSelected: (n: number) => translate(`${n} selected`, n === 1 ? 'كتاب واحد محدد' : n === 2 ? 'كتابان محددان' : `${arCount(n, AR.book)} محددة`),
  clearSelection: translate('Clear', 'مسح التحديد'),
  tagsLabel: translate('Tags', 'الوسوم'),
  sortLabel: translate('Sort:', 'الترتيب:'),
  sorts: {
    newest: translate('Newest', 'الأحدث'),
    oldest: translate('Oldest', 'الأقدم'),
    edited: translate('Recently edited', 'المعدّلة مؤخرًا'),
    book: translate('Book title', 'عنوان الكتاب'),
  },
} as const;
