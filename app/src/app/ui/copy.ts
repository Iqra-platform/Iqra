import { translate } from '../core/app-language';

/** Keeps a file name in its own direction inside a sentence, so a Latin name stays whole in Arabic text. */
const isolate = (name: string) => `\u2068${name}\u2069`;

export const COPY = {
  welcome: {
    title: translate('Your library, in your own Google Drive', 'مكتبتك في Google Drive الخاص بك'),
    body: translate(
      'Read PDFs and EPUBs on your phone and your PC. Your place, highlights and notes follow you across devices.',
      'اقرأ ملفات PDF وEPUB على هاتفك وحاسوبك. يظل موضع القراءة وتظليلاتك وملاحظاتك معك على أجهزتك.',
    ),
    cta: translate('Continue with Google', 'المتابعة باستخدام Google'),
    downloadAndroid: translate('Download for Android', 'التنزيل لنظام Android'),
    busy: translate('Opening Google…', 'جارٍ فتح Google…'),
    trust: translate(
      'Iqra accesses the files it saves and the files you select in Google Drive. It syncs directly with Google.',
      'يصل اقرأ إلى الملفات التي يحفظها أو التي تختارها من Google Drive. تتم المزامنة مباشرةً مع Google.',
    ),
    cancelled: translate(
      'Sign-in didn’t finish. Try again when you’re ready.',
      'لم يكتمل تسجيل الدخول. حاول مرة أخرى عندما تكون جاهزًا.',
    ),
    offline: translate(
      'Connect to the internet once to sign in. After that, Iqra works offline.',
      'اتصل بالإنترنت لتسجيل الدخول أول مرة. بعد ذلك يمكنك استخدام اقرأ دون اتصال.',
    ),
    warningTitle: translate('Seeing a Google warning?', 'هل يظهر لك تحذير من Google؟'),
    warningBody: translate(
      'Google may say it hasn’t verified Iqra. Choose Advanced, then Go to Iqra.',
      'قد تعرض Google تنبيهًا بأن تطبيق اقرأ غير معتمد. اختر «إعدادات متقدّمة»، ثم «الانتقال إلى Iqra».',
    ),
    features: [
      {
        icon: 'cloud',
        title: translate('Your Drive, your books', 'كتبك على Google Drive'),
        text: translate(
          'Books are stored in your own Google Drive.',
          'تُحفظ الكتب على Google Drive الخاص بك.',
        ),
      },
      {
        icon: 'bookmark',
        title: translate('Pick up where you left off', 'تابع من حيث توقّفت'),
        text: translate(
          'Your page, highlights and notes follow you from phone to PC.',
          'تظل صفحتك وتظليلاتك وملاحظاتك معك على الهاتف والحاسوب.',
        ),
      },
      {
        icon: 'wifiOff',
        title: translate('Works offline', 'يعمل دون اتصال'),
        text: translate(
          'Downloaded books open anywhere, with no signal.',
          'افتح الكتب المنزّلة حتى عندما لا تتوفر شبكة.',
        ),
      },
      {
        icon: 'translate',
        title: translate('Made for Arabic and English', 'يدعم العربية والإنجليزية'),
        text: translate(
          'Right-to-left titles, notes and search feel native.',
          'يدعم العناوين والملاحظات والبحث باللغة العربية واتجاهها من اليمين إلى اليسار.',
        ),
      },
    ],
    previewNote: translate(
      'The question the whole book is trying to answer.',
      'السؤال الذي يحاول الكتاب كله الإجابة عنه.',
    ),
    privacy: translate('Privacy', 'الخصوصية'),
    terms: translate('Terms', 'الشروط'),
  },
  sync: {
    synced: translate('Synced with Google Drive', 'تمت المزامنة مع Google Drive'),
    saving: translate('Saved on this device · syncing', 'محفوظ على هذا الجهاز · جارٍ المزامنة'),
    pending: translate('Saved on this device · syncs shortly', 'محفوظ على هذا الجهاز · ستتم المزامنة قريبًا'),
    held: translate(
      'Sync is paused for maintenance · changes are saved on this device',
      'المزامنة متوقفة مؤقتًا للصيانة · التغييرات محفوظة على هذا الجهاز',
    ),
    offline: translate(
      'Offline · changes are saved on this device',
      'دون اتصال · التغييرات محفوظة على هذا الجهاز',
    ),
    paused: translate(
      'Sync paused · Tap to reconnect',
      'المزامنة متوقفة مؤقتًا · اضغط لإعادة الاتصال',
    ),
    connecting: translate(
      'Connecting to sync…',
      'جاري الاتصال بالمزامنة…',
    ),
    reconnectBanner: translate('Reconnect to keep syncing', 'أعد الاتصال لمتابعة المزامنة'),
    reconnect: translate('Reconnect', 'إعادة الاتصال'),
    error: translate('Sync failed · Tap to retry', 'فشلت المزامنة · اضغط لإعادة المحاولة'),
    failed: translate(
      'Couldn’t sync. Your changes are saved on this device. Try again.',
      'تعذّرت المزامنة. تغييراتك محفوظة على هذا الجهاز. حاول مرة أخرى.',
    ),
    busy: translate(
      'Google Drive isn’t responding right now. Your changes are saved on this device. Try again in a moment.',
      'لا يستجيب Google Drive الآن. تغييراتك محفوظة على هذا الجهاز. حاول بعد قليل.',
    ),
    slow: translate(
      'Google Drive is taking too long to respond. Your changes are saved on this device.',
      'يتأخر Google Drive في الاستجابة. تغييراتك محفوظة على هذا الجهاز.',
    ),
    timedOut: translate(
      'Sync is taking too long. Your changes are saved on this device. Try again.',
      'تستغرق المزامنة وقتًا طويلًا. تغييراتك محفوظة على هذا الجهاز. حاول مرة أخرى.',
    ),
    network: translate(
      'Couldn’t reach Google Drive. Check your connection. Your changes are saved on this device.',
      'تعذّر الاتصال بـ Google Drive. تحقّق من اتصالك. تغييراتك محفوظة على هذا الجهاز.',
    ),
    unreadable: (name: string) =>
      translate(
        `${name} can't be read. It may have been made by a newer version of Iqra.`,
        `تعذّرت قراءة ${name}. ربما أُنشئ بإصدار أحدث من اقرأ.`,
      ),
    driveFull: translate(
      'Your Google Drive is full. Free up space to keep syncing.',
      'امتلأت مساحة Google Drive. وفّر بعض المساحة لمتابعة المزامنة.',
    ),
    wrongAccount: (other: string, stored: string) =>
      translate(
        `You picked ${other}. Iqra is linked to ${stored}.`,
        `اخترتَ ${other}. حساب اقرأ مرتبط بـ ${stored}.`,
      ),
  },
  library: {
    title: translate('Library', 'المكتبة'),
    add: translate('Add book', 'إضافة كتاب'),
    tabs: {
      reading: translate('Reading', 'قيد القراءة'),
      'to-read': translate('To read', 'للقراءة لاحقًا'),
      finished: translate('Finished', 'مكتمل'),
      all: translate('All', 'الكل'),
    },
    paused: translate('Paused', 'متوقف مؤقتًا'),
    continue: translate('Continue reading', 'متابعة القراءة'),
    resume: translate('Resume', 'متابعة'),
    section: translate('Library', 'المكتبة'),
    filter: translate('Filter', 'تصفية'),
    sort: translate('Sort', 'فرز'),
    emptyTitle: translate('Your shelf is waiting', 'رفّك ينتظر كتابه الأول'),
    emptyBody: translate(
      'Pick a PDF or EPUB to get started.',
      'اختر كتابًا بصيغة PDF أو EPUB لتبدأ القراءة.',
    ),
    addFirst: translate('Add your first book', 'أضف كتابك الأول'),
    emptyFiltered: translate('No books match these filters.', 'لا توجد كتب تطابق عوامل التصفية.'),
    clearFilters: translate('Clear filters', 'مسح عوامل التصفية'),
    uploadingElsewhere: translate('Uploading from another device', 'جارٍ الرفع من جهاز آخر'),
    notStarted: translate('Not started', 'لم تبدأ القراءة'),
    finished: translate('Finished', 'مكتمل'),
    search: translate('Search library', 'البحث في المكتبة'),
    searchPlaceholder: translate('Title or author', 'العنوان أو المؤلف'),
    notDownloaded: translate('Not downloaded', 'غير منزّل'),
    reorder: translate('Reorder', 'إعادة الترتيب'),
    removeFilter: (name: string) =>
      translate(`Remove filter ${name}`, `إزالة عامل التصفية ${name}`),
    sortBy: translate('Sort by', 'الفرز حسب'),
    dropHint: translate(
      'Drop PDF or EPUB files to add them to your library',
      'أسقط ملفات PDF أو EPUB لإضافتها إلى مكتبتك',
    ),
  },
  sort: {
    'recent-added': translate('Recently added', 'آخر إضافة'),
    progress: translate('Progress', 'التقدّم'),
    rating: translate('Rating', 'التقييم'),
    title: translate('Title', 'العنوان'),
  },
  filter: {
    title: translate('Filter', 'تصفية'),
    tags: translate('Tags', 'الوسوم'),
    minRating: translate('Minimum rating', 'أدنى تقييم'),
    genres: translate('Genres', 'الأنواع الأدبية'),
    favoritesOnly: translate('Favorites only', 'المفضّلة فقط'),
    downloadedOnly: translate('Downloaded only', 'الكتب المنزّلة فقط'),
    apply: translate('Show books', 'عرض الكتب'),
    reset: translate('Reset', 'إعادة ضبط'),
    any: translate('Any', 'الكل'),
  },
  categoryBar: {
    label: translate('Categories', 'التصنيفات'),
    all: translate('All', 'الكل'),
    uncategorized: translate('Uncategorized', 'غير مصنّف'),
    add: translate('Add category', 'إضافة تصنيف'),
    newLabel: translate('New category name', 'اسم التصنيف الجديد'),
    newPlaceholder: translate('New category', 'تصنيف جديد'),
    renameInput: translate('Category name', 'اسم التصنيف'),
    more: (name: string) => translate(`Actions for ${name}`, `إجراءات ${name}`),
    rename: translate('Rename', 'إعادة التسمية'),
    delete: translate('Delete', 'حذف'),
    moveLeft: translate('Move left', 'نقل إلى اليسار'),
    moveRight: translate('Move right', 'نقل إلى اليمين'),
    duplicate: translate(
      'A category with that name already exists.',
      'يوجد تصنيف بهذا الاسم بالفعل.',
    ),
    empty: translate('Enter a name.', 'أدخل اسمًا.'),
    deleted: (name: string) => translate(`Deleted ${name}`, `حُذف ${name}`),
    selectedCount: (n: number) => translate(`${n} categories`, `التصنيفات: ${n}`),
    loadFailed: translate('Categories couldn\u2019t load', 'تعذّر تحميل التصنيفات'),
    retry: translate('Retry', 'إعادة المحاولة'),
    saveFailed: translate(
      'Couldn’t add the category. Try again.',
      'تعذّرت إضافة التصنيف. حاول مرة أخرى.',
    ),
  },
  import: {
    readingData: translate('Import from another reader', 'استيراد من تطبيق قراءة آخر'),
    duplicate: (n: string) =>
      translate(`${n} is already in your library`, `${n} موجود بالفعل في مكتبتك`),
    unreadable: (n: string) =>
      translate(
        `Couldn’t add “${isolate(n)}”. The file is damaged or isn’t a real PDF. Try downloading it again.`,
        `تعذّرت إضافة «${isolate(n)}». الملف تالف أو ليس PDF حقيقيًا. جرّب تنزيله مرة أخرى.`,
      ),
    rejected: (n: string, reason: string) =>
      translate(`Couldn’t add “${isolate(n)}”. ${reason}`, `تعذّرت إضافة «${isolate(n)}». ${reason}`),
    importFailedMany: (names: string[]) =>
      translate(
        `${names.length} files couldn't be added: ${names.slice(0, 3).map(isolate).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`,
        `${names.length} من الملفات تعذّرت إضافتها: ${names.slice(0, 3).map(isolate).join('، ')}${names.length > 3 ? ` و${names.length - 3} أخرى` : ''}.`,
      ),
    added: (c: number) =>
      c === 1
        ? translate('Book added', 'أُضيف الكتاب')
        : translate(`${c} books added`, `عدد الكتب المضافة: ${c}`),
    uploading: (p: number) =>
      translate(`Uploading to Drive · ${p}%`, `جارٍ الرفع إلى Google Drive · ${p}٪`),
  },
  open: {
    title: translate('This book isn’t on this device', 'هذا الكتاب غير متوفر على هذا الجهاز'),
    stream: translate('Read from Google Drive', 'القراءة من Google Drive'),
    streamHint: translate(
      'Opens now. Nothing is saved on this device.',
      'يفتح الآن دون حفظ نسخة على هذا الجهاز.',
    ),
    download: translate('Download to this device', 'التنزيل على هذا الجهاز'),
    downloadHint: (mb: string) =>
      translate(`${mb} MB · available offline`, `${mb} ميغابايت · متاح دون اتصال`),
    offline: translate(
      'Connect to the internet to read it from Drive or download it.',
      'اتصل بالإنترنت للقراءة من Google Drive أو لتنزيل الكتاب.',
    ),
    downloading: (p: number) => translate(`Downloading · ${p}%`, `جارٍ التنزيل · ${p}٪`),
    downloadingUnknown: translate('Downloading…', 'جارٍ التنزيل…'),
    downloaded: (title: string) =>
      translate(`${title} is ready to read offline.`, `يمكنك قراءة ${title} دون اتصال.`),
    failed: translate(
      'Download failed. Check your connection and try again.',
      'فشل التنزيل. تحقّق من اتصالك وحاول مرة أخرى.',
    ),
  },
  remove: {
    title: translate('Remove book', 'إزالة الكتاب'),
    device: translate('Remove from this device', 'الإزالة من هذا الجهاز'),
    deviceHint: translate(
      'Frees space. The book and your notes stay in your library.',
      'يحرّر مساحة، مع إبقاء الكتاب وملاحظاتك في مكتبتك.',
    ),
    everywhere: translate('Delete everywhere', 'الحذف من كل الأجهزة'),
    everywhereHint: translate(
      'Removes the book and its notes from your devices and deletes its file from Google Drive.',
      'يزيل الكتاب وملاحظاته من أجهزتك ويحذف ملفه من Google Drive.',
    ),
    removedDevice: translate('Removed from this device', 'أُزيل من هذا الجهاز'),
    stillUploading: translate(
      'Still uploading to Drive. Remove it after the upload finishes.',
      'لا يزال الملف يُرفع إلى Google Drive. انتظر حتى ينتهي الرفع ثم أزله.',
    ),
    deleted: (t: string) => translate(`Deleted ${t}`, `حُذف ${t}`),
  },
  details: {
    title: translate('Book details', 'تفاصيل الكتاب'),
    actions: translate('Book actions', 'إجراءات الكتاب'),
    actionsFor: (title: string) => translate('Book actions: ', 'إجراءات الكتاب: ') + title,
    editInfo: translate('Edit book info', 'تعديل معلومات الكتاب'),
    addReview: translate('Add review', 'إضافة مراجعة'),
    editReview: translate('Edit review', 'تعديل المراجعة'),
    reviewSaveFailed: translate('Couldn’t save the review. Try again.', 'تعذّر حفظ المراجعة. حاول مرة أخرى.'),
    reviewSaved: translate('Review saved', 'حُفظت المراجعة'),
    viewStats: translate('View reading stats', 'عرض إحصاءات القراءة'),
    readingStats: translate('Reading stats', 'إحصاءات القراءة'),
    addFavorite: translate('Add to favorites', 'إضافة إلى المفضّلة'),
    removeFavorite: translate('Remove from favorites', 'إزالة من المفضّلة'),
    favoriteAdded: translate('Added to favorites', 'أُضيف إلى المفضّلة'),
    favoriteRemoved: translate('Removed from favorites', 'أُزيل من المفضّلة'),
    favoriteFailed: translate('Couldn’t update favorites. Try again.', 'تعذّر تحديث المفضّلة. حاول مرة أخرى.'),
    titleLabel: translate('Title', 'العنوان'),
    author: translate('Author', 'المؤلف'),
    status: translate('Status', 'الحالة'),
    categories: translate('Categories', 'التصنيفات'),
    newCategory: translate('New category', 'تصنيف جديد'),
    rating: translate('Rating', 'التقييم'),
    review: translate('Review', 'المراجعة'),
    reviewPlaceholder: translate('What did you think?', 'ما رأيك في الكتاب؟'),
    progressMode: translate('Track progress by', 'تتبّع التقدّم حسب'),
    lastPage: translate('Last page reached', 'آخر صفحة وصلت إليها'),
    marked: translate('Pages I mark as read', 'الصفحات التي أحددها كمقروءة'),
    pageMode: translate('Turn pages by', 'تقليب الصفحات عبر'),
    swipe: translate('Swipe horizontally', 'سحب أفقي'),
    scroll: translate('Scroll vertically', 'تمرير رأسي'),
    file: translate('File', 'الملف'),
    onDevice: translate('On this device', 'على هذا الجهاز'),
    notDownloaded: translate('Not downloaded', 'غير منزّل'),
    download: translate('Download', 'تنزيل'),
    removeDownload: translate('Remove download', 'إزالة التنزيل'),
    remove: translate('Remove book', 'إزالة الكتاب'),
    save: translate('Save', 'حفظ'),
    saved: translate('Book details saved', 'حُفظت تفاصيل الكتاب'),
    ratingNone: '—',
    ratingOf: (n: number) => `${n}/10`,
    fileInfo: (mb: string, pages: number) =>
      translate(`PDF · ${mb} MB · ${pages} pages`, `PDF · ${mb} ميغابايت · ${pages} صفحة`),
  },
  status: {
    reading: translate('Reading', 'قيد القراءة'),
    'to-read': translate('To read', 'للقراءة لاحقًا'),
    paused: translate('Paused', 'متوقف مؤقتًا'),
    finished: translate('Finished', 'مكتمل'),
  },
  reread: {
    title: translate('Reset reading progress?', 'هل تريد إعادة ضبط تقدّم القراءة؟'),
    body: translate(
      'This clears your read pages and saved position. Your notes, highlights, bookmarks and reading history are kept.',
      'سيُمسح تحديد الصفحات المقروءة وموضع القراءة المحفوظ. تبقى ملاحظاتك وتظليلاتك وإشاراتك المرجعية وسجل قراءتك كما هي.',
    ),
    confirm: translate('Reset progress', 'إعادة ضبط التقدّم'),
    saveFailed: translate(
      'Couldn’t save the book details. Try again.',
      'تعذّر حفظ تفاصيل الكتاب. حاول مرة أخرى.',
    ),
  },
  common: {
    undo: translate('Undo', 'تراجع'),
    cancel: translate('Cancel', 'إلغاء'),
    close: translate('Close', 'إغلاق'),
  },
  reader: {
    loading: translate('Loading…', 'جارٍ التحميل…'),
    failed: translate('This book couldn\u2019t be opened.', 'تعذّر فتح هذا الكتاب.'),
    back: translate('Back to library', 'العودة إلى المكتبة'),
    retry: translate('Try again', 'حاول مرة أخرى'),
    passwordFailed: translate(
      'This PDF is password protected. Iqra can\u2019t open it yet.',
      'ملف PDF محمي بكلمة مرور. يتعذّر فتحه في اقرأ حاليًا.',
    ),
    networkFailed: translate(
      'Couldn\u2019t load the book. Check your connection and try again.',
      'تعذّر تحميل الكتاب. تحقّق من اتصالك وحاول مرة أخرى.',
    ),
    pageFailed: translate('This page couldn\u2019t be drawn.', 'تعذّر عرض هذه الصفحة.'),
    noText: translate(
      'This page has no selectable text.',
      'لا تحتوي هذه الصفحة على نص قابل للتحديد.',
    ),
    showPage: translate('Show page', 'عرض الصفحة'),
    nextPage: translate('Next page', 'الصفحة التالية'),
    prevPage: translate('Previous page', 'الصفحة السابقة'),
    contents: translate('Contents', 'المحتويات'),
    search: translate('Search', 'بحث'),
    settings: translate('Reading settings', 'إعدادات القراءة'),
    readingMode: translate('Reading mode', 'وضع القراءة'),
    pageView: translate('Page view', 'عرض الصفحة'),
    jumpBack: translate('Back', 'رجوع'),
    jumpForward: translate('Forward', 'إلى الأمام'),
    pageOf: (p: number, n: number) => translate(`${p} of ${n}`, `${p} من ${n}`),
    syncedFrom: (p: number) =>
      translate(
        `Synced from your other device \u00b7 Back to p. ${p}`,
        `تمت المزامنة من جهازك الآخر · العودة إلى ص. ${p}`,
      ),
    backAction: translate('Back', 'رجوع'),
    noContents: translate(
      'This PDF has no chapters. You can still summarize a page range from Notes.',
      'لا يحتوي ملف PDF على فصول. يمكنك تلخيص نطاق من الصفحات من قسم الملاحظات.',
    ),
    notes: translate('Notes', 'الملاحظات'),
    bookmarks: translate('Bookmarks', 'الإشارات المرجعية'),
    searchPlaceholder: translate('Search this book', 'البحث في هذا الكتاب'),
    searchHint: translate('Type at least two letters.', 'اكتب حرفين على الأقل.'),
    searching: (done: number, total: number) =>
      translate(`Searching\u2026 ${done} of ${total} pages`, `جارٍ البحث… ${done} من ${total} صفحة`),
    results: (n: number, capped: boolean) =>
      capped
        ? translate(`First ${n} results`, `أول ${n} نتيجة`)
        : `${n} ${n === 1 ? translate('result', 'نتيجة') : translate('results', 'نتائج')}`,
    noResults: translate('No results.', 'لا توجد نتائج.'),
    view: translate('View', 'طريقة العرض'),
    pageMode: translate('Turn pages by', 'تقليب الصفحات عبر'),
    swipe: translate('Swipe horizontally', 'سحب أفقي'),
    scroll: translate('Scroll vertically', 'تمرير رأسي'),
    realisticTurn: translate('Realistic turn', 'تقليب واقعي'),
    zoom: translate('Zoom', 'التكبير'),
    textSize: translate('Text size', 'حجم النص'),
    pageColor: translate('Page color', 'لون الصفحة'),
    paper: translate('Paper', 'ورقي'),
    sepia: translate('Sepia', 'بُنّي فاتح'),
    night: translate('Night', 'ليلي'),
    saved: translate('Saved', 'تم الحفظ'),
  },
  // Added in Task 2 for the app shell and placeholder pages.
  nav: {
    library: translate('Library', 'المكتبة'),
    notes: translate('Notes', 'الملاحظات'),
    review: translate('Review', 'المراجعة'),
    stats: translate('Stats', 'الإحصاءات'),
    community: translate('Community', 'المجتمع'),
    /** Short tab label: the full Arabic title does not fit five tabs at 320 px. */
    profileTab: translate('Profile', 'الملف'),
    profile: translate('Profile', 'الملف الشخصي'),
    settings: translate('Settings', 'الإعدادات'),
  },
  placeholder: { notesTitle: translate('Notes', 'الملاحظات') },
  annotations: {
    highlight: translate('Highlight', 'تظليل'),
    note: translate('Note', 'ملاحظة'),
    copy: translate('Copy', 'نسخ'),
    copied: translate('Copied', 'تم النسخ'),
    copyFailed: translate('Couldn’t copy.', 'تعذّر النسخ.'),
    saveFailed: translate('Couldn’t save that. Try again.', 'تعذّر الحفظ. حاول مرة أخرى.'),
    cantAnchor: translate(
      'Couldn’t attach this selection. Try selecting a little less.',
      'تعذّر ربط التحديد. جرّب تحديد نص أقصر.',
    ),
    notePlaceholder: translate('Write a note…', 'اكتب ملاحظة…'),
    tags: translate('Tags', 'الوسوم'),
    addTag: translate('Add a tag', 'إضافة وسم'),
    delete: translate('Delete', 'حذف'),
    deleted: translate('Deleted', 'تم الحذف'),
    edit: translate('Edit', 'تعديل'),
    save: translate('Save', 'حفظ'),
    colors: {
      yellow: translate('Yellow', 'أصفر'),
      green: translate('Green', 'أخضر'),
      blue: translate('Blue', 'أزرق'),
      pink: translate('Pink', 'وردي'),
    },
    highlightSaved: translate('Highlight saved', 'حُفظ التظليل'),
    addToReview: translate('Add to Review', 'إضافة إلى المراجعة'),
    inReview: translate('In Review', 'في المراجعة'),
    addedToReview: translate('Added to Review', 'أُضيف إلى المراجعة'),
    reviewFailed: translate(
      'Couldn’t add that to Review. Try again.',
      'تعذّرت الإضافة إلى المراجعة. حاول مرة أخرى.',
    ),
    area: translate('Highlight an area', 'تظليل منطقة'),
    sideNote: translate('Side note', 'ملاحظة جانبية'),
    sideNoteOn: (p: number) =>
      translate(`+ Side note on p. ${p}`, `إضافة ملاحظة جانبية في ص. ${p}`),
    summary: translate('Summary', 'ملخّص'),
    bookSummary: translate('Book summary', 'ملخّص الكتاب'),
    pageRangeSummary: translate('+ Page-range summary', 'إضافة ملخّص لنطاق صفحات'),
    fromPage: translate('From page', 'من صفحة'),
    toPage: translate('To page', 'إلى صفحة'),
    bookmark: translate('Bookmark', 'إشارة مرجعية'),
    addBookmark: translate('Bookmark this page', 'إضافة إشارة مرجعية لهذه الصفحة'),
    removeBookmark: translate('Remove bookmark', 'إزالة الإشارة المرجعية'),
    bookmarkAdded: translate('Bookmarked', 'أُضيفت الإشارة المرجعية'),
    noBookmarks: translate(
      'No bookmarks yet. Tap the bookmark button while reading.',
      'لا توجد إشارات مرجعية بعد. اضغط زر الإشارة المرجعية أثناء القراءة.',
    ),
    onThisPage: translate('On this page', 'في هذه الصفحة'),
    restOfBook: translate('Rest of the book', 'بقية الكتاب'),
    noNotes: translate(
      'Ideas worth keeping will live here. Select text to highlight it or add a note.',
      'هنا تبقى الأفكار التي تستحق. حدّد نصًا لتظليله أو أضف ملاحظة.',
    ),
    filters: {
      all: translate('All', 'الكل'),
      highlights: translate('Highlights', 'التظليلات'),
      notes: translate('Notes', 'الملاحظات'),
      summaries: translate('Summaries', 'الملخصات'),
      areas: translate('Areas', 'المناطق'),
    },
    pageShort: (p: number) => translate(`p. ${p}`, `ص. ${p}`),
    removeTag: (t: string) => translate(`Remove tag ${t}`, `إزالة الوسم ${t}`),
    suggestedTags: translate('Suggested tags', 'الوسوم المقترحة'),
    showMore: translate('Show more', 'عرض المزيد'),
    showLess: translate('Show less', 'عرض أقل'),
    colorLabel: translate('Color', 'اللون'),
    scopeBook: translate('Whole book', 'الكتاب بالكامل'),
    hubEmptyTitle: translate('Ideas worth keeping', 'أفكارك تستحق أن تبقى'),
    hubEmpty: translate(
      'Write down your thoughts and what you learn as you read, so you can come back to them anytime.',
      'أثناء القراءة، دوّن أفكارك وما تعلّمته لتتمكّن من العودة إليها ومراجعتها في أي وقت.',
    ),
    hubEmptyHint: translate('Your notes will appear here as soon as you add them.', 'ستظهر هنا ملاحظاتك بمجرد إضافتها.'),
    hubNoResults: translate(
      'Nothing matches. Try fewer words or clear the filters.',
      'لا توجد نتائج مطابقة. جرّب كلمات أقل أو امسح عوامل التصفية.',
    ),
    hubSearch: translate('Search notes, tags and books', 'البحث في الملاحظات والوسوم والكتب'),
    pageRange: (a: number, b: number) => translate(`p. ${a}–${b}`, `ص. ${a}–${b}`),
  },
} as const;
