import { appLanguage, translate } from '../core/app-language';
import type { SpecialId, TrackId } from './badge-catalog';
import { THRESHOLDS } from './badge-rules';

/** Arabic counted noun: [one, two, few (3–10), many (11–99, accusative)]. Hundreds and thousands take `one`. */
type ArNoun = readonly [string, string, string, string];

function arCount(n: number, [one, two, few, many]: ArNoun): string {
  if (n === 1) return `${one} واحد`.replace(/ة واحد$/, 'ة واحدة');
  if (n === 2) return two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${n} ${few}`;
  if (rest >= 11) return `${n} ${many}`;
  return `${n} ${one}`;
}

const AR = {
  book: ['كتاب', 'كتابين', 'كتب', 'كتابًا'],
  subject: ['مجال', 'مجالين', 'مجالات', 'مجالًا'],
  point: ['نقطة', 'نقطتين', 'نقاط', 'نقطة'],
  day: ['يوم', 'يومين', 'أيام', 'يومًا'],
  hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  time: ['مرة', 'مرتين', 'مرات', 'مرة'],
} as const satisfies Record<string, ArNoun>;

const en = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** What earning a level takes, for the detail sheet. */
export function levelRequirement(track: TrackId, level: number): string {
  const n = THRESHOLDS[track][level - 1];
  switch (track) {
    case 'horizons':
      return translate(`Finish books in ${en(n, 'subject')}.`, `أنهِ كتبًا في ${n} من المجالات المختلفة.`);
    case 'specialist':
      return translate(`Finish ${en(n, 'book')} in one subject.`, `أنهِ ${arCount(n, AR.book)} في مجال واحد.`);
    case 'library':
      return translate(`Finish ${en(n, 'book')}.`, `أنهِ ${arCount(n, AR.book)}.`);
    case 'researcher':
      return translate(
        `Collect ${en(n, 'point')}: a highlight is 1, a note 3 and a summary 10.`,
        `اجمع ${arCount(n, AR.point)}: التظليل بنقطة، والملاحظة بـ3، والملخص بـ10.`,
      );
    case 'review':
      return translate(`Review your cards on ${en(n, 'day')}.`, `راجع بطاقاتك في ${arCount(n, AR.day)}.`);
    case 'days':
      return translate(`Read on ${en(n, 'day')}. They need not be in a row.`, `اقرأ في ${arCount(n, AR.day)}، ولا يلزم أن تكون متتالية.`);
    case 'hours':
      return translate(`Read for ${en(n, 'hour')} in total.`, `اقرأ ${arCount(n, AR.hour)} في المجمل.`);
    case 'perseverance':
      return translate(`Finish ${en(n, 'book')} of 500 pages or more.`, `أنهِ ${arCount(n, AR.book)} من 500 صفحة أو أكثر.`);
    case 'goals':
      return translate(`Reach your reading goal ${en(n, 'time')}.`, `حقّق هدف القراءة ${arCount(n, AR.time)}.`);
  }
}

/** The track's measure with its unit, for progress lines. */
export function measureText(track: TrackId, value: number): string {
  const n = track === 'hours' ? Math.floor(value) : Math.round(value);
  switch (track) {
    case 'horizons':
      return translate(en(n, 'subject'), arCount(n, AR.subject));
    case 'specialist':
    case 'library':
    case 'perseverance':
      return translate(en(n, 'book'), arCount(n, AR.book));
    case 'researcher':
      return translate(en(n, 'point'), arCount(n, AR.point));
    case 'review':
    case 'days':
      return translate(en(n, 'day'), arCount(n, AR.day));
    case 'hours':
      return translate(en(n, 'hour'), arCount(n, AR.hour));
    case 'goals':
      return translate(en(n, 'goal reached', 'goals reached'), arCount(n, AR.time));
  }
}

export const SPECIAL_REQUIREMENT: Record<SpecialId, () => string> = {
  'fresh-start': () => translate(
    'Come back after two weeks or more without reading, then read on three days within a week.',
    'عُد بعد أسبوعين أو أكثر من الانقطاع، ثم اقرأ في ثلاثة أيام خلال أسبوع.',
  ),
  dawn: () => translate('Read for 10 minutes or more, starting between 4 and 7 AM, on 20 different days.', 'اقرأ 10 دقائق أو أكثر تبدأ بين الرابعة والسابعة صباحًا، في 20 يومًا مختلفًا.'),
  night: () => translate('Read for 10 minutes or more, starting between 9 PM and midnight, on 20 different days.', 'اقرأ 10 دقائق أو أكثر تبدأ بين التاسعة مساءً ومنتصف الليل، في 20 يومًا مختلفًا.'),
  thousand: () => translate('Finish a book of 1,000 pages or more.', 'أنهِ كتابًا من 1000 صفحة أو أكثر.'),
  active: () => translate(
    'Within one week, read, write a note, write a summary and review your cards.',
    'خلال أسبوع واحد: اقرأ، واكتب ملاحظة، واكتب ملخصًا، وراجع بطاقاتك.',
  ),
  balanced: () => translate('Reach level 2 in five different tracks.', 'اصعد إلى المستوى الثاني في خمسة مسارات مختلفة.'),
};

export const BADGES_COPY = {
  title: translate('Badges', 'الأوسمة'),
  about: translate('About badges', 'عن الأوسمة'),
  aboutBody: translate(
    'In Iqra, badges and statistics do not measure your knowledge or culture. They help you follow your progress, build your habits and keep going on your journey of learning. The real value of reading is in what you understand, learn and apply, and in its effect on your thoughts, behavior and life. What people truly know you by is the effect of your knowledge, not your numbers and badges. Let your achievements push you to keep going, not become a goal in themselves.',
    'في اقرأ، الأوسمة والإحصائيات ليست مقياسًا لعلمك أو ثقافتك، بل مؤشرات تساعدك على متابعة تقدمك، وبناء عاداتك، والاستمرار في رحلتك المعرفية. فالقيمة الحقيقية للقراءة فيما تفهمه وتتعلمه وتطبقه، وفي أثرها على أفكارك وسلوكك وحياتك. وما يعرفك به الناس حقًا هو أثر معرفتك، لا أرقامك وأوسمتك. اجعل إنجازاتك دافعًا للاستمرار، لا غايةً في حد ذاتها.',
  ),
  motto: translate('Knowledge is the goal; numbers are the means.', 'المعرفة غاية، والأرقام وسيلة.'),
  priorEarned: (n: number) =>
    translate(
      `Your reading so far has already earned you ${en(n, 'badge')}.`,
      `قراءتك السابقة أكسبتك ${arCount(n, ['وسام', 'وسامين', 'أوسمة', 'وسامًا'])} حتى الآن.`,
    ),
  start: translate('Start', 'ابدأ'),
  done: translate('Done', 'تم'),
  close: translate('Close', 'إغلاق'),
  specials: translate('Special badges', 'أوسمة خاصة'),
  newBadge: translate('New', 'جديد'),
  newBadgeEarned: translate('New badge', 'وسام جديد'),
  newBadges: (n: number) => translate(`${n} new badges`, `${n} أوسمة جديدة`),
  viewBadges: translate('See your badges', 'عرض أوسمتك'),
  level: (n: number) => translate(`Level ${n} of 6`, `المستوى ${n} من 6`),
  noLevel: translate('Not started', 'لم يبدأ بعد'),
  topLevel: translate('Highest level reached', 'بلغت أعلى مستوى'),
  nextLevel: (value: string, target: string) => translate(`${value} of ${target}`, `${value} من ${target}`),
  earnedOn: (date: string) => translate(`Earned ${date}`, `حصلت عليه في ${date}`),
  notEarned: translate('Not earned yet', 'لم تحصل عليه بعد'),
  locked: translate('Locked', 'مقفل'),
  howToEarn: translate('How to earn it', 'كيف تحصل عليه'),
  ladder: translate('Levels', 'المستويات'),
  missingSubjects: (n: number) =>
    translate(
      `${en(n, 'finished book has', 'finished books have')} no subject. Add subjects to count them here.`,
      `${arCount(n, AR.book)} منتهية بلا مجال. أضف مجالاتها لتُحتسب هنا.`,
    ),
  addSubjects: translate('Add subjects', 'أضف المجالات'),
};

export function formatEarnedDate(ms: number): string {
  return new Date(ms).toLocaleDateString(appLanguage === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}
