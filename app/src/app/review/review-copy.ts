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
    views: { list: translate('List', 'قائمة'), book: translate('By book', 'حسب الكتاب') },
    sorts: {
      due: translate('Due date', 'موعد المراجعة'),
      newest: translate('Newest added', 'الأحدث إضافة'),
      hardest: translate('Hardest first', 'الأصعب أولًا'),
      easiest: translate('Easiest first', 'الأسهل أولًا'),
      book: translate('Book, then page', 'الكتاب ثم الصفحة'),
    },
    sortHints: {
      due: translate('Due cards first, under Due now and Later', 'المستحقة أولًا، تحت «مستحق الآن» و«لاحقًا»'),
      newest: undefined,
      hardest: translate('The cards you forget most', 'البطاقات التي تنساها أكثر'),
      easiest: undefined,
      book: undefined,
    },
    sortShort: {
      due: translate('Due', 'الموعد'),
      newest: translate('Newest', 'الأحدث'),
      hardest: translate('Hardest', 'الأصعب'),
      easiest: translate('Easiest', 'الأسهل'),
      book: translate('Book', 'الكتاب'),
    },
    dueNow: (n: number) => translate(`Due now · ${n}`, `مستحق الآن · ${n}`),
    count: (n: number) => translate(n === 1 ? '1 card' : `${n} cards`, arCount(n, AR.card)),
    more: translate('More actions', 'إجراءات أخرى'),
    openNote: translate('Show in Notes', 'عرض في الملاحظات'),
    editWithQuestion: translate('Edit question, note and tags', 'تعديل السؤال والملاحظة والوسوم'),
    questionField: translate('Question (optional)', 'سؤال (اختياري)'),
    questionPlaceholder: translate('What should this remind you of?', 'بمَ يجب أن يذكّرك هذا؟'),
    questionHint: translate('Practice asks this first and shows the text when you flip the card.', 'يظهر السؤال أولًا في المراجعة، ويظهر النص عند قلب البطاقة.'),
    help: translate('Tips', 'طرق سريعة'),
    helpTitle: translate('How Review works', 'كيف تعمل المراجعة'),
    helpPractice: translate('Start practice, recall the answer, then show it.', 'ابدأ المراجعة، وتذكّر الإجابة، ثم اعرضها.'),
    helpGrades: translate(
      'Grade yourself: Again brings the card back in minutes; Hard, Good and Easy space it out more each time.',
      'قيّم نفسك: «مرة أخرى» تعيد البطاقة بعد دقائق، و«صعب» و«جيد» و«سهل» تُبعد موعدها أكثر في كل مرة.',
    ),
    helpBothWays: translate('Words and sentences are asked both ways, in turn.', 'تُسأل الكلمات والجمل بالاتجاهين بالتناوب.'),
    helpQuestion: translate('Add a question to a highlight or note from its menu to be asked it first.', 'أضف سؤالًا إلى أي تظليل أو ملاحظة من قائمتها ليظهر أولًا في المراجعة.'),
    helpSort: translate('The sort button switches between a list and by book, and changes the order.', 'يبدّل زر الترتيب بين القائمة و«حسب الكتاب» ويغيّر الترتيب.'),
    gotIt: translate('Got it', 'فهمت'),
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
