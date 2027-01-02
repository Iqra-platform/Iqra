import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import type { Language } from './settings';

type Ga4Reason = { reason: string; count: number; users?: number };
type Ga4Operation = {
  operation: string;
  attempts: number;
  failures: number;
  failedUsers?: number;
  successRatePct?: number | null;
  topReasons: Ga4Reason[];
};
type Ga4Feature = { feature: string; count: number; users: number };
type Ga4DayPoint = { date: string; activeUsers: number; sessions: number };
type Ga4ActivationStep = { step: string; users: number };
type Ga4Reading = {
  booksAdded: number;
  booksOpened: number;
  milestones: number;
  pdfEvents: number;
  epubEvents: number;
};

type Ga4Report = {
  generatedAt: string;
  propertyId: string;
  windowDays?: number;
  summary: {
    dau: number;
    wau: number;
    mau: number;
    stickinessPct?: number;
    newUsers28d: number;
    returningUsers28d?: number;
    sessions28d: number;
    engagedSessions28d: number;
    engagementRate: number;
    avgSessionSec: number;
    pageViews28d: number;
  };
  topEvents: { name: string; count: number }[];
  topCountries: { country: string; activeUsers: number }[];
  dailyTrend?: Ga4DayPoint[];
  operatingSystems?: { os: string; activeUsers: number }[];
  surfaces?: { surface: string; activeUsers: number }[];
  versions?: { version: string; activeUsers: number }[];
  deliveryModes?: { mode: string; count: number }[];
  userStates?: { state: string; activeUsers: number }[];
  activationFunnel?: Ga4ActivationStep[];
  reading?: Ga4Reading;
  operations?: Ga4Operation[];
  features?: Ga4Feature[];
  customDimensionsReady?: boolean;
  missingCustomDimensions?: string[];
};

const OPERATION_LABELS: Record<string, [string, string]> = {
  sign_in: ['Sign in', 'تسجيل الدخول'],
  sync: ['Sync (legacy)', 'المزامنة (سابق)'],
  sync_manual: ['Manual sync', 'مزامنة يدوية'],
  sync_auto: ['Background sync', 'مزامنة تلقائية'],
  import: ['Import book', 'استيراد كتاب'],
  book_open: ['Open book', 'فتح كتاب'],
  download: ['Download book', 'تنزيل كتاب'],
  translate: ['Translate', 'الترجمة'],
  listen: ['Listen (TTS)', 'الاستماع'],
};

const REASON_LABELS: Record<string, [string, string]> = {
  failed: ['Failed', 'فشل عام'],
  offline: ['Offline', 'دون اتصال'],
  timeout: ['Timeout', 'انتهاء المهلة'],
  permission: ['Permission', 'صلاحية'],
  rate_limited: ['Rate limited', 'تقييد معدل'],
  storage_full: ['Storage full', 'امتلاء التخزين'],
  unsupported: ['Unsupported', 'غير مدعوم'],
};

const FEATURE_LABELS: Record<string, [string, string]> = {
  listen: ['Listen (Audio)', 'الاستماع'],
  note: ['Notes', 'الملاحظات'],
  highlight: ['Highlights', 'التظليل'],
  area_highlight: ['Area highlights', 'تظليل المساحات'],
  review: ['Spaced review', 'المراجعة'],
  practice: ['Practice', 'التدريب'],
  translate: ['Translate', 'الترجمة'],
  edit: ['Edit book', 'تحرير الكتاب'],
  stats: ['Reading stats', 'إحصاءات القراءة'],
  search: ['In-book search', 'البحث داخل الكتاب'],
  backup_export: ['Backup export', 'تصدير نسخة احتياطية'],
};

const SURFACE_LABELS: Record<string, [string, string]> = {
  android: ['Android app', 'تطبيق أندرويد'],
  pwa: ['PWA (Installed)', 'تطبيق ويب مثبّت (PWA)'],
  web: ['Web browser', 'متصفح الويب'],
};

const ACTIVATION_LABELS: Record<string, [string, string]> = {
  sign_in: ['Sign in', 'تسجيل الدخول'],
  drive_connected: ['Drive connected', 'ربط Google Drive'],
  first_book_added: ['First book added', 'إضافة أول كتاب'],
  first_book_opened: ['First book opened', 'فتح أول كتاب'],
  first_annotation: ['First highlight or note', 'أول تظليل أو ملاحظة'],
};

@Component({
  selector: 'iqra-ga4-panel',
  templateUrl: './ga4-panel.html',
})
export class AdminGa4Panel {
  readonly language = input.required<Language>();
  readonly registeredTotal = input<number | null>(null);
  readonly subscribersTotal = input<number | null>(null);
  readonly activeSubTab = input<'overview' | 'operations' | 'features' | 'countries'>('overview');
  readonly activeSubTabChange = output<'overview' | 'operations' | 'features' | 'countries'>();
  readonly activeTab = signal<'overview' | 'operations' | 'features' | 'countries'>('overview');
  readonly windowDays = signal<1 | 7 | 28 | 90>(28);
  readonly state = signal<'loading' | 'live' | 'unconnected' | 'error'>('loading');
  readonly refreshing = signal(false);
  readonly report = signal<Ga4Report | null>(null);
  readonly windowOptions = [
    [1, 'Today', 'اليوم'],
    [7, '7d', '7 أيام'],
    [28, '28d', '28 يومًا'],
    [90, '90d', '90 يومًا'],
  ] as const;

  constructor() {
    effect(() => {
      const sub = this.activeSubTab();
      untracked(() => this.activeTab.set(sub));
    });
    void this.load(false);
  }

  selectSubTab(tab: 'overview' | 'operations' | 'features' | 'countries') {
    this.activeTab.set(tab);
    this.activeSubTabChange.emit(tab);
  }

  setWindow(days: 1 | 7 | 28 | 90) {
    if (this.windowDays() === days) return;
    this.windowDays.set(days);
    void this.load(false);
  }

  windowLabel() {
    const d = this.windowDays();
    if (d === 1) return this.t('Today', 'اليوم');
    if (d === 7) return this.t('7d', '7 أيام');
    if (d === 90) return this.t('90d', '90 يومًا');
    return this.t('28d', '28 يومًا');
  }

  readonly customDimsList = [
    'operation', 'outcome', 'reason', 'feature', 'step',
    'user_state', 'app_surface', 'iqra_version', 'delivery_mode',
  ];

  readonly offlineReplayPct = computed<number | null>(() => {
    const modes = this.report()?.deliveryModes ?? [];
    if (!modes.length) return null;
    const total = modes.reduce((s, m) => s + m.count, 0);
    if (total <= 0) return null;
    const replay = modes.find(m => m.mode === 'offline_replay')?.count ?? 0;
    return Math.round((replay * 1000) / total) / 10;
  });

  readonly signedInSummary = computed<{ signedIn: number; guest: number } | null>(() => {
    const rows = this.report()?.userStates ?? [];
    if (!rows.length) return null;
    return {
      signedIn: rows.find(r => r.state === 'signed_in')?.activeUsers ?? 0,
      guest: rows.find(r => r.state === 'guest')?.activeUsers ?? 0,
    };
  });

  readonly activationBase = computed(() => {
    const steps = this.report()?.activationFunnel ?? [];
    return Math.max(1, steps[0]?.users ?? 0, ...steps.map(s => s.users));
  });

  readonly stickinessPct = computed<number>(() => {
    const s = this.report()?.summary;
    if (!s) return 0;
    if (typeof s.stickinessPct === 'number') return s.stickinessPct;
    return s.mau > 0 ? Math.round((s.dau * 1000) / s.mau) / 10 : 0;
  });

  readonly maxDailyUsers = computed(() => {
    const pts = this.report()?.dailyTrend ?? [];
    return Math.max(1, ...pts.map(p => p.activeUsers));
  });

  readonly maxFeatureUsers = computed(() => {
    const feats = this.report()?.features ?? [];
    return Math.max(1, ...feats.map(f => f.users));
  });

  readonly operationsMissingDims = computed(() => {
    const m = this.report()?.missingCustomDimensions ?? [];
    return m.includes('operation') || m.includes('reason');
  });

  readonly featureMissingDims = computed(() =>
    (this.report()?.missingCustomDimensions ?? []).includes('feature'),
  );

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(v: number | null | undefined) { return v == null ? '—' : new Intl.NumberFormat(this.language()).format(v); }
  pct(v: number | null | undefined) { return v == null ? '—' : `${(v * 100).toFixed(1)}%`; }
  funnelPct(users: number) {
    const base = this.activationBase();
    return base > 0 ? Math.round((users * 1000) / base) / 10 : 0;
  }
  duration(sec: number | null | undefined) {
    if (sec == null || sec <= 0) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    if (this.language() === 'ar') {
      return m > 0 ? `${m} د ${s} ث` : `${s} ث`;
    }
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  opLabel(key: string) {
    if (OPERATION_LABELS[key]) return this.t(...OPERATION_LABELS[key]);
    if (FEATURE_LABELS[key]) return this.t(...FEATURE_LABELS[key]);
    return key;
  }
  reasonLabel(key: string) { return REASON_LABELS[key] ? this.t(...REASON_LABELS[key]) : key; }
  featureLabel(key: string) { return FEATURE_LABELS[key] ? this.t(...FEATURE_LABELS[key]) : key; }
  surfaceLabel(key: string) { return SURFACE_LABELS[key] ? this.t(...SURFACE_LABELS[key]) : key; }
  activationLabel(key: string) { return ACTIVATION_LABELS[key] ? this.t(...ACTIVATION_LABELS[key]) : key; }
  shortDate(date: string) { return date.length >= 10 ? date.slice(5, 10) : date; }
  barPct(value: number, max: number) { return value <= 0 || max <= 0 ? 2 : Math.max(6, Math.min(100, Math.round((value / max) * 100))); }
  opBarLevel(rate: number | null | undefined): 'ok' | 'warn' | 'bad' {
    if (rate == null) return 'ok';
    return rate < 90 ? 'bad' : rate < 97 ? 'warn' : 'ok';
  }

  async load(forceRefresh = false) {
    if (forceRefresh) this.refreshing.set(true);
    else this.state.set('loading');
    try {
      const days = this.windowDays();
      const url = forceRefresh
        ? `/admin/analytics/ga4?days=${days}&refresh=true`
        : `/admin/analytics/ga4?days=${days}`;
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 204 || res.status === 404) {
        this.report.set(null);
        this.state.set('unconnected');
        return;
      }
      if (!res.ok) {
        if (!forceRefresh) {
          this.report.set(null);
          this.state.set('error');
        }
        return;
      }
      this.report.set(await res.json() as Ga4Report);
      this.state.set('live');
    } catch {
      if (!forceRefresh) {
        this.report.set(null);
        this.state.set('error');
      }
    } finally {
      this.refreshing.set(false);
    }
  }
}
