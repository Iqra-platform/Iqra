import { translate } from '../../core/app-language';
import { AR, arCount } from '../../core/plural';
import type { GoalPeriod } from '../../stats/goal-period';

const periodLabel = {
  day: translate('today', 'اليوم'),
  week: translate('this week', 'هذا الأسبوع'),
  month: translate('this month', 'هذا الشهر'),
  year: translate('this year', 'هذا العام'),
} satisfies Record<GoalPeriod, string>;

/** Copy for the Library's greeting and Continue reading row. Lazy, with the component that uses it. */
export const TOP_COPY = {
  welcome: (name: string) => translate(`Welcome, ${name}`, `مرحبًا، ${name}`),
  welcomeAnon: translate('Welcome', 'مرحبًا'),
  greetingMorning: (name?: string) =>
    name ? translate(`Good morning, ${name}`, `صباح الخير، ${name}`) : translate('Good morning', 'صباح الخير'),
  greetingAfternoon: (name?: string) =>
    name ? translate(`Welcome, ${name}`, `مرحبًا، ${name}`) : translate('Welcome', 'مرحبًا'),
  greetingEvening: (name?: string) =>
    name ? translate(`Good evening, ${name}`, `مساء الخير، ${name}`) : translate('Good evening', 'مساء الخير'),
  greetingBack: (name?: string) =>
    name ? translate(`Welcome back, ${name}`, `مرحبًا بعودتك، ${name}`) : translate('Welcome back', 'مرحبًا بعودتك'),
  streakDays: (n: number) =>
    n === 1
      ? translate('1-day streak', 'سلسلة قراءة ليوم واحد')
      : translate(`${n}-day streak`, `سلسلة قراءة لمدة ${arCount(n, AR.day)}`),
  streakNone: translate('No streak yet', 'لا توجد سلسلة قراءة بعد'),
  timeRead: (t: string) => translate(`${t} read`, `قرأت ${t}`),
  finishedCount: (n: number) =>
    n === 1
      ? translate('1 book finished', 'أنهيت كتابًا واحدًا')
      : translate(`${n} books finished`, `أنهيت ${arCount(n, AR.book)}`),
  timeToday: (t: string) => translate(`${t} read today`, `قرأت اليوم ${t}`),
  pagesToday: (n: number) =>
    n === 1
      ? translate('1 page today', 'قرأت اليوم صفحة واحدة')
      : translate(`${n} pages today`, `قرأت اليوم ${arCount(n, AR.page)}`),
  pagesLeft: (n: number, period: GoalPeriod) =>
    translate(
      `${n === 1 ? '1 page' : `${n} pages`} to go ${periodLabel[period]}`,
      `تحتاج إلى قراءة ${arCount(n, AR.page)} ${periodLabel[period]}`,
    ),
  booksLeft: (n: number, period: GoalPeriod) =>
    translate(
      `${n === 1 ? '1 book' : `${n} books`} to finish ${periodLabel[period]}`,
      `تحتاج إلى إنهاء ${arCount(n, AR.book)} ${periodLabel[period]}`,
    ),
  timeLeft: (t: string, period: GoalPeriod) =>
    translate(`${t} to go ${periodLabel[period]}`, `تحتاج إلى ${t} من القراءة ${periodLabel[period]}`),
  goalReached: translate('Goal reached!', 'حققت هدفك!'),
  pagesAll: (n: number) =>
    n === 1
      ? translate('1 page read so far', 'قرأت صفحة واحدة حتى الآن')
      : translate(`${n} pages read so far`, `قرأت ${arCount(n, AR.page)} حتى الآن`),
  timeAll: (t: string) => translate(`${t} read so far`, `قرأت ${t} حتى الآن`),
  todaysQuote: translate('Today\u2019s quote', 'اقتباس اليوم'),
  closeQuote: translate('Close', 'إغلاق'),
  continue: translate('Continue reading', 'متابعة القراءة'),
  percentRead: (n: number) => translate(`${n}% read`, `قرأت ${n}٪`),
  openBook: (title: string) => translate(`Open ${title}`, `فتح ${title}`),
  resume: translate('Resume', 'متابعة'),
  details: translate('Details', 'التفاصيل'),
  alsoReading: translate('Recently read', 'قرأتها مؤخرًا'),
  openBooksCount: (n: number) =>
    n === 1
      ? translate('1 open book', 'كتاب واحد مفتوح')
      : translate(`${n} open books`, `${arCount(n, AR.book)} مفتوحة`),
  pageOf: (n: number, total: number) =>
    total > 0 ? translate(`p. ${n} of ${total}`, `ص. ${n} من ${total}`) : translate(`p. ${n}`, `ص. ${n}`),
  pageShort: (n: number) => translate(`p. ${n}`, `ص. ${n}`),
  justNow: translate('just now', 'الآن'),
  /** `when` is a relative time such as "2 hours ago"; `elsewhere` when the newest position came from another device. */
  lastRead: (when: string, elsewhere: boolean) =>
    elsewhere
      ? translate(`Last read ${when} on another device`, `آخر قراءة ${when} على جهاز آخر`)
      : translate(`Last read ${when} on this device`, `آخر قراءة ${when} على هذا الجهاز`),
} as const;
