import { translate } from '../../core/app-language';
import type { GoalPeriod } from '../../stats/goal-period';

const periodLabel = {
  day: translate('today', 'اليوم'),
  week: translate('this week', 'هذا الأسبوع'),
  month: translate('this month', 'هذا الشهر'),
  year: translate('this year', 'هذا العام'),
} satisfies Record<GoalPeriod, string>;

/** Copy for the Library's greeting and Continue reading row. Lazy, with the component that uses it. */
export const TOP_COPY = {
  welcome: (name: string) => translate(`Welcome, ${name}`, `أهلًا، ${name}`),
  welcomeAnon: translate('Welcome', 'أهلًا'),
  streakDays: (n: number) =>
    n === 1
      ? translate('1-day streak', 'سلسلة قراءة ليوم واحد')
      : translate(`${n}-day streak`, `سلسلة قراءة لمدة ${n} يوم`),
  streakNone: translate('No streak yet', 'لا توجد سلسلة قراءة بعد'),
  timeRead: (t: string) => translate(`${t} read`, `وقت القراءة: ${t}`),
  finishedCount: (n: number) =>
    n === 1
      ? translate('1 book finished', 'كتاب واحد مكتمل')
      : translate(`${n} books finished`, `الكتب المكتملة: ${n}`),
  timeToday: (t: string) => translate(`${t} read today`, `وقت القراءة اليوم: ${t}`),
  pagesToday: (n: number) =>
    n === 1
      ? translate('1 page today', 'صفحة واحدة اليوم')
      : translate(`${n} pages today`, `الصفحات اليوم: ${n}`),
  pagesLeft: (n: number, period: GoalPeriod) =>
    translate(
      `${n === 1 ? '1 page' : `${n} pages`} to go ${periodLabel[period]}`,
      `المتبقي ${n} صفحة ${periodLabel[period]}`,
    ),
  booksLeft: (n: number, period: GoalPeriod) =>
    translate(
      `${n === 1 ? '1 book' : `${n} books`} to finish ${periodLabel[period]}`,
      `المتبقي ${n === 1 ? 'كتاب واحد' : `${n} كتب`} لإكماله ${periodLabel[period]}`,
    ),
  timeLeft: (t: string, period: GoalPeriod) =>
    translate(`${t} to go ${periodLabel[period]}`, `المتبقي ${t} ${periodLabel[period]}`),
  goalReached: translate('Goal reached', 'تم تحقيق الهدف'),
  pagesAll: (n: number) =>
    n === 1
      ? translate('1 page read in total', 'صفحة واحدة مقروءة إجمالًا')
      : translate(`${n} pages read in total`, `إجمالي الصفحات المقروءة: ${n}`),
  timeAll: (t: string) => translate(`${t} read in total`, `إجمالي وقت القراءة: ${t}`),
  todaysQuote: translate('Today\u2019s quote', 'اقتباس اليوم'),
  closeQuote: translate('Close', 'إغلاق'),
  continue: translate('Continue reading', 'متابعة القراءة'),
  percentRead: (n: number) => translate(`${n}% read`, `المقروء ${n}٪`),
  openBook: (title: string) => translate(`Open ${title}`, `فتح ${title}`),
} as const;
