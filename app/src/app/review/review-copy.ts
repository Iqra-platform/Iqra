import { translate } from '../core/app-language';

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
    saved: translate('Saved to Review', 'تم الحفظ للمراجعة'),
    savedAgain: translate('Updated in Review', 'تم التحديث في المراجعة'),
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
      'Nothing matches. Try fewer words or clear the filters.',
      'لا توجد نتائج مطابقة. جرّب كلمات أقل أو امسح عوامل التصفية.',
    ),
  },
  empty: {
    title: translate('Your notebook is empty', 'دفتر المراجعة فارغ'),
    body: translate(
      'Select a word or a sentence while you read, tap Translate, then Save to Review. You can also add a highlight or a note to Review. It will show up here, ready to practise.',
      'حدّد كلمة أو جملة أثناء القراءة، ثم اختر «ترجمة» و«حفظ للمراجعة». يمكنك أيضًا إضافة تظليل أو ملاحظة للتدرّب عليها هنا.',
    ),
    practiceNone: translate(
      'Nothing is due right now. Come back later, or practise everything anyway.',
      'لا توجد بطاقات مستحقة الآن. عُد لاحقًا أو تدرّب على جميع البطاقات.',
    ),
  },
  practice: {
    start: translate('Practice', 'تدرّب'),
    dueBadge: (n: number) => translate(`${n} due today`, `البطاقات المستحقة اليوم: ${n}`),
    practiceAll: translate('Practise all', 'تدرّب على الكل'),
    practiceFiltered: translate('Practise filtered cards', 'تدرّب على البطاقات المطابقة'),
    flip: translate('Show answer', 'إظهار الإجابة'),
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
    doneTitle: translate('All done for now', 'انتهت المراجعة لهذه الجولة'),
    doneBody: (n: number) =>
      n === 1
        ? translate('You reviewed 1 card.', 'راجعت بطاقة واحدة.')
        : translate(`You reviewed ${n} cards.`, `البطاقات التي راجعتها: ${n}.`),
    back: translate('Back to the list', 'العودة إلى القائمة'),
    again: translate('Practise again', 'تدرّب مرة أخرى'),
    exit: translate('End practice', 'إنهاء التدريب'),
    speak: (l: 'en' | 'ar') =>
      l === 'en'
        ? translate('Listen in English', 'استمع بالإنجليزية')
        : translate('Listen in Arabic', 'استمع بالعربية'),
  },
} as const;
