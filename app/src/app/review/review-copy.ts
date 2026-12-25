import { translate } from '../core/app-language';
import { AR, arCount } from '../core/plural';

export const REVIEW_COPY = {
  title: translate('Review', 'المراجعة'),
  translate: translate('Translate', 'ترجمة'),
  sheet: {
    title: translate('Translate', 'ترجمة'),
    translating: translate('Translating…', 'جارٍ الترجمة…'),
    offline: translate(
      'You’re offline. Translation needs a connection the first time; words you looked up before still work.',
      'أنت غير متصل بالإنترنت. تحتاج الترجمة لأول مرة إلى اتصال. تظل ترجماتك السابقة متاحة.',
    ),
    failed: translate(
      'Couldn’t translate this. Try again in a moment.',
      'تعذّرت الترجمة. حاول مرة أخرى بعد قليل.',
    ),
    tooLong: translate(
      'This is too long to translate here. Select a shorter piece.',
      'النص أطول من أن يُترجم هنا. حدّد نصًا أقصر.',
    ),
    retry: translate('Try again', 'حاول مرة أخرى'),
    save: translate('Save to Review', 'حفظ للمراجعة'),
    saved: translate('Saved to Review', 'حُفظ في المراجعة'),
    savedAgain: translate('Updated in Review', 'حُدّث في المراجعة'),
    saveFailed: translate('Couldn’t save that. Try again.', 'تعذّر الحفظ. حاول مرة أخرى.'),
    speak: translate('Listen', 'استماع'),
    speakSource: translate('Listen to the selected text', 'استمع إلى النص المحدد'),
    speakTranslation: translate('Listen to the translation', 'استمع إلى الترجمة'),
    definition: translate('Definition', 'التعريف'),
    from: (l: 'en' | 'ar') =>
      l === 'en'
        ? translate('English to Arabic', 'من الإنجليزية إلى العربية')
        : translate('Arabic to English', 'من العربية إلى الإنجليزية'),
  },
  list: {
    kinds: {
      all: translate('All', 'الكل'),
      word: translate('Words', 'الكلمات'),
      sentence: translate('Sentences', 'الجمل'),
      note: translate('Notes', 'الملاحظات'),
      highlight: translate('Highlights', 'التظليلات'),
    },
    kindsLabel: translate('Show', 'عرض'),
    edit: translate('Edit', 'تعديل'),
    snooze: translate('Snooze 2 days', 'تأجيل يومين'),
    snoozed: translate('Snoozed for 2 days', 'أُجِّلت المراجعة يومين'),
    delete: translate('Delete', 'حذف'),
    deleted: translate('Deleted', 'تم الحذف'),
    openInBook: translate('Open in book', 'فتح في الكتاب'),
    save: translate('Save', 'حفظ'),
    cancel: translate('Cancel', 'إلغاء'),
    noteLabel: translate('Note', 'ملاحظة'),
    context: translate('Context', 'السياق'),
    page: (n: number) => translate(`p. ${n}`, `ص. ${n}`),
    due: translate('Due', 'موعد المراجعة'),
    dueIn: (days: number) =>
      days <= 0
        ? translate('Due now', 'مستحق الآن')
        : days === 1
          ? translate('Due tomorrow', 'مستحق غدًا')
          : translate(`Due in ${days} days`, `تستحق المراجعة بعد ${days} يوم`),
    noMatches: translate(
      'No matches. Try fewer words or clear the filters.',
      'لا توجد نتائج مطابقة. جرّب كلمات أقل أو ألغِ الفلاتر.',
    ),
  },
  view: {
    dueGroups: {
      overdue: (n: number) => translate(`Overdue · ${n}`, `متأخرة · ${n}`),
      now: (n: number) => translate(`Due now · ${n}`, `مستحقة الآن · ${n}`),
      later: (n: number) => translate(`Later · ${n}`, `لاحقًا · ${n}`),
    },
    helpSwipe: (side: 'left' | 'right') =>
      translate(`Swipe a card ${side} to delete it. You can undo.`, `اسحب البطاقة ${side === 'left' ? 'لليسار' : 'لليمين'} لحذفها، ويمكنك التراجع.`),
    helpSwipeSnooze: (side: 'left' | 'right') =>
      translate(`Swipe a card ${side} to snooze it for 2 days.`, `اسحب البطاقة ${side === 'left' ? 'لليسار' : 'لليمين'} لتأجيلها يومين.`),
    more: translate('More actions', 'إجراءات أخرى'),
    openNote: translate('Show in Notes', 'عرض في الملاحظات'),
    editWithQuestion: translate('Edit question, note and tags', 'تعديل السؤال والملاحظة والوسوم'),
    questionField: translate('Question (optional)', 'سؤال (اختياري)'),
    questionPlaceholder: translate('What should this remind you of?', 'بمَ يجب أن يذكّرك هذا؟'),
    questionHint: translate('Practice asks this first and shows the text when you flip the card.', 'يظهر السؤال أولًا في المراجعة، ويظهر النص عند قلب البطاقة.'),
    help: translate('Tips', 'طرق سريعة'),
    helpTitle: translate('How Review works', 'كيف تعمل المراجعة'),
    helpGrades: translate(
      'Again brings a card back in 10 minutes. The first time, Hard and Good bring it back tomorrow and Easy in 4 days; each right answer spaces it out further.',
      '«مرة أخرى» تعيد البطاقة بعد 10 دقائق. في المرة الأولى يعيدها «صعب» و«جيد» غدًا و«سهل» بعد 4 أيام، وكل إجابة صحيحة تُبعد موعدها أكثر.',
    ),
    helpBothWays: translate('Words and sentences are asked both ways, in turn.', 'تُسأل الكلمات والجمل بالاتجاهين بالتناوب.'),
    helpQuestion: translate('Add a question to a highlight or note from ⋯ to be asked it first.', 'أضف سؤالًا إلى تظليل أو ملاحظة من ⋯ ليظهر أولًا.'),
    gotIt: translate('Got it', 'فهمت'),
    /** The wide Today panel. */
    cardsTotal: (n: number) => (n === 1 ? translate('1 card', 'بطاقة واحدة') : translate(`${n} cards`, arCount(n, AR.card))),
    dueToday: translate('due today', 'للمراجعة اليوم'),
    overdueCount: (n: number) => translate(`${n} overdue`, `${n} متأخرة`),
    dueNowCount: (n: number) => translate(`${n} due now`, `${n} مستحقة الآن`),
    aboutMinutes: (n: number) => translate(`about ${n} min`, `نحو ${n} د`),
    forecastLabel: translate('Cards due in the next 7 days', 'البطاقات المستحقة في الأيام السبعة القادمة'),
    forecastDay: (day: string, n: number) => translate(`${day}: ${n} due`, `${day}: ${n} للمراجعة`),
    today: translate('Today', 'اليوم'),
    /** The pill beside Practice; the number is wrapped in <bdi> by the template. */
    duePill: translate('due', 'مستحقة'),
    practiceLabel: (n: number) => translate(`Practice ${n} cards due today`, `مراجعة ${arCount(n, AR.card)} مستحقة اليوم`),
    columns: { kind: translate('Type', 'النوع'), card: translate('Card', 'البطاقة'), answer: translate('Answer', 'الإجابة'), source: translate('Source', 'المصدر'), due: translate('Due', 'الموعد') },
    showGroup: (n: number) => translate(`Show ${n} later cards`, `عرض ${arCount(n, AR.card)} لاحقة`),
    hideGroup: translate('Hide later cards', 'إخفاء البطاقات اللاحقة'),
    showMore: (n: number) => translate(`Show ${Math.min(n, 50)} more`, `عرض ${Math.min(n, 50)} أخرى`),
    pageNote: translate('Shown 50 at a time', 'تُعرض 50 في كل مرة'),
  },
  empty: {
    title: translate('Come back to what you learned', 'عُد إلى ما تعلّمته'),
    body: translate(
      'Save a word, highlight, or note to Review while you read. You’ll find it here whenever you want to revisit it.',
      'أضف كلمة أو تظليلًا أو ملاحظة إلى المراجعة أثناء القراءة. ستجدها هنا متى أردت الرجوع إليها.',
    ),
    practiceNone: translate(
      'You’re all caught up. Come back later, or practice all cards anyway.',
      'أنهيت كل ما حان موعده. عُد لاحقًا، أو راجع جميع البطاقات الآن.',
    ),
  },
  practice: {
    start: translate('Practice', 'ابدأ المراجعة'),
    dueBadge: (n: number) => translate(`${n} due today`, `${n} للمراجعة اليوم`),
    practiceAll: translate('Practice all', 'مراجعة جميع البطاقات'),
    practiceFiltered: translate('Practice filtered cards', 'مراجعة البطاقات المطابقة'),
    flip: translate('Show answer', 'إظهار الإجابة'),
    questionLabel: translate('Question', 'سؤال'),
    recallOriginal: translate('Recall the original', 'تذكّر النص الأصلي'),
    fromBook: translate('From', 'من'),
    flipHint: translate('Space to flip', 'اضغط مفتاح المسافة لإظهار الإجابة'),
    grades: {
      again: translate('Again', 'مرة أخرى'),
      hard: translate('Hard', 'صعب'),
      good: translate('Good', 'جيد'),
      easy: translate('Easy', 'سهل'),
    },
    progress: (done: number, total: number) =>
      translate(`${done} of ${total}`, `${done} من ${total}`),
    doneTitle: translate('All done for now', 'انتهت جولة المراجعة'),
    doneBody: (n: number) =>
      n === 1
        ? translate('You reviewed 1 card.', 'راجعت بطاقة واحدة.')
        : translate(`You reviewed ${n} cards.`, `راجعت ${arCount(n, AR.card)}.`),
    back: translate('Back to the list', 'العودة إلى القائمة'),
    again: translate('Practice again', 'راجع مرة أخرى'),
    exit: translate('End practice', 'إنهاء المراجعة'),
    speak: (l: 'en' | 'ar') =>
      l === 'en'
        ? translate('Listen in English', 'استمع بالإنجليزية')
        : translate('Listen in Arabic', 'استمع بالعربية'),
  },
} as const;
