import { translate } from '../core/app-language';

export class EpubError extends Error {
  constructor(readonly reason: 'unreadable' | 'large' | 'protected' | 'layout' | 'media') {
    super(reason);
  }
}

export function epubErrorMessage(error: EpubError): string {
  switch (error.reason) {
    case 'protected': return translate('This EPUB is protected. Choose a DRM-free copy.', 'ملف EPUB محمي. اختر نسخة بلا حماية رقمية.');
    case 'layout': return translate('This EPUB uses a fixed layout. Choose a reflowable edition.', 'يستخدم ملف EPUB تخطيطًا ثابتًا. اختر نسخة قابلة لإعادة تدفق النص.');
    case 'media': return translate('This EPUB includes synchronized media. Choose an edition without media overlays.', 'يحتوي ملف EPUB على وسائط متزامنة. اختر نسخة دون وسائط متزامنة.');
    case 'large': return translate('This EPUB exceeds the size Iqra can open.', 'يتجاوز ملف EPUB الحجم الذي يمكن لتطبيق اقرأ فتحه.');
    case 'unreadable': return translate('This EPUB could not be read. Try another copy.', 'تعذّرت قراءة ملف EPUB. جرّب نسخة أخرى.');
  }
}
