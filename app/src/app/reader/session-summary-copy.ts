import { appLanguage, translate } from '../core/app-language';

const number = new Intl.NumberFormat(appLanguage);

export const SESSION_SUMMARY_COPY = {
  title: translate('Reading session summary', 'ملخص جلسة القراءة'),
  toggle: translate('Show after leaving a book', 'إظهار الملخص بعد الخروج من الكتاب'),
  description: translate('See your active reading time and progress when you close a book.', 'اطّلع على وقت القراءة الفعلي وتقدّمك عند إغلاق الكتاب.'),
  activeTime: translate('Active reading time', 'وقت القراءة الفعلي'),
  pages: translate('Pages read', 'صفحات مقروءة'),
  sections: translate('Sections read', 'أقسام مقروءة'),
  encouragement: translate('Nice work. Keep reading!', 'أحسنت القراءة. واصل رحلتك!'),
  optOut: translate('Don’t show again', 'عدم الإظهار مرة أخرى'),
  optOutHint: translate('Turn it back on in Settings › Reading session summary.', 'يمكنك إظهاره مجددًا من الإعدادات › ملخص جلسة القراءة.'),
  saveError: translate('Could not save your preference. Try again.', 'تعذّر حفظ تفضيلك. حاول مرة أخرى.'),
};

export function sessionDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const units = [
    hours && translate(number.format(hours) + ' h', number.format(hours) + ' س'),
    minutes && translate(number.format(minutes) + ' min', number.format(minutes) + ' د'),
    !hours && (seconds % 60 || !minutes) && translate(number.format(seconds % 60) + ' s', number.format(seconds % 60) + ' ث'),
  ];
  return units.filter(Boolean).join(' ');
}

export const sessionCount = (count: number) => number.format(count);
