import { translate } from '../core/app-language';

/** All Settings copy. Lazy: never import this from the main bundle except through import(). */
export const SETTINGS_COPY = {
  title: translate('Profile', 'الملف الشخصي'),
  waitingForWifi: translate('Waiting for Wi-Fi', 'بانتظار اتصال Wi-Fi'),
  sections: {
    account: translate('Sync and account', 'المزامنة والحساب'),
    appearance: translate('Appearance', 'المظهر'),
    storage: translate('Storage', 'التخزين'),
    reminders: translate('Reminders', 'التذكيرات'),
    data: translate('Your data', 'بياناتك'),
  },
  account: {
    syncNow: translate('Sync now', 'المزامنة الآن'),
    syncing: translate('Syncing…', 'جارٍ المزامنة…'),
    lastSynced: (when: string) => translate(`Last synced ${when}`, `آخر مزامنة ${when}`),
    neverSynced: translate('Not synced yet', 'لم تتم المزامنة بعد'),
    syncMobile: translate('Sync on mobile data', 'المزامنة عبر بيانات الجوّال'),
    syncMobileHint: translate(
      'When off, PDFs wait for Wi-Fi to upload or download.',
      'عند إيقافه، ينتظر رفع ملفات PDF وتنزيلها اتصال Wi-Fi.',
    ),
    signOut: translate('Sign out', 'تسجيل الخروج'),
    confirmTitle: translate('Sign out of Iqra?', 'هل تريد تسجيل الخروج من اقرأ؟'),
    confirmBody: translate(
      'Your books and notes stay in your Google Drive, and on this device unless you remove them below.',
      'تبقى كتبك وملاحظاتك في Google Drive وعلى هذا الجهاز ما لم تختر إزالتها أدناه.',
    ),
    clearLabel: translate(
      "Also remove Iqra's data from this device",
      'إزالة بيانات اقرأ من هذا الجهاز أيضًا',
    ),
    clearHint: translate(
      'Removes downloaded PDFs and unsynced work on this device. Nothing in your Google Drive is deleted.',
      'يزيل ملفات PDF المنزّلة والعمل غير المتزامن من هذا الجهاز فقط.',
    ),
    confirm: translate('Sign out', 'تسجيل الخروج'),
    cancel: translate('Cancel', 'إلغاء'),
    clearFailed: translate(
      "Couldn't remove the data from this device. You are signed out; try again.",
      'تعذّرت إزالة البيانات من الجهاز. تم تسجيل خروجك. حاول مرة أخرى.',
    ),
  },
  storage: {
    drive: translate('Google Drive', 'Google Drive'),
    device: translate('This device', 'هذا الجهاز'),
    loading: translate('Loading…', 'جارٍ التحميل…'),
    loadFailed: translate("Couldn't load Drive usage", 'تعذّر تحميل معلومات استخدام Google Drive'),
    retry: translate('Retry', 'إعادة المحاولة'),
    manage: translate('Manage downloads', 'إدارة التنزيلات'),
    legend: {
      books: translate('Books', 'الكتب'),
      other: translate('Other files', 'ملفات أخرى'),
      free: translate('Free', 'المساحة المتاحة'),
      downloads: translate('Downloads', 'التنزيلات'),
      data: translate('Other app data', 'بيانات التطبيق الأخرى'),
      app: translate('App', 'التطبيق'),
    },
    driveSummary: (used: string, of: string | null) =>
      of === null
        ? translate(`${used} used`, `المستخدم: ${used}`)
        : translate(`${used} of ${of} used`, `المستخدم: ${used} من ${of}`),
    barLabel: (what: string) =>
      translate(`${what} storage breakdown`, `تفاصيل مساحة التخزين في ${what}`),
  },
  downloads: {
    title: translate('Downloads', 'التنزيلات'),
    back: translate('Back to profile', 'العودة إلى الملف الشخصي'),
    saveCopy: translate('Save a copy', 'حفظ نسخة'),
    saveCopyOne: (title: string) =>
      translate(
        `Save a copy of ${title} to your Downloads folder`,
        `حفظ نسخة من ${title} في مجلد التنزيلات`,
      ),
    saveCopyHint: translate(
      'Saves a copy of the PDF to your device’s Downloads folder. Your browser can’t open the folder where Iqra keeps its own copy.',
      'يحفظ نسخة من ملف PDF في مجلد التنزيلات على جهازك. يحتفظ اقرأ بنسخته الخاصة في مساحة لا يمكن للمتصفح فتحها.',
    ),
    saveCopyFailed: translate('Couldn’t save a copy. Try again.', 'تعذّر حفظ نسخة. حاول مرة أخرى.'),
    savedCopy: (title: string) => translate(`Saved a copy of ${title}`, `تم حفظ نسخة من ${title}`),
    total: (size: string) => translate(`${size} on this device`, `${size} على هذا الجهاز`),
    removeAll: translate('Remove all downloads', 'إزالة جميع التنزيلات'),
    remove: translate('Remove download', 'إزالة التنزيل'),
    removeOne: (title: string) => translate(`Remove download of ${title}`, `إزالة تنزيل ${title}`),
    empty: translate(
      'No books are downloaded on this device.',
      'لا توجد كتب منزّلة على هذا الجهاز.',
    ),
    lastOpened: (when: string) => translate(`Last opened ${when}`, `آخر فتح ${when}`),
    neverOpened: translate('Not opened yet', 'لم يُفتح بعد'),
    confirmTitle: translate('Remove all downloads?', 'هل تريد إزالة جميع التنزيلات؟'),
    confirmBody: translate(
      'The PDFs are removed from this device only. Your books stay in Google Drive and can be downloaded again. Books still uploading are kept.',
      'تُزال ملفات PDF من هذا الجهاز فقط. يمكنك تنزيل كتبك مجددًا من Google Drive. تبقى الكتب التي يجري رفعها على الجهاز.',
    ),
    confirm: translate('Remove all', 'إزالة الكل'),
    cancel: translate('Cancel', 'إلغاء'),
  },
  reminders: {
    master: translate('Remind me to read', 'ذكّرني بالقراءة'),
    calendarLabel: translate('Google Calendar', 'تقويم Google'),
    phoneLabel: translate('Phone notifications', 'إشعارات الهاتف'),
    phoneNote: translate('A reminder from Iqra on this phone', 'تذكير من اقرأ على هذا الهاتف'),
    phoneDenied: translate(
      'Notifications are off for Iqra. Turn them on in your phone settings, then try again.',
      'إشعارات اقرأ متوقفة. فعّلها في إعدادات الهاتف ثم حاول مرة أخرى.',
    ),
    phoneNeedsPermission: translate(
      'Notifications are off for Iqra on this phone, so phone reminders are paused.',
      'تذكيرات الهاتف متوقفة لأن إشعارات اقرأ غير مفعّلة على هذا الهاتف.',
    ),
    connecting: translate('Connecting to Google Calendar…', 'جارٍ الاتصال بتقويم Google…'),
    denied: translate(
      "Google didn't allow calendar access. Reminders stay off.",
      'لم تمنح Google إذن الوصول إلى التقويم. ستظل التذكيرات متوقفة.',
    ),
    apiDisabled: translate(
      "Google Calendar API isn't enabled for this project. Enable it in Google Cloud Console (APIs & Services → Library → Google Calendar API).",
      'واجهة برمجة تطبيقات تقويم Google غير مفعّلة لهذا المشروع. فعّلها من مكتبة واجهات برمجة التطبيقات في Google Cloud Console.',
    ),
    signInAgain: translate(
      'Google Calendar needs you to sign in again. Try turning reminders on once more.',
      'يطلب تقويم Google تسجيل الدخول مجددًا. حاول تفعيل التذكيرات مرة أخرى.',
    ),
    scopeNotGranted: translate(
      "Google didn't grant calendar access. Check the consent screen scopes.",
      'لم تمنح Google إذن الوصول إلى التقويم. تحقّق من الأذونات في شاشة الموافقة.',
    ),
    unreachable: translate(
      "Couldn't reach Google. Check your connection and try again.",
      'تعذّر الاتصال بـ Google. تحقّق من اتصالك وحاول مرة أخرى.',
    ),
    apiError: (detail: string) =>
      detail
        ? translate(
            `Google Calendar returned an error (${detail}).`,
            `أعاد تقويم Google خطأً (${detail}).`,
          )
        : translate('Google Calendar returned an error.', 'أعاد تقويم Google خطأً.'),
    calendarNote: translate(
      'Reminders appear in your "Iqra" calendar',
      'تظهر التذكيرات في تقويم «Iqra»',
    ),
    days: translate('Days', 'الأيام'),
    dayShort: [
      translate('Sun', 'أحد'),
      translate('Mon', 'اثن'),
      translate('Tue', 'ثلا'),
      translate('Wed', 'أرب'),
      translate('Thu', 'خمي'),
      translate('Fri', 'جمع'),
      translate('Sat', 'سبت'),
    ],
    dayLong: [
      translate('Sunday', 'الأحد'),
      translate('Monday', 'الاثنين'),
      translate('Tuesday', 'الثلاثاء'),
      translate('Wednesday', 'الأربعاء'),
      translate('Thursday', 'الخميس'),
      translate('Friday', 'الجمعة'),
      translate('Saturday', 'السبت'),
    ],
    time: translate('Time', 'الوقت'),
    next: (when: string) => translate(`Next: ${when}`, `التذكير القادم: ${when}`),
    none: translate(
      'No upcoming reminders. Pick at least one day.',
      'لا توجد تذكيرات قادمة. اختر يومًا واحدًا على الأقل.',
    ),
    needsPermission: translate(
      'Iqra needs Google Calendar access again, so your reminders are off for now. Reconnect to turn them back on.',
      'يحتاج اقرأ إلى إذن الوصول إلى تقويم Google مجددًا. أعد ربط التقويم لتفعيل التذكيرات.',
    ),
    reconnect: translate('Reconnect Calendar', 'إعادة ربط التقويم'),
    confirmTitle: translate(
      'Remove upcoming reminders from the calendar?',
      'هل تريد إزالة التذكيرات القادمة من التقويم؟',
    ),
    yes: translate('Yes', 'نعم'),
    no: translate('No', 'لا'),
  },
  data: {
    exportNotes: translate('Export notes (Markdown zip)', 'تصدير الملاحظات (ملف Markdown مضغوط)'),
    exportHint: translate(
      'One Markdown file per book with your highlights, notes, summaries and bookmarks.',
      'ملف Markdown لكل كتاب يتضمّن التظليلات والملاحظات والملخّصات والإشارات المرجعية.',
    ),
    backup: translate('Back up everything', 'نسخ كل البيانات احتياطيًا'),
    backupHint: translate(
      'Save a backup file of your notes, highlights and progress. Your PDF books stay safe in Google Drive.',
      'احفظ نسخة احتياطية من ملاحظاتك وتظليلاتك وتقدّمك. تبقى كتب PDF في Google Drive.',
    ),
    restore: translate('Restore from a backup', 'الاستعادة من نسخة احتياطية'),
    restoreHint: translate(
      'Add a backup file back to this device. Anything newer on this device is kept.',
      'استعد نسخة احتياطية على هذا الجهاز. تُحفظ البيانات الأحدث الموجودة على الجهاز.',
    ),
    noNotes: translate('No notes to export yet.', 'لا توجد ملاحظات لتصديرها بعد.'),
    exported: translate('Notes exported', 'تم تصدير الملاحظات'),
    backedUp: translate('Backup saved', 'تم حفظ النسخة الاحتياطية'),
    exportFailed: translate(
      "Couldn't create the file. Try again.",
      'تعذّر إنشاء الملف. حاول مرة أخرى.',
    ),
    restoreTitle: translate('Restore this backup?', 'هل تريد استعادة هذه النسخة الاحتياطية؟'),
    restoreBody: (counts: string) =>
      translate(
        `This backup has ${counts}. It is merged with what is on this device, and newer data on this device is kept.`,
        `تحتوي النسخة الاحتياطية على ${counts}. تُدمج مع بيانات الجهاز وتُحفظ البيانات الأحدث.`,
      ),
    restoreConfirm: translate('Restore', 'استعادة'),
    restoreCancel: translate('Cancel', 'إلغاء'),
    restored: translate('Backup restored', 'تمت استعادة النسخة الاحتياطية'),
    restoreFailed: translate(
      "Couldn't restore the backup. Nothing was changed.",
      'تعذّرت استعادة النسخة الاحتياطية. لم تتغير بياناتك.',
    ),
    nothingToRestore: translate(
      'This backup has no data to restore.',
      'لا توجد بيانات لاستعادتها في هذه النسخة الاحتياطية.',
    ),
    badRecord: (table: string, n: number) =>
      translate(
        `That backup has a damaged entry (${table}, number ${n}). Nothing was changed.`,
        `تحتوي النسخة الاحتياطية على إدخال تالف (${table}، رقم ${n}). لم تتغير بياناتك.`,
      ),
    errors: {
      'not-json': translate(
        "That file isn't an Iqra backup. Nothing was changed.",
        'الملف ليس نسخة احتياطية من اقرأ. لم تتغير بياناتك.',
      ),
      'wrong-version': translate(
        'That backup was made by a different version of Iqra. Nothing was changed.',
        'أُنشئت النسخة الاحتياطية بإصدار مختلف من اقرأ. لم تتغير بياناتك.',
      ),
      'bad-shape': translate(
        'That backup file is damaged or incomplete. Nothing was changed.',
        'ملف النسخة الاحتياطية تالف أو غير مكتمل. لم تتغير بياناتك.',
      ),
      'too-large': translate(
        'That file is too large to be an Iqra backup (over 50 MB). Nothing was changed.',
        'حجم الملف يتجاوز حد النسخة الاحتياطية البالغ 50 ميغابايت. لم تتغير بياناتك.',
      ),
    },
    counts: {
      books: [translate('book', 'كتاب'), translate('books', 'كتب')],
      annotations: [translate('annotation', 'تعليق'), translate('annotations', 'تعليقات')],
      categories: [translate('category', 'تصنيف'), translate('categories', 'تصنيفات')],
      goals: [translate('goal', 'هدف'), translate('goals', 'أهداف')],
      sessions: [
        translate('reading session', 'جلسة قراءة'),
        translate('reading sessions', 'جلسات قراءة'),
      ],
      review: [translate('saved word', 'كلمة محفوظة'), translate('saved words', 'كلمات محفوظة')],
    },
  },
} as const;
