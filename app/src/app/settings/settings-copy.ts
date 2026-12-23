import { translate } from '../core/app-language';

/** All Settings copy. Lazy: never import this from the main bundle except through import(). */
export const SETTINGS_COPY = {
  title: translate('Profile', 'الملف الشخصي'),
  settingsTitle: translate('Settings', 'الإعدادات'),
  backToProfile: translate('Back to profile', 'العودة إلى الملف الشخصي'),
  waitingForWifi: translate('Waiting for Wi-Fi', 'بانتظار اتصال Wi-Fi'),
  sections: {
    account: translate('Sync and account', 'المزامنة والحساب'),
    appearance: translate('Appearance', 'المظهر'),
    storage: translate('Storage', 'التخزين'),
    reminders: translate('Reminders', 'التذكيرات'),
    data: translate('Your data', 'بياناتك'),
  },
  account: {
    syncGroup: translate('Sync', 'المزامنة'),
    syncNow: translate('Sync now', 'المزامنة الآن'),
    syncing: translate('Syncing…', 'جارٍ المزامنة…'),
    syncLimited: (time: string) =>
      translate(
        `Your changes are saved on this device and sync on their own. Sync now is available again at ${time}.`,
        `تغييراتك محفوظة على هذا الجهاز وتتم مزامنتها تلقائيًا. يمكنك استخدام «المزامنة الآن» مرة أخرى في ${time}.`,
      ),
    lastSynced: (when: string) => translate(`Last synced ${when}`, `آخر مزامنة ${when}`),
    neverSynced: translate('Not synced yet', 'لم تتم المزامنة بعد'),
    syncMobile: translate('Sync on mobile data', 'المزامنة عبر بيانات الجوّال'),
    syncMobileHint: translate(
      'When off, book transfers wait for Wi-Fi.',
      'عند إيقافه، ينتظر رفع الكتب وتنزيلها اتصال Wi-Fi.',
    ),
    sessionEnded: translate('Sync session ended', 'انتهت جلسة المزامنة'),
    sessionEndedHint: (max: number | null) => translate(
      max ? `Your account supports ${max} active devices. Your books and notes are saved here. Reconnect to resume syncing.`
        : 'Your account has an active-device limit. Your books and notes are saved here. Reconnect to resume syncing.',
      max ? `يدعم حسابك ${max} أجهزة نشطة. كتبك وملاحظاتك محفوظة هنا. أعد الاتصال لاستئناف المزامنة.`
        : 'يوجد حد لعدد الأجهزة النشطة في حسابك. كتبك وملاحظاتك محفوظة هنا. أعد الاتصال لاستئناف المزامنة.',
    ),
    reconnect: translate('Reconnect', 'إعادة الاتصال'),
    signedInDevices: (count: number, max: number | null) => translate(
      max ? `Signed-in devices (${count} of ${max})` : `Signed-in devices (${count})`,
      max ? `الأجهزة المسجّل دخولها (${count} من ${max})` : `الأجهزة المسجّل دخولها (${count})`,
    ),
    thisDevice: translate('This device', 'هذا الجهاز'),
    devicePlatform: (platform: string) => platform === 'android' ? translate('Android', 'أندرويد') : translate('Browser', 'متصفح'),
    lastActive: (when: string) => translate(`Last active ${when}`, `آخر نشاط ${when}`),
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
      'Removes downloaded books and unsynced work from this device.',
      'يزيل الكتب المنزّلة والعمل غير المتزامن من هذا الجهاز.',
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
    back: translate('Back to settings', 'العودة إلى الإعدادات'),
    saveCopy: translate('Save a copy', 'حفظ نسخة'),
    saveCopyOne: (title: string) =>
      translate(
        `Save a copy of ${title} to your Downloads folder`,
        `حفظ نسخة من ${title} في مجلد التنزيلات`,
      ),
    saveCopyHint: translate(
      'Saves a copy of the book to your device’s Downloads folder.',
      'يحفظ نسخة من الكتاب في مجلد التنزيلات على جهازك.',
    ),
    saveCopyFailed: translate('Couldn’t save a copy. Try again.', 'تعذّر حفظ نسخة. حاول مرة أخرى.'),
    savedCopy: (title: string) => translate(`Saved a copy of ${title}`, `حُفظت نسخة من ${title}`),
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
      'You can download these books again from Google Drive. Books still uploading stay on this device.',
      'يمكنك تنزيل الكتب مجددًا من Google Drive. تبقى الكتب التي يجري رفعها على الجهاز.',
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
      'Calendar reminders aren’t available right now. Try again later, or use phone notifications.',
      'تذكيرات التقويم غير متاحة حاليًا. حاول لاحقًا، أو استخدم إشعارات الهاتف.',
    ),
    signInAgain: translate(
      'Google Calendar needs you to sign in again. Try turning reminders on once more.',
      'يطلب تقويم Google تسجيل الدخول مجددًا. حاول تفعيل التذكيرات مرة أخرى.',
    ),
    scopeNotGranted: translate(
      'Iqra doesn’t have access to your calendar. Turn reminders on again and allow calendar access.',
      'لا يملك اقرأ إذن الوصول إلى تقويمك. فعّل التذكيرات مرة أخرى واسمح بالوصول إلى التقويم.',
    ),
    unreachable: translate(
      "Couldn't reach Google. Check your connection and try again.",
      'تعذّر الاتصال بـ Google. تحقّق من اتصالك وحاول مرة أخرى.',
    ),
    apiError: translate(
      'Couldn’t update your Google Calendar. Try again in a moment.',
      'تعذّر تحديث تقويم Google. حاول مرة أخرى بعد قليل.',
    ),
    calendarNote: translate(
      'Reminders appear in your "Iqra" calendar',
      'تظهر التذكيرات في تقويم «Iqra»',
    ),
    days: translate('Days', 'الأيام'),
    readingHint: translate('A reminder to get back to your book', 'للعودة إلى كتابك في موعده'),
    how: translate('How should we remind you?', 'كيف نذكّرك؟'),
    phoneChip: translate('Phone notification', 'إشعار على الهاتف'),
    reviewHint: translate('When your cards are ready to review', 'عندما تكون بطاقاتك جاهزة للمراجعة'),
    dayShort: [
      translate('Su', 'ح'),
      translate('Mo', 'ن'),
      translate('Tu', 'ث'),
      translate('We', 'ر'),
      translate('Th', 'خ'),
      translate('Fr', 'ج'),
      translate('Sa', 'س'),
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
    yes: translate('Remove from calendar', 'إزالتها من التقويم'),
    no: translate('Keep in calendar', 'إبقاؤها في التقويم'),
  },
  data: {
    saveGroup: translate('Back up and export', 'النسخ الاحتياطي والتصدير'),
    bringGroup: translate('Restore and import', 'الاستعادة والاستيراد'),
    exportNotes: translate('Export notes (Markdown zip)', 'تصدير الملاحظات (ملف Markdown مضغوط)'),
    exportHint: translate(
      'One Markdown file per book with your highlights, notes, summaries and bookmarks.',
      'ملف Markdown لكل كتاب يتضمّن التظليلات والملاحظات والملخّصات والإشارات المرجعية.',
    ),
    backup: translate('Back up everything', 'نسخ كل البيانات احتياطيًا'),
    backupHint: translate(
      'Save a backup of your notes, highlights, and progress. Your book files are stored in Google Drive.',
      'احفظ نسخة احتياطية من ملاحظاتك وتظليلاتك وتقدّمك. تُحفظ ملفات الكتب في Google Drive.',
    ),
    restore: translate('Restore from a backup', 'الاستعادة من نسخة احتياطية'),
    restoreHint: translate(
      'Add a backup file back to this device. Anything newer on this device is kept.',
      'استعد نسخة احتياطية على هذا الجهاز. تُحفظ البيانات الأحدث الموجودة على الجهاز.',
    ),
    noNotes: translate('No notes to export yet.', 'لا توجد ملاحظات لتصديرها بعد.'),
    exported: translate('Notes exported', 'صُدّرت الملاحظات'),
    backedUp: translate('Backup saved', 'حُفظت النسخة الاحتياطية'),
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
    restored: translate('Backup restored', 'استُعيدت النسخة الاحتياطية'),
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
      readingImports: [translate('imported item', 'عنصر مستورد'), translate('imported items', 'عناصر مستوردة')],
    },
  },
} as const;
