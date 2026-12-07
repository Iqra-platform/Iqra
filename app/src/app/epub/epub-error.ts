import { translate } from '../core/app-language';

export class EpubError extends Error {
  constructor(readonly reason: 'unreadable' | 'large' | 'protected' | 'layout') {
    super(reason);
  }
}

export function epubErrorMessage(error: EpubError): string {
  switch (error.reason) {
    case 'protected': return translate(
      'The store that sold it locked it with DRM, and Iqra opens only DRM-free books. Download a DRM-free copy if the store offers one.',
      'المتجر الذي باعه قفله بحماية رقمية (DRM)، واقرأ يفتح الكتب غير المحمية فقط. نزّل نسخة بلا حماية إن كان المتجر يوفّرها.');
    case 'layout': return translate(
      'It’s a fixed-layout EPUB, like a picture book or magazine, which Iqra can’t open yet. Try the PDF or a regular edition.',
      'إنه EPUB بتخطيط ثابت، مثل كتب الصور والمجلات، واقرأ لا يفتح هذا النوع بعد. جرّب نسخة PDF أو نسخة عادية.');
    case 'large': return translate(
      'It’s larger than Iqra can open. Try a smaller edition.',
      'حجمه أكبر مما يستطيع اقرأ فتحه. جرّب نسخة أصغر.');
    case 'unreadable': return translate(
      'The file is damaged or isn’t a real EPUB. Try downloading it again.',
      'الملف تالف أو ليس EPUB حقيقيًا. جرّب تنزيله مرة أخرى.');
  }
}
