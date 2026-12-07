import { translate } from '../core/app-language';

export const ONBOARDING_COPY = {
  steps: [
    {
      id: 'add-pdf',
      title: translate('Import a book', 'استيراد كتاب'),
      body: translate('Choose a book from your device.', 'اختر كتابًا من جهازك أو من Google Drive.'),
    },
    {
      id: 'notes',
      title: translate('Notes', 'الملاحظات'),
      body: translate('Find saved notes and highlights.', 'اعثر على ملاحظاتك وتظليلاتك المحفوظة.'),
    },
    {
      id: 'review',
      title: translate('Review', 'المراجعة'),
      body: translate('Practice what you saved.', 'تدرّب على ما حفظته.'),
    },
    {
      id: 'profile',
      title: translate('Profile', 'الملف الشخصي'),
      body: translate('Your stats, goals and settings.', 'إحصاءاتك وأهدافك وإعداداتك.'),
    },
  ],
  skip: translate('Skip tour', 'تخطّي الجولة'),
  back: translate('Back', 'رجوع'),
  next: translate('Next', 'التالي'),
  done: translate('Done', 'تم'),
  showIntro: translate('Show intro', 'عرض الجولة التعريفية'),
} as const;
