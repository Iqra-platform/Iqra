import { translate } from '../../core/app-language';
import type { ReadingImport, ReadingImportSource } from '../../core/models';

export const readingImportSources: Record<ReadingImportSource, { name: string; guide: string; accept: string; helpUrl?: string }> = {
  kindle: {
    name: 'Amazon Kindle',
    guide: translate('In Kindle, open a book’s Notebook and export its notes. Choose the HTML attachment or My Clippings.txt from a Kindle device.',
      'افتح دفتر الملاحظات في Kindle وصدّر ملاحظات الكتاب. اختر مرفق HTML أو ملف My Clippings.txt من جهاز Kindle.'),
    accept: '.txt,.html,.htm',
    helpUrl: 'https://www.aboutamazon.co.uk/news/devices/7-things-you-can-do-on-a-kindle-you-may-not-know-about',
  },
  'play-books': {
    name: 'Google Play Books',
    guide: translate('In Google Takeout, select Google Play Books and create a ZIP export. Choose the ZIP or the book’s HTML file from the archive.',
      'اختر Google Play Books في Google Takeout وأنشئ ملف ZIP. اختر ملف ZIP أو ملف HTML الخاص بالكتاب من الأرشيف.'),
    accept: '.zip,.html,.htm',
    helpUrl: 'https://support.google.com/googleplay/answer/3165868?co=GENIE.Platform%3DDesktop&hl=en',
  },
  pdf: {
    name: translate('Annotated PDF', 'ملف PDF يتضمن تعليقات'),
    guide: translate('Choose a PDF saved with highlights or comments. You can add that copy to Iqra and link its annotations.',
      'اختر ملف PDF محفوظًا مع التمييزات أو التعليقات. يمكنك إضافة تلك النسخة إلى اقرأ وربط تعليقاتها.'),
    accept: '.pdf,application/pdf',
  },
};

export function importedStatus(status: ReadingImport['status']): string {
  switch (status) {
    case 'to-read': return translate('To read', 'للقراءة');
    case 'reading': return translate('Reading', 'قيد القراءة');
    case 'paused': return translate('Paused', 'متوقف مؤقتًا');
    case 'finished': return translate('Finished', 'مكتمل');
    default: return '';
  }
}
