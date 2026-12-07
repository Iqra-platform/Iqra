import { translate } from '../core/app-language';

/** Copy for the Community tab. Circles and Leaderboard are not built yet. */
export const COMMUNITY_COPY = {
  title: translate('Community', 'المجتمع'),
  views: translate('Community features', 'ميزات المجتمع'),
  soon: translate('Coming soon', 'قريبًا'),
  preview: translate('Preview', 'معاينة'),
  previewTitle: translate('What it will look like', 'كيف ستبدو'),
  privacy: translate('Nothing is shared until you choose to join.', 'لا تتم مشاركة أي شيء حتى تختار الانضمام.'),
  circles: {
    tab: translate('Circles', 'الحلقات'),
    body: translate('Small groups reading the same book, sharing notes and keeping each other going.', 'مجموعات صغيرة تقرأ الكتاب نفسه وتتشارك الملاحظات ويشجّع بعضها بعضًا.'),
    examples: [
      { title: translate('Book club', 'نادي الكتاب'), meta: translate('6 readers · 34 shared notes', '6 قرّاء · 34 ملاحظة مشتركة') },
      { title: translate('Weekend reading circle', 'حلقة قراءة نهاية الأسبوع'), meta: translate('12 readers · chapter 4 this week', '12 قارئًا · الفصل 4 هذا الأسبوع') },
    ],
  },
  leaderboard: {
    tab: translate('Leaderboard', 'لوحة المتصدرين'),
    body: translate('See how your reading time compares with friends each week.', 'قارن وقت قراءتك بأصدقائك كل أسبوع.'),
    examples: [
      { title: translate('1 · Reader', '1 · قارئ'), meta: translate('5 h 20 min this week', '5 س 20 د هذا الأسبوع') },
      { title: translate('2 · Reader', '2 · قارئ'), meta: translate('4 h 05 min this week', '4 س 5 د هذا الأسبوع') },
      { title: translate('3 · You', '3 · أنت'), meta: translate('3 h 10 min this week', '3 س 10 د هذا الأسبوع') },
    ],
  },
};
