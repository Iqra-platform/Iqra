import { translate } from '../core/app-language';

/**
 * Original lines about reading, used in reminders. No attribution. The Arabic lines are adaptations in the same calm,
 * encouraging voice, not word-for-word translations. Lines never blame the reader or press them to read.
 */
export const QUOTE_PAIRS: readonly (readonly [en: string, ar: string])[] = [
  ['A few pages tonight is a book by the end of the month.', 'صفحات قليلة الليلة، وكتاب كامل في آخر الشهر.'],
  ['Your book is right where you left it.', 'كتابك في انتظارك حيث تركته.'],
  ['Ten quiet minutes with a book is ten minutes well spent.', 'عشر دقائق هادئة مع كتاب وقتٌ في محلّه.'],
  ['Read one page. The second one is easier.', 'اقرأ صفحة واحدة، والثانية أسهل.'],
  ['The best time to read is the time you set aside.', 'أفضل وقت للقراءة هو الوقت الذي تخصصه لها.'],
  ['A book left open is an invitation to come back.', 'الكتاب المفتوح دعوة للعودة إليه.'],
  ['Small pages, steady habit, whole libraries.', 'صفحات قليلة، وعادة ثابتة، ومكتبة كاملة.'],
  ['Slow reading still gets to the last page.', 'القراءة المتأنية تصل إلى الصفحة الأخيرة أيضًا.'],
  ['A quiet corner and a good book are all you need.', 'ركن هادئ وكتاب جيد، وهذا يكفي.'],
  ['Today\'s reading becomes tomorrow\'s understanding.', 'قراءة اليوم فهمُ الغد.'],
  ['Where did you stop last time? Start there.', 'أين توقفت آخر مرة؟ ابدأ من هناك.'],
  ['Reading is a quiet way to grow.', 'القراءة طريقة هادئة لتنمو.'],
  ['One chapter before the day ends.', 'فصل واحد قبل أن ينتهي اليوم.'],
  ['A mind fed with good words rests better.', 'العقل الذي يتغذى بالكلمات الطيبة يرتاح أكثر.'],
  ['You do not need a long evening, only a start.', 'لا تحتاج إلى أمسية طويلة، تكفيك البداية.'],
  ['Every page you read today brings the last page closer.', 'كل صفحة تقرؤها اليوم تقرّبك من نهاية كتابك.'],
  ['Make a little room for a book.', 'أفسح في يومك مكانًا صغيرًا لكتاب.'],
  ['Every finished book began with one opened page.', 'كل كتاب أنهيته بدأ بصفحة فتحتها.'],
  ['Read as if the next idea is waiting for you.', 'اقرأ كأن الفكرة التالية تنتظرك.'],
  ['Quiet time and a good book: a fair trade for a busy day.', 'وقت هادئ وكتاب جيد: مكافأة عادلة ليوم مزدحم.'],
  ['No pressure. Just read a little.', 'لا داعي للعجلة، اقرأ قليلًا.'],
  ['Curiosity grows when you feed it pages.', 'الفضول يكبر كلما غذّيته بالصفحات.'],
  ['Let the story or the argument carry you for a while.', 'دع القصة أو الفكرة تأخذك قليلًا.'],
  ['Your future self will thank you for these pages.', 'ستشكر نفسك يومًا على هذه الصفحات.'],
  ['Take the book from the shelf and give it ten minutes.', 'خذ الكتاب من الرف وامنحه عشر دقائق.'],
  ['A highlight today is a memory next month.', 'ما تظلّله اليوم تتذكره الشهر القادم.'],
  ['Reading slowly is still reading.', 'القراءة ببطء قراءة أيضًا.'],
  ['The world can wait while you finish this chapter.', 'العالم يستطيع أن ينتظر حتى تُنهي هذا الفصل.'],
  ['Good habits are built one page at a time.', 'العادات الجيدة تُبنى صفحةً بعد صفحة.'],
  ['Find your place, find your pace, read on.', 'عُد إلى صفحتك، واقرأ على مهلك.'],
  ['Close the day with words worth keeping.', 'اختم يومك بكلمات تستحق أن تبقى.'],
  ['A bookmark is a promise to return.', 'الفاصل وعدٌ بالعودة.'],
  ['Learn something small tonight.', 'تعلّم الليلة شيئًا صغيرًا.'],
  ['Your reading time is yours. Take it.', 'وقت القراءة ملكك، فخذه.'],
  ['Begin where you are. Read what is next.', 'ابدأ من حيث أنت، واقرأ ما يليه.'],
  ['Even a single paragraph moves you forward.', 'حتى فقرة واحدة تأخذك خطوة إلى الأمام.'],
  ['Reading turns spare minutes into knowledge.', 'القراءة تحوّل الدقائق الفائضة إلى معرفة.'],
  ['Let a good book be the end of your day.', 'اجعل كتابًا جيدًا ختام يومك.'],
  ['Another page, another small step.', 'صفحة أخرى، وخطوة صغيرة أخرى.'],
  ['Your book will be glad to see you.', 'كتابك سيسعد بعودتك.'],
];

/** The reminder lines in the app language. */
export const BUILTIN_QUOTES: string[] = QUOTE_PAIRS.map(([en, ar]) => translate(en, ar));
