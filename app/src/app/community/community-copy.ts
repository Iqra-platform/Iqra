import { translate } from '../core/app-language';

/** Copy for the Community tab: calm Reading Circles coming soon, no leaderboards. */
export const COMMUNITY_COPY = {
  title: translate('Community', 'المجتمع'),
  subtitle: translate(
    'Calm reading circles without social noise or stressful leaderboards.',
    'حلقات قراءة هادئة بدون ضوضاء الشبكات الاجتماعية أو سباق الأرقام.',
  ),
  soon: translate('Coming soon', 'قريبًا'),
  preview: translate('Early preview', 'معاينة أولية'),
  privacy: translate(
    'Your library, books and notes remain completely private unless you choose to share.',
    'مكتبتك وكتبك وملاحظاتك خاصة بك وحدك ولا تُشارك إلا باختيارك.',
  ),
  circles: {
    heading: translate('Reading Circles are being crafted thoughtfully', 'حلقات القراءة قيد التصميم بعناية'),
    body: translate(
      'Small groups reading together at their own pace, sharing spoiler-safe notes and reflections while keeping full privacy.',
      'مجموعات صغيرة تقرأ معًا بهدوء، تتشارك الملاحظات والتأملات دون حرق للأحداث مع الحفاظ الكامل على الخصوصية.',
    ),
    examples: [
      {
        title: translate('Private study circle', 'حلقة قراءة مع الأصدقاء'),
        meta: translate('6 friends · spoiler-safe notes & summaries', '6 أصدقاء · مشاركة الملاحظات والملخصات دون حرق'),
      },
      {
        title: translate('Monthly reading club', 'نادي القراءة الشهري'),
        meta: translate('Each reader opens their own copy · aligned margin notes', 'كل قارئ يقرأ من نسخته الخاصة · هوامش وملاحظات مشتركة'),
      },
    ],
  },
} as const;
