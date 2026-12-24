import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import type { Language } from './settings';

export type DevActionKey =
  | 'highlights'
  | 'notes'
  | 'bookmarks'
  | 'positions'
  | 'readMarks'
  | 'reviews'
  | 'sessions'
  | 'booksImported'
  | 'booksUploaded'
  | 'booksDownloaded'
  | 'uploadBytes'
  | 'downloadBytes';

export type DevDriveOpKey =
  | 'stateList'
  | 'shardRead'
  | 'shardWrite'
  | 'bookUpload'
  | 'bookDownload'
  | 'bookDelete'
  | 'calendar';

export type DevLabDeviceView = {
  installId: string;
  platform: string;
  lastSeenAt: number;
  requests: number;
  state200: number;
  state304: number;
  shardGet: number;
  shardPut: number;
  batch: number;
  liveTicket: number;
  wsUpgrade: number;
  wsBroadcast: number;
  driveUnits: number;
  downBytes: number;
  upBytes: number;
  errors4xx: number;
  errors5xx: number;
};

export type DevLabSnapshot = {
  enabled: true;
  accountId: string;
  startedAt: number;
  resetAt: number | null;
  asOf: number;
  totals: {
    gatewayRequests: number;
    state200: number;
    state304: number;
    shardGet: number;
    shardPut: number;
    batch: number;
    liveTicket: number;
    wsUpgrade: number;
    wsBroadcast: number;
    auth: number;
    books: number;
    calendar: number;
    other: number;
    errors4xx: number;
    errors5xx: number;
    driveUnits: number;
    driveRequests?: number;
    wastedDriveUnits?: number;
    wastedBytes?: number;
    syncWrites: number;
    syncChecks: number;
    downBytes: number;
    upBytes: number;
    estSqliteReads: number;
    estSqliteWrites: number;
  };
  driveOps?: Partial<Record<DevDriveOpKey, number>>;
  errorsByRoute?: Record<string, number>;
  errorsByStatus?: Record<string, number>;
  devices: DevLabDeviceView[];
  readerActions: Record<DevActionKey, number>;
  controlPlane?: {
    estNeonQueries: number;
    estNeonRowsWritten: number;
  };
};

type SearchMatch = { id: string; maskedEmail: string | null };
type LabTab = 'live' | 'calculator' | 'guide';
type CalcSource = 'measured' | 'preset';
type DriveQuotaMode = 'units' | 'requests';

type RouteBar = {
  key: string;
  en: string;
  ar: string;
  helpEn: string;
  helpAr: string;
  count: number;
  share: number;
  tone: 'cache' | 'sync' | 'write' | 'live' | 'books' | 'muted';
};

type ActionTile = {
  key: DevActionKey;
  en: string;
  ar: string;
  value: number;
  isBytes?: boolean;
};

type DriveOpRow = {
  key: DevDriveOpKey;
  en: string;
  ar: string;
  method: string;
  unitCost: number;
  count: number;
  totalUnits: number;
  pct: number;
};

type ServiceTierRow = {
  key: string;
  serviceEn: string;
  serviceAr: string;
  metricEn: string;
  metricAr: string;
  usageLabel: string;
  freeLabel: string;
  usedPct: number;
  paid: boolean;
  costUsd: number;
  noteEn: string;
  noteAr: string;
};

const ACTION_META: { key: DevActionKey; en: string; ar: string; isBytes?: boolean }[] = [
  { key: 'highlights', en: 'Highlights', ar: 'تظليلات' },
  { key: 'notes', en: 'Notes', ar: 'ملاحظات' },
  { key: 'bookmarks', en: 'Bookmarks', ar: 'إشارات مرجعية' },
  { key: 'positions', en: 'Positions', ar: 'مواضع القراءة' },
  { key: 'readMarks', en: 'Read marks', ar: 'علامات القراءة' },
  { key: 'reviews', en: 'Reviews', ar: 'مراجعات' },
  { key: 'sessions', en: 'Sessions', ar: 'جلسات قراءة' },
  { key: 'booksImported', en: 'Books added', ar: 'كتب مضافة' },
  { key: 'booksUploaded', en: 'Books uploaded', ar: 'كتب مرفوعة' },
  { key: 'booksDownloaded', en: 'Books downloaded', ar: 'كتب محمّلة' },
  { key: 'uploadBytes', en: 'Upload bytes', ar: 'حجم الرفع', isBytes: true },
  { key: 'downloadBytes', en: 'Download bytes', ar: 'حجم التحميل', isBytes: true },
];

const DRIVE_OP_META: { key: DevDriveOpKey; en: string; ar: string; method: string; unitCost: number }[] = [
  { key: 'shardRead', en: 'Shard read (sync pull)', ar: 'قراءة جزء مزامنة (سحب)', method: 'files.get (media)', unitCost: 200 },
  { key: 'bookDownload', en: 'Book download', ar: 'تحميل كتاب', method: 'files.get (media)', unitCost: 200 },
  { key: 'stateList', en: 'Initial folder list (adopt)', ar: 'فهرسة أول مرة (List)', method: 'files.list', unitCost: 100 },
  { key: 'shardWrite', en: 'Shard write (PUT / batch item)', ar: 'كتابة جزء مزامنة (حفظ)', method: 'files.create/update', unitCost: 50 },
  { key: 'bookUpload', en: 'Book upload (start/complete)', ar: 'رفع كتاب (بدء/إكمال)', method: 'files.create', unitCost: 50 },
  { key: 'bookDelete', en: 'Book delete', ar: 'حذف كتاب', method: 'files.delete', unitCost: 5 },
  { key: 'calendar', en: 'Calendar reminder call', ar: 'استدعاء تذكير التقويم', method: 'calendar.events', unitCost: 1 },
];

/** Realistic daily baseline for one active reader (Sync v2, 2-min positions, live WS). */
const TYPICAL_READER_DAY = {
  gatewayRequests: 48,
  state304: 18,
  state200: 7,
  driveUnits: 1_550,
  driveRequests: 14,
  sqliteReads: 120,
  sqliteWrites: 22,
  wsBroadcasts: 12,
  downBytes: 850_000,
  upBytes: 90_000,
  cloudRunReq: 0.15,
  neonQueries: 0.4,
};

const MULTIPLIER_OPTIONS: { value: number; en: string; ar: string; hintEn: string; hintAr: string }[] = [
  { value: 1, en: '1× Full day', ar: '1× اليوم كامل', hintEn: 'This test equals a full day', hintAr: 'التجربة = استهلاك يوم كامل' },
  { value: 2, en: '2× Half day', ar: '2× نصف يوم', hintEn: '2 sessions like this / day', hintAr: 'جلستان مثل هذه يوميًا' },
  { value: 4, en: '4× Quarter day', ar: '4× ربع يوم', hintEn: '4 sessions like this / day', hintAr: '4 جلسات مثل هذه يوميًا' },
  { value: 10, en: '10× Quick test', ar: '10× تجربة سريعة', hintEn: 'Short test (~10% of a day)', hintAr: 'اختبار قصير (~10% من اليوم)' },
];

// Official Google Drive API v3 quotas (verified Dec 2026)
const DRIVE_PROJECT_UNITS_PER_MIN = 1_000_000;
const DRIVE_USER_UNITS_PER_MIN = 325_000;
const DAILY_PROTECTION_CAP = 1_000_000;

@Component({
  selector: 'iqra-admin-dev-usage-lab',
  templateUrl: './dev-usage-lab.html',
  styleUrl: './dev-usage-lab.css',
})
export class AdminDevUsageLab {
  readonly language = input.required<Language>();

  readonly activeTab = signal<LabTab>('live');
  readonly driveBreakdownOpen = signal(false);
  readonly neonBreakdownOpen = signal(false);
  readonly openHelp = signal<string | null>(null);
  readonly openRouteHelp = signal<string | null>(null);
  readonly exportNotice = signal('');
  readonly driveMode = signal<DriveQuotaMode>('units');

  readonly emailQuery = signal('');
  readonly matches = signal<SearchMatch[]>([]);
  readonly searching = signal(false);
  readonly selectedAccount = signal<SearchMatch | null>(null);

  readonly loading = signal(false);
  readonly resetting = signal(false);
  readonly error = signal('');
  readonly snapshot = signal<DevLabSnapshot | null>(null);
  readonly refreshSec = signal<0 | 5 | 15>(0);
  readonly nowTick = signal(Date.now());

  // Scale & Cost calculator inputs
  readonly calcSource = signal<CalcSource>('measured');
  readonly multiplier = signal(1);
  readonly mau = signal(5_000);
  readonly dauPct = signal(25);
  readonly paidPct = signal(4);
  readonly arpu = signal(4);

  readonly multiplierOptions = MULTIPLIER_OPTIONS;
  readonly driveOpMeta = DRIVE_OP_META;
  readonly dailyProtectionCap = DAILY_PROTECTION_CAP;

  private refreshTimer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private request?: AbortController;

  constructor() {
    this.clockTimer = setInterval(() => this.nowTick.set(Date.now()), 1_000);
    inject(DestroyRef).onDestroy(() => {
      this.request?.abort();
      if (this.refreshTimer) clearInterval(this.refreshTimer);
      if (this.clockTimer) clearInterval(this.clockTimer);
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  toggleHelp(key: string) {
    this.openHelp.update(curr => curr === key ? null : key);
  }

  toggleRouteHelp(key: string) {
    this.openRouteHelp.update(curr => curr === key ? null : key);
  }

  setNumeric(sig: { set(v: number): void }, raw: string, min: number, max: number) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    sig.set(Math.min(max, Math.max(min, n)));
  }

  readonly elapsedLabel = computed(() => {
    const snap = this.snapshot();
    if (!snap) return '—';
    const ms = Math.max(0, this.nowTick() - snap.startedAt);
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  });

  readonly cacheHitRate = computed(() => {
    const snap = this.snapshot();
    if (!snap) return 0;
    const total = snap.totals.state200 + snap.totals.state304;
    return total > 0 ? Math.round((snap.totals.state304 / total) * 100) : 0;
  });

  readonly totalErrors = computed(() => {
    const t = this.snapshot()?.totals;
    return t ? t.errors4xx + t.errors5xx : 0;
  });

  readonly failureAnalysis = computed(() => {
    const snap = this.snapshot();
    if (!snap) {
      return {
        failed: 0, ratePct: 0, wastedUnits: 0, wastedBytes: 0,
        estCostRun: 0, estCostMonthlyPer1kDau: 0,
        statusList: [] as { code: string; count: number }[],
        routeList: [] as { route: string; count: number }[],
      };
    }
    const t = snap.totals;
    const failed = t.errors4xx + t.errors5xx;
    const ratePct = t.gatewayRequests > 0 ? Math.round((failed / t.gatewayRequests) * 1000) / 10 : 0;
    const wastedUnits = t.wastedDriveUnits ?? 0;
    const wastedBytes = t.wastedBytes ?? 0;
    // Marginal Cloudflare Paid cost per failed request: Workers ($0.30/M) + DO ($0.15/M) ≈ $0.45/M
    const estCostRun = (failed / 1_000_000) * 0.45;
    const estCostMonthlyPer1kDau = estCostRun * this.multiplier() * 1_000 * 30;
    const statusList = Object.entries(snap.errorsByStatus ?? {})
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count);
    const routeList = Object.entries(snap.errorsByRoute ?? {})
      .map(([route, count]) => ({ route, count }))
      .sort((a, b) => b.count - a.count);
    return { failed, ratePct, wastedUnits, wastedBytes, estCostRun, estCostMonthlyPer1kDau, statusList, routeList };
  });

  readonly driveTotalRequests = computed(() => {
    const snap = this.snapshot();
    if (!snap) return 0;
    if (typeof snap.totals.driveRequests === 'number' && snap.totals.driveRequests > 0) return snap.totals.driveRequests;
    // Fallback for snapshots before driveRequests field existed
    return snap.totals.shardGet + snap.totals.shardPut + snap.totals.batch + snap.totals.books + snap.totals.calendar;
  });

  readonly driveRows = computed<DriveOpRow[]>(() => {
    const snap = this.snapshot();
    const fallback: Partial<Record<DevDriveOpKey, number>> = snap ? {
      shardRead: snap.totals.shardGet,
      shardWrite: snap.totals.shardPut + snap.totals.batch,
      bookDownload: snap.totals.books > 0 ? snap.readerActions.booksDownloaded : 0,
      bookUpload: snap.totals.books > 0 ? snap.readerActions.booksUploaded : 0,
      calendar: snap.totals.calendar,
    } : {};
    const ops = snap?.driveOps ?? fallback;
    const rows = DRIVE_OP_META.map(meta => {
      const count = ops[meta.key] ?? 0;
      const totalUnits = count * meta.unitCost;
      return { ...meta, count, totalUnits, pct: 0 };
    });
    const mode = this.driveMode();
    const denom = Math.max(1, rows.reduce((sum, r) => sum + (mode === 'units' ? r.totalUnits : r.count), 0));
    return rows.map(r => ({
      ...r,
      pct: Math.round(((mode === 'units' ? r.totalUnits : r.count) / denom) * 1000) / 10,
    }));
  });

  readonly drivePct = computed(() => {
    const units = this.snapshot()?.totals.driveUnits ?? 0;
    return Math.min(100, Math.round((units / DAILY_PROTECTION_CAP) * 1000) / 10);
  });

  readonly totalTransferredBytes = computed(() => {
    const t = this.snapshot()?.totals;
    return t ? t.downBytes + t.upBytes : 0;
  });

  readonly totalReaderActions = computed(() => {
    const a = this.snapshot()?.readerActions;
    if (!a) return 0;
    return ACTION_META.filter(m => !m.isBytes).reduce((sum, m) => sum + (a[m.key] ?? 0), 0);
  });

  readonly routeBars = computed<RouteBar[]>(() => {
    const snap = this.snapshot();
    if (!snap) return [];
    const t = snap.totals;
    const items: Omit<RouteBar, 'share'>[] = [
      { key: 'state304', en: 'State check (304 cache hit)', ar: 'فحص الحالة (304 كاش بدون Drive)', count: t.state304, tone: 'cache',
        helpEn: 'Checks whether any device changed data. 304 means "nothing new" — answered from DO SQLite only, 0 Google Drive units.',
        helpAr: 'يسأل البوابة هل حدث جديد؟ رد 304 يعني «لا جديد» — يُجاب من كاش SQLite مباشرةً بدون لمس Google Drive (0 وحدة).' },
      { key: 'state200', en: 'State manifest (200)', ar: 'فهرس التغييرات (200)', count: t.state200, tone: 'sync',
        helpEn: 'Returns the list of shard names and revisions when something changed. Usually 0 Drive units (100 units only on very first adopt).',
        helpAr: 'يرجع قائمة أسماء الأجزاء وأرقام نسخها عند وجود جديد. عادةً 0 وحدة Drive (100 وحدة فقط أول مرة عند الفهرسة).' },
      { key: 'shardGet', en: 'Shard GET', ar: 'قراءة أجزاء المزامنة', count: t.shardGet, tone: 'sync',
        helpEn: 'Downloads one changed JSON shard (library, positions, notes, sessions) through Gateway from Drive (200 Drive units each).',
        helpAr: 'يحمّل ملف JSON متغير (مكتبة، مواضع، ملاحظات، جلسات) من Google Drive عبر البوابة (200 وحدة Drive لكل قراءة).' },
      { key: 'shardPut', en: 'Shard PUT', ar: 'حفظ أجزاء المزامنة', count: t.shardPut, tone: 'write',
        helpEn: 'Uploads one modified JSON shard to Google Drive with optimistic lock (50 Drive units each).',
        helpAr: 'يرفع ملف JSON معدّل إلى Google Drive مع قفل تزامن يمنع تعارض الأجهزة (50 وحدة Drive لكل حفظ).' },
      { key: 'batch', en: 'Batch writes', ar: 'كتابة مجمّعة (Batch)', count: t.batch, tone: 'write',
        helpEn: 'Sends multiple dirty shards in one HTTP call to save Gateway requests. Still costs 50 Drive units per shard saved.',
        helpAr: 'يرسل عدة ملفات معدّلة في طلب HTTP واحد لتوفير طلبات البوابة. تكلفة Drive تبقى 50 وحدة لكل ملف تم حفظه.' },
      { key: 'liveTicket', en: 'Live tickets', ar: 'تذاكر الاتصال المباشر', count: t.liveTicket, tone: 'live',
        helpEn: 'Issues a single-use 60-second ticket so WebSocket can connect securely. 0 Drive units.',
        helpAr: 'يُصدر تذكرة مشفرة صالحة 60 ثانية للاستخدام مرة واحدة لفتح WebSocket بأمان. 0 وحدة Drive.' },
      { key: 'wsUpgrade', en: 'WS upgrades', ar: 'اتصالات WebSocket', count: t.wsUpgrade, tone: 'live',
        helpEn: 'Opens a persistent live-sync socket to receive instant updates from your other device. 0 Drive units.',
        helpAr: 'يفتح اتصال مباشر لاستقبال التعديلات الفورية من جهازك الآخر. 0 وحدة Drive.' },
      { key: 'wsBroadcast', en: 'WS broadcasts', ar: 'بث التحديثات المباشر', count: t.wsBroadcast, tone: 'live',
        helpEn: 'Push notification sent inside Gateway to your other open device right after a shard save. 0 Drive units.',
        helpAr: 'إشارة فورية يرسلها الـ Gateway لجهازك الآخر المفتوح بمجرد حفظ أي تعديل. 0 وحدة Drive.' },
      { key: 'books', en: 'Books API', ar: 'طلبات الكتب', count: t.books, tone: 'books',
        helpEn: 'Start/complete book upload (50 units), download PDF/EPUB (200 units), or delete orphaned Drive file (5 units).',
        helpAr: 'بدء/إكمال رفع كتاب (50 وحدة)، تحميل كتاب (200 وحدة)، أو حذف ملف كتاب من Drive (5 وحدات).' },
      { key: 'auth', en: 'Auth & refresh', ar: 'الدخول وتحديث الجلسة', count: t.auth, tone: 'muted',
        helpEn: 'Google sign-in or renewing the short-lived Iqra access token. 0 Drive units.',
        helpAr: 'تسجيل الدخول أو تجديد جلسة اقرأ المؤقتة. 0 وحدة Drive.' },
      { key: 'calendar', en: 'Calendar', ar: 'التقويم', count: t.calendar, tone: 'muted',
        helpEn: 'Creates or updates Google Calendar reading reminder events (1 unit each).',
        helpAr: 'إنشاء أو تحديث أحداث تذكير القراءة في Google Calendar (وحدة واحدة لكل استدعاء).' },
      { key: 'other', en: 'Profile & other', ar: 'الملف الشخصي وأخرى', count: t.other, tone: 'muted',
        helpEn: 'Requests like GET /v1/me (plan, limits, active devices). 0 Drive units.',
        helpAr: 'طلبات عامة مثل GET /v1/me لجلب الباقة والحدود والأجهزة المتصلة. 0 وحدة Drive.' },
    ];
    const max = Math.max(1, ...items.map(i => i.count));
    return items
      .filter(i => i.count > 0 || ['state304', 'shardGet', 'shardPut', 'wsUpgrade', 'wsBroadcast'].includes(i.key))
      .sort((a, b) => b.count - a.count)
      .map(i => ({ ...i, share: Math.round((i.count / max) * 100) }));
  });

  readonly actionTiles = computed<ActionTile[]>(() => {
    const a = this.snapshot()?.readerActions;
    return ACTION_META.map(meta => ({ ...meta, value: a?.[meta.key] ?? 0 }));
  });

  readonly dailyBaseline = computed(() => {
    const source = this.calcSource();
    const snap = this.snapshot();
    if (source === 'preset' || !snap) {
      return { ...TYPICAL_READER_DAY, isPreset: true };
    }
    const mult = this.multiplier();
    return {
      gatewayRequests: snap.totals.gatewayRequests * mult,
      state304: snap.totals.state304 * mult,
      state200: snap.totals.state200 * mult,
      driveUnits: snap.totals.driveUnits * mult,
      driveRequests: this.driveTotalRequests() * mult,
      sqliteReads: snap.totals.estSqliteReads * mult,
      sqliteWrites: snap.totals.estSqliteWrites * mult,
      wsBroadcasts: snap.totals.wsBroadcast * mult,
      downBytes: snap.totals.downBytes * mult,
      upBytes: snap.totals.upBytes * mult,
      // Normal reading sync never wakes Cloud Run or Neon; only sign-in/payments/support/daily ingest (~0.15 req/day).
      cloudRunReq: Math.max(0.15, (snap.totals.auth > 0 ? 0.15 : 0.1) * Math.min(mult, 4)),
      neonQueries: Math.max(0.4, (snap.controlPlane?.estNeonQueries ? 0.4 : 0.25)),
      isPreset: false,
    };
  });

  readonly projection = computed(() => {
    const day = this.dailyBaseline();
    const mau = this.mau();
    const dau = Math.round(mau * (this.dauPct() / 100));
    const paid = Math.round(mau * (this.paidPct() / 100));
    const monthlyRev = paid * this.arpu();

    const monthlyGatewayReq = day.gatewayRequests * dau * 30;
    const dailyGatewayReq = day.gatewayRequests * dau;
    const monthlyDoReq = monthlyGatewayReq + day.wsBroadcasts * dau * 30 * 0.05;
    const dailyDoReq = dailyGatewayReq + day.wsBroadcasts * dau * 0.05;
    const monthlySqliteR = day.sqliteReads * dau * 30;
    const dailySqliteR = day.sqliteReads * dau;
    const monthlySqliteW = day.sqliteWrites * dau * 30;
    const dailySqliteW = day.sqliteWrites * dau;
    const monthlyDriveUnits = day.driveUnits * dau * 30;
    const monthlyDriveReqs = day.driveRequests * dau * 30;
    // Assume peak minute ≈ 5× average minute during active evening reading hours
    const peakDriveUnitsPerMin = ((day.driveUnits * dau) / 1440) * 5;
    const peakDriveReqsPerMin = ((day.driveRequests * dau) / 1440) * 5;
    const monthlyCloudRunReq = day.cloudRunReq * dau * 30;
    const monthlyCloudRunVcpu = monthlyCloudRunReq * 0.12; // ~120ms active CPU per Spring request
    const monthlyCloudRunGib = monthlyCloudRunVcpu * 0.5;   // 512 MiB instance
    const monthlyNeonQueries = day.neonQueries * dau * 30;
    // Transparent Neon breakdown: scale-to-zero keeps 0.25 CU awake for 5 min per wake burst (= 0.0208 CU-hr/wake)
    const neonDailyIngestWakes = 30; // 1 daily governor batch rollup/day
    const neonAuthWakes = Math.min(30 * 24 * 6, mau * 0.06); // occasional sign-ins that wake Neon
    const neonAdminSupportWakes = Math.min(30 * 12 * 4, Math.max(20, dau * 0.01 * 30));
    const neonQueryCuHrs = (monthlyNeonQueries / 10_000) * 0.25;
    const neonWakeCuHrs = (neonDailyIngestWakes + neonAuthWakes + neonAdminSupportWakes) * (5 / 60) * 0.25;
    const monthlyNeonCuHrs = Math.min(720, neonQueryCuHrs + neonWakeCuHrs);
    const monthlyNeonStorageGb = Math.max(0.02, (mau * 2) / 1024); // ~2 KB metadata per account
    const neonBreakdown = [
      { key: 'wakes-ingest', en: 'Daily usage rollup (wake bursts)', ar: 'تجميع الاستخدام اليومي (إيقاظ يومي)', cuHrs: neonDailyIngestWakes * (5 / 60) * 0.25, noteEn: '30 wakes/mo × 5m × 0.25 CU', noteAr: '30 إيقاظ شهريًا × 5 د × 0.25 CU' },
      { key: 'wakes-auth', en: 'Sign-in & account events (wakes)', ar: 'أحداث الدخول والحسابات (إيقاظ)', cuHrs: neonAuthWakes * (5 / 60) * 0.25, noteEn: 'New accounts / sign-in sync', noteAr: 'حسابات جديدة وأحداث دخول' },
      { key: 'wakes-admin', en: 'Admin, payments & support (wakes)', ar: 'الإدارة والمدفوعات والدعم (إيقاظ)', cuHrs: neonAdminSupportWakes * (5 / 60) * 0.25, noteEn: 'Dashboard, coupons, tickets', noteAr: 'لوحة الإدارة والقسائم والتذاكر' },
      { key: 'queries', en: 'Active SQL execution time', ar: 'وقت تنفيذ الاستعلامات الفعلي', cuHrs: neonQueryCuHrs, noteEn: `${this.formatCompact(monthlyNeonQueries)} est. queries/mo`, noteAr: `${this.formatCompact(monthlyNeonQueries)} استعلام تقديري/شهر` },
    ];

    // Free -> Auto Paid triggers
    const cfWorkersPaid = monthlyGatewayReq > 3_000_000 || dailyGatewayReq > 100_000;
    const cfDoReqPaid = dailyDoReq > 100_000 || monthlyDoReq > 3_000_000;
    const cfSqliteReadPaid = dailySqliteR > 5_000_000 || monthlySqliteR > 150_000_000;
    const cfSqliteWritePaid = dailySqliteW > 100_000 || monthlySqliteW > 3_000_000;
    const cfPaidActive = cfWorkersPaid || cfDoReqPaid || cfSqliteReadPaid || cfSqliteWritePaid;

    // Cloudflare Paid shares a single $5/mo base fee across Workers + Durable Objects
    const workersOverage = cfPaidActive ? Math.max(0, (monthlyGatewayReq - 10_000_000) / 1_000_000) * 0.30 : 0;
    const doReqOverage = cfPaidActive ? Math.max(0, (monthlyDoReq - 1_000_000) / 1_000_000) * 0.15 : 0;
    const sqliteReadOverage = cfPaidActive ? Math.max(0, (monthlySqliteR - 25_000_000_000) / 1_000_000) * 0.001 : 0;
    const sqliteWriteOverage = cfPaidActive ? Math.max(0, (monthlySqliteW - 50_000_000) / 1_000_000) * 1.00 : 0;
    const cfBaseCost = cfPaidActive ? 5 : 0;
    const cfTotalCost = cfBaseCost + workersOverage + doReqOverage + sqliteReadOverage + sqliteWriteOverage;

    // Google Cloud Run Always Free (2M req, 180k vCPU-s, 360k GiB-s)
    const cloudRunPaid = monthlyCloudRunReq > 2_000_000 || monthlyCloudRunVcpu > 180_000 || monthlyCloudRunGib > 360_000;
    const cloudRunCost = cloudRunPaid
      ? Math.max(0, (monthlyCloudRunReq - 2_000_000) / 1_000_000) * 0.40
        + Math.max(0, monthlyCloudRunVcpu - 180_000) * 0.000024
        + Math.max(0, monthlyCloudRunGib - 360_000) * 0.0000025
      : 0;

    // Neon Postgres Free (100 CU-hours, 1 GB) -> Launch ($0.106/CU-hr, $0.35/GB)
    const neonPaid = monthlyNeonCuHrs > 100 || monthlyNeonStorageGb > 1;
    const neonCost = neonPaid
      ? monthlyNeonCuHrs * 0.106 + monthlyNeonStorageGb * 0.35
      : 0;

    const totalInfra = cfTotalCost + cloudRunCost + neonCost;
    const net = monthlyRev - totalInfra;
    const marginPct = monthlyRev > 0 ? Math.max(-100, Math.min(100, Math.round((net / monthlyRev) * 100))) : 0;
    const infraSharePct = monthlyRev > 0 ? Math.min(100, Math.round((totalInfra / monthlyRev) * 100)) : (totalInfra > 0 ? 100 : 0);

    const driveMode = this.driveMode();
    const drivePctOfProject = driveMode === 'units'
      ? Math.round((peakDriveUnitsPerMin / DRIVE_PROJECT_UNITS_PER_MIN) * 1000) / 10
      : Math.round((peakDriveReqsPerMin / (DRIVE_PROJECT_UNITS_PER_MIN / 50)) * 1000) / 10;

    const services: ServiceTierRow[] = [
      {
        key: 'workers',
        serviceEn: 'Cloudflare Workers',
        serviceAr: 'Cloudflare Workers',
        metricEn: 'Gateway HTTP requests',
        metricAr: 'طلبات البوابة (HTTP)',
        usageLabel: `${this.formatCompact(monthlyGatewayReq)} / mo`,
        freeLabel: '3M / mo (100k/day)',
        usedPct: Math.min(100, Math.round((monthlyGatewayReq / 3_000_000) * 100)),
        paid: cfWorkersPaid,
        costUsd: workersOverage,
        noteEn: cfPaidActive ? 'Includes 10M/mo in $5 base' : 'Free plan active',
        noteAr: cfPaidActive ? 'تشمل 10 مليون مع اشتراك $5' : 'ضمن الباقة المجانية',
      },
      {
        key: 'do-req',
        serviceEn: 'Durable Objects',
        serviceAr: 'Durable Objects (طلبات)',
        metricEn: 'DO RPC & WebSocket wakeups',
        metricAr: 'استدعاءات DO والبث المباشر',
        usageLabel: `${this.formatCompact(monthlyDoReq)} / mo`,
        freeLabel: '3M / mo (100k/day)',
        usedPct: Math.min(100, Math.round((monthlyDoReq / 3_000_000) * 100)),
        paid: cfDoReqPaid,
        costUsd: doReqOverage,
        noteEn: cfPaidActive ? '1M incl., then $0.15/M' : 'Free plan active',
        noteAr: cfPaidActive ? 'مليون مجانًا ثم $0.15 للمليون' : 'ضمن الباقة المجانية',
      },
      {
        key: 'sqlite-r',
        serviceEn: 'DO SQLite Reads',
        serviceAr: 'قراءة DO SQLite',
        metricEn: 'Estimated row reads',
        metricAr: 'صفوف مقروءة (تقديري)',
        usageLabel: `${this.formatCompact(monthlySqliteR)} / mo`,
        freeLabel: '150M / mo (5M/day)',
        usedPct: Math.min(100, Math.round((monthlySqliteR / 150_000_000) * 100)),
        paid: cfSqliteReadPaid,
        costUsd: sqliteReadOverage,
        noteEn: cfPaidActive ? '25B incl., then $0.001/M' : 'Free plan active',
        noteAr: cfPaidActive ? '25 مليار ثم $0.001 للمليون' : 'ضمن الباقة المجانية',
      },
      {
        key: 'sqlite-w',
        serviceEn: 'DO SQLite Writes',
        serviceAr: 'كتابة DO SQLite',
        metricEn: 'Estimated row writes',
        metricAr: 'صفوف مكتوبة (تقديري)',
        usageLabel: `${this.formatCompact(monthlySqliteW)} / mo`,
        freeLabel: '3M / mo (100k/day)',
        usedPct: Math.min(100, Math.round((monthlySqliteW / 3_000_000) * 100)),
        paid: cfSqliteWritePaid,
        costUsd: sqliteWriteOverage,
        noteEn: cfPaidActive ? '50M incl., then $1.00/M' : 'Free plan active',
        noteAr: cfPaidActive ? '50 مليون ثم $1.00 للمليون' : 'ضمن الباقة المجانية',
      },
      {
        key: 'drive',
        serviceEn: 'Google Drive API',
        serviceAr: 'Google Drive API',
        metricEn: driveMode === 'units' ? 'Est. peak units / min (project)' : 'Est. peak requests / min (project)',
        metricAr: driveMode === 'units' ? 'ذروة الوحدات/دقيقة (المشروع)' : 'ذروة الطلبات/دقيقة (المشروع)',
        usageLabel: driveMode === 'units'
          ? `${this.formatCompact(peakDriveUnitsPerMin)} u/min`
          : `${this.formatCompact(peakDriveReqsPerMin)} req/min`,
        freeLabel: driveMode === 'units' ? '1M u/min (Free API)' : '~20k req/min (Free API)',
        usedPct: Math.min(100, drivePctOfProject),
        paid: false,
        costUsd: 0,
        noteEn: `Monthly: ${this.formatCompact(monthlyDriveUnits)} units · ${this.formatCompact(monthlyDriveReqs)} reqs`,
        noteAr: `شهريًا: ${this.formatCompact(monthlyDriveUnits)} وحدة · ${this.formatCompact(monthlyDriveReqs)} طلب`,
      },
      {
        key: 'cloud-run',
        serviceEn: 'Google Cloud Run',
        serviceAr: 'Google Cloud Run (Control Plane)',
        metricEn: 'Control plane requests',
        metricAr: 'طلبات لوحة التحكم والمدفوعات',
        usageLabel: `${this.formatCompact(monthlyCloudRunReq)} / mo`,
        freeLabel: '2M req / mo Always Free',
        usedPct: Math.min(100, Math.round((monthlyCloudRunReq / 2_000_000) * 100)),
        paid: cloudRunPaid,
        costUsd: cloudRunCost,
        noteEn: cloudRunPaid ? 'Billed beyond Always Free' : 'Always Free tier',
        noteAr: cloudRunPaid ? 'فوق الحد المجاني الشهري' : 'ضمن الباقة المجانية الدائمة',
      },
      {
        key: 'neon',
        serviceEn: 'Neon Postgres',
        serviceAr: 'Neon Postgres',
        metricEn: 'Est. compute & storage',
        metricAr: 'حساب وتخزين (تقديري)',
        usageLabel: `${monthlyNeonCuHrs.toFixed(1)} CU-h · ${monthlyNeonStorageGb.toFixed(2)} GB`,
        freeLabel: '100 CU-h · 1 GB Free',
        usedPct: Math.min(100, Math.round(Math.max((monthlyNeonCuHrs / 100) * 100, (monthlyNeonStorageGb / 1) * 100))),
        paid: neonPaid,
        costUsd: neonCost,
        noteEn: neonPaid ? 'Launch: $0.106/CU-h + $0.35/GB' : 'Free tier (scale-to-zero)',
        noteAr: neonPaid ? 'باقة Launch ($0.106/CU-h)' : 'مجاني (يغلق تلقائيًا عند الخمول)',
      },
    ];

    return {
      day,
      dau,
      paid,
      monthlyRev,
      cfPaidActive,
      cfBaseCost,
      cfTotalCost,
      cloudRunCost,
      neonCost,
      totalInfra,
      net,
      marginPct,
      infraSharePct,
      monthlyDriveUnits,
      monthlyDriveReqs,
      monthlyGatewayReq,
      monthlySqliteR,
      monthlySqliteW,
      monthlyCloudRunReq,
      monthlyNeonQueries,
      monthlyNeonCuHrs,
      monthlyNeonStorageGb,
      neonBreakdown,
      services,
    };
  });

  formatNum(n: number): string {
    return new Intl.NumberFormat(this.language() === 'ar' ? 'ar-EG' : 'en-US').format(Math.round(n));
  }

  formatCompact(n: number): string {
    return new Intl.NumberFormat(this.language() === 'ar' ? 'ar-EG' : 'en-US', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(n);
  }

  formatUsd(n: number): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: n < 100 ? 2 : 0,
    }).format(n);
  }

  formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  formatTime(ts: number): string {
    return new Intl.DateTimeFormat(this.language() === 'ar' ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(ts));
  }

  relativeTime(ts: number): string {
    const sec = Math.max(0, Math.floor((this.nowTick() - ts) / 1000));
    if (sec < 10) return this.t('just now', 'الآن');
    if (sec < 60) return this.t(`${sec}s ago`, `منذ ${sec}ث`);
    const min = Math.floor(sec / 60);
    if (min < 60) return this.t(`${min}m ago`, `منذ ${min}د`);
    const hr = Math.floor(min / 60);
    return this.t(`${hr}h ago`, `منذ ${hr}س`);
  }

  shortId(id: string): string {
    return id.length > 10 ? id.slice(0, 8) + '…' : id;
  }

  barWidth(bar: RouteBar): number {
    return bar.count > 0 ? Math.max(2, bar.share) : 0;
  }

  activeMultiplierInfo() {
    return MULTIPLIER_OPTIONS.find(m => m.value === this.multiplier()) ?? MULTIPLIER_OPTIONS[0];
  }

  async search() {
    const email = this.emailQuery().trim();
    if (!email || this.searching()) return;
    this.searching.set(true);
    this.error.set('');
    this.matches.set([]);
    try {
      const response = await fetch('/admin/customers/search', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        this.error.set(response.status === 403
          ? this.t('Owner access is required to search Dev accounts.', 'البحث متاح لصاحب المشروع فقط.')
          : this.t(`Search failed (${response.status}).`, `فشل البحث (${response.status}).`));
        return;
      }
      const list = (await response.json()) as SearchMatch[];
      this.matches.set(list);
      if (list.length === 1) {
        this.selectReader(list[0]);
      } else if (!list.length) {
        this.error.set(this.t('No matching Dev account found.', 'لا يوجد حساب مطابق في بيئة الاختبار.'));
      }
    } catch {
      this.error.set(this.t('Could not reach Admin API.', 'تعذّر الاتصال بخادم الإدارة.'));
    } finally {
      this.searching.set(false);
    }
  }

  selectReader(match: SearchMatch) {
    this.selectedAccount.set(match);
    this.matches.set([]);
    this.emailQuery.set('');
    void this.refresh();
  }

  setAutoRefresh(sec: 0 | 5 | 15) {
    this.refreshSec.set(sec);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = undefined;
    if (sec > 0 && this.selectedAccount()) {
      this.refreshTimer = setInterval(() => {
        if (document.visibilityState === 'visible') void this.refresh(true);
      }, sec * 1000);
    }
  }

  async refresh(silent = false) {
    const account = this.selectedAccount();
    if (!account) return;
    if (!silent) this.loading.set(true);
    this.error.set('');
    this.request?.abort();
    const controller = new AbortController();
    this.request = controller;
    try {
      const response = await fetch(`/admin/customers/${account.id}/dev-usage`, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        this.error.set(response.status === 404
          ? this.t('Dev Usage Lab is not deployed on Gateway/Control Plane yet or disabled.', 'قياسات التجربة غير مفعّلة بعد على الخادم.')
          : response.status === 403
            ? this.t('Owner access required.', 'يتطلب صلاحية المالك.')
            : this.t(`Could not load metrics (${response.status}).`, `تعذّر تحميل القياسات (${response.status}).`));
        return;
      }
      const data = (await response.json()) as DevLabSnapshot;
      if (!controller.signal.aborted) this.snapshot.set(data);
    } catch {
      if (!controller.signal.aborted) {
        this.error.set(this.t('Network error while reading Dev metrics.', 'خطأ في الاتصال أثناء جلب القياسات.'));
      }
    } finally {
      if (!silent) this.loading.set(false);
    }
  }

  async copySummary() {
    const snap = this.snapshot();
    const p = this.projection();
    const lines = [
      `# Iqra Dev Usage Lab Export`,
      `asOf: ${new Date(snap?.asOf ?? Date.now()).toISOString()}`,
      snap ? `elapsed: ${this.elapsedLabel()} | devices: ${snap.devices.length}` : 'source: preset only (no reader selected)',
      '',
      ...(snap ? [
        `## Live KPIs`,
        `- Gateway requests: ${snap.totals.gatewayRequests} (304 cache hit: ${this.cacheHitRate()}%)`,
        `- Errors: ${this.totalErrors()} (4xx: ${snap.totals.errors4xx}, 5xx: ${snap.totals.errors5xx}, rate: ${this.failureAnalysis().ratePct}%)`,
        `- Wasted Drive units: ${this.failureAnalysis().wastedUnits} | Wasted bytes: ${this.formatBytes(this.failureAnalysis().wastedBytes)}`,
        `- Drive: ${snap.totals.driveUnits} units (${this.driveTotalRequests()} reqs)`,
        `- Data transferred: down ${this.formatBytes(snap.totals.downBytes)} / up ${this.formatBytes(snap.totals.upBytes)}`,
        `- Reader actions: ${this.totalReaderActions()} (highlights=${snap.readerActions.highlights}, notes=${snap.readerActions.notes}, bookmarks=${snap.readerActions.bookmarks}, positions=${snap.readerActions.positions}, reviews=${snap.readerActions.reviews}, sessions=${snap.readerActions.sessions})`,
        `- Est. DO SQLite: ${snap.totals.estSqliteReads}R / ${snap.totals.estSqliteWrites}W | Neon Q: ${snap.controlPlane?.estNeonQueries ?? 0}`,
        ...(this.failureAnalysis().statusList.length ? [`- Error status codes: ${this.failureAnalysis().statusList.map(s => `${s.code}x${s.count}`).join(', ')}`] : []),
        ...(this.failureAnalysis().routeList.length ? [`- Failing routes: ${this.failureAnalysis().routeList.map(r => `${r.route}x${r.count}`).join(', ')}`] : []),
        '',
        `## Devices`,
        ...snap.devices.map(d => `- ${d.platform} ${this.shortId(d.installId)}: req=${d.requests}, 304=${d.state304}, get=${d.shardGet}, put=${d.shardPut}, batch=${d.batch}, ws=${d.wsUpgrade}/${d.wsBroadcast}, drive=${d.driveUnits}u, err=${d.errors4xx}/${d.errors5xx}`),
        '',
      ] : []),
      `## Simulator (${this.calcSource()}, ${this.multiplier()}x, MAU=${this.mau()}, DAU=${this.dauPct()}%, Paid=${this.paidPct()}%, ARPU=$${this.arpu()})`,
      `- Monthly revenue: ${this.formatUsd(p.monthlyRev)} | Total infra: ${this.formatUsd(p.totalInfra)} | Net: ${this.formatUsd(p.net)} (${p.marginPct}%)`,
      `- Cloudflare: ${this.formatUsd(p.cfTotalCost)} (${p.cfPaidActive ? 'PAID' : 'FREE'}) | Cloud Run: ${this.formatUsd(p.cloudRunCost)} | Neon: ${this.formatUsd(p.neonCost)} (${p.monthlyNeonCuHrs.toFixed(1)} CU-h)`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      this.exportNotice.set(this.t('Summary copied to clipboard.', 'تم نسخ الملخص للحافظة — يمكنك لصقه هنا مباشرةً.'));
    } catch {
      this.exportNotice.set(this.t('Could not copy automatically. Use Export JSON.', 'تعذّر النسخ التلقائي — استخدم زر تنزيل JSON.'));
    }
    setTimeout(() => this.exportNotice.set(''), 4000);
  }

  downloadJson() {
    const snap = this.snapshot();
    const p = this.projection();
    const payload = {
      exportedAt: new Date().toISOString(),
      environment: 'dev',
      snapshot: snap ? { ...snap, accountId: '[redacted-dev]' } : null,
      simulator: {
        source: this.calcSource(),
        multiplier: this.multiplier(),
        driveMode: this.driveMode(),
        mau: this.mau(),
        dauPct: this.dauPct(),
        paidPct: this.paidPct(),
        arpuUsd: this.arpu(),
        monthlyRevenueUsd: p.monthlyRev,
        totalInfraUsd: p.totalInfra,
        cfTotalCostUsd: p.cfTotalCost,
        cloudRunCostUsd: p.cloudRunCost,
        neonCostUsd: p.neonCost,
        monthlyNeonCuHrs: p.monthlyNeonCuHrs,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `iqra-dev-usage-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    this.exportNotice.set(this.t('JSON downloaded.', 'تم تنزيل ملف JSON.'));
    setTimeout(() => this.exportNotice.set(''), 3000);
  }

  async resetRun(dialog?: HTMLDialogElement) {
    const account = this.selectedAccount();
    if (!account || this.resetting()) return;
    this.resetting.set(true);
    this.error.set('');
    try {
      const response = await fetch(`/admin/customers/${account.id}/dev-usage/reset`, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) {
        dialog?.close();
        this.error.set(this.t(
          `Reset failed (HTTP ${response.status}). Make sure the latest backend fix is deployed.`,
          `تعذّر تصفير القياسات (HTTP ${response.status}). تأكد من نشر آخر تحديث للـ backend.`,
        ));
        return;
      }
      dialog?.close();
      await this.refresh();
    } catch {
      dialog?.close();
      this.error.set(this.t('Network error during reset.', 'خطأ في الاتصال أثناء التصفير.'));
    } finally {
      this.resetting.set(false);
    }
  }
}
