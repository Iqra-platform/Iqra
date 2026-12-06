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
  empty: {
    title: translate('No cards to review yet', 'لا توجد بطاقات للمراجعة بعد'),
    body: translate(
      'Select a word or a sentence while you read, tap Translate, then Save to Review. You can also add a highlight or a note to Review. It will show up here, ready to practice.',
      'حدّد كلمة أو جملة أثناء القراءة، ثم اختر «ترجمة» و«حفظ للمراجعة». يمكنك أيضًا إضافة تظليل أو ملاحظة لمراجعتها هنا.',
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
