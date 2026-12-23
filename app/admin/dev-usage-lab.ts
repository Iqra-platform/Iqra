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
    syncWrites: number;
    syncChecks: number;
    downBytes: number;
    upBytes: number;
    estSqliteReads: number;
    estSqliteWrites: number;
  };
  devices: DevLabDeviceView[];
  readerActions: Record<DevActionKey, number>;
  controlPlane?: {
    estNeonQueries: number;
    estNeonRowsWritten: number;
  };
};

type SearchMatch = { id: string; maskedEmail: string | null };

type RouteBar = {
  key: string;
  en: string;
  ar: string;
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

const DAILY_DRIVE_CAP = 1_000_000;

@Component({
  selector: 'iqra-admin-dev-usage-lab',
  templateUrl: './dev-usage-lab.html',
  styleUrl: './dev-usage-lab.css',
})
export class AdminDevUsageLab {
  readonly language = input.required<Language>();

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
  readonly multiplier = signal(1);
  readonly mau = signal(25_000);
  readonly dauPct = signal(25);
  readonly paidPct = signal(4);
  readonly arpu = signal(4);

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

  readonly drivePct = computed(() => {
    const units = this.snapshot()?.totals.driveUnits ?? 0;
    return Math.min(100, Math.round((units / DAILY_DRIVE_CAP) * 1000) / 10);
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
      { key: 'state304', en: 'State check (304 cache hit)', ar: 'فحص الحالة (304)', count: t.state304, tone: 'cache' },
      { key: 'state200', en: 'State manifest (200)', ar: 'فهرس التغييرات (200)', count: t.state200, tone: 'sync' },
      { key: 'shardGet', en: 'Shard GET', ar: 'قراءة أجزاء المزامنة', count: t.shardGet, tone: 'sync' },
      { key: 'shardPut', en: 'Shard PUT', ar: 'حفظ أجزاء المزامنة', count: t.shardPut, tone: 'write' },
      { key: 'batch', en: 'Batch writes', ar: 'كتابة مجمّعة', count: t.batch, tone: 'write' },
      { key: 'liveTicket', en: 'Live tickets', ar: 'تذاكر الاتصال المباشر', count: t.liveTicket, tone: 'live' },
      { key: 'wsUpgrade', en: 'WS upgrades', ar: 'اتصالات WebSocket', count: t.wsUpgrade, tone: 'live' },
      { key: 'wsBroadcast', en: 'WS broadcasts', ar: 'بث التحديثات المباشر', count: t.wsBroadcast, tone: 'live' },
      { key: 'books', en: 'Books API', ar: 'طلبات الكتب', count: t.books, tone: 'books' },
      { key: 'auth', en: 'Auth & refresh', ar: 'الدخول وتحديث الجلسة', count: t.auth, tone: 'muted' },
      { key: 'calendar', en: 'Calendar', ar: 'التقويم', count: t.calendar, tone: 'muted' },
      { key: 'other', en: 'Profile & other', ar: 'الملف الشخصي وأخرى', count: t.other, tone: 'muted' },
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

  readonly projection = computed(() => {
    const snap = this.snapshot();
    const mult = this.multiplier();
    const mau = this.mau();
    const dau = Math.round(mau * (this.dauPct() / 100));
    const paid = Math.round(mau * (this.paidPct() / 100));
    const monthlyRev = paid * this.arpu();

    const perDauReq = (snap?.totals.gatewayRequests ?? 0) * mult;
    const perDauDrive = (snap?.totals.driveUnits ?? 0) * mult;
    const perDauSqliteR = (snap?.totals.estSqliteReads ?? 0) * mult;
    const perDauSqliteW = (snap?.totals.estSqliteWrites ?? 0) * mult;

    const monthlyReq = perDauReq * dau * 30;
    const monthlyDoReq = monthlyReq + (snap?.totals.wsBroadcast ?? 0) * mult * dau * 30 * 0.05;
    const monthlySqliteR = perDauSqliteR * dau * 30;
    const monthlySqliteW = perDauSqliteW * dau * 30;

    // Cloudflare Workers Paid plan published unit rates (base $5/mo)
    const workersCost = 5 + Math.max(0, (monthlyReq - 10_000_000) / 1_000_000) * 0.30;
    const doReqCost = Math.max(0, (monthlyDoReq - 1_000_000) / 1_000_000) * 0.15;
    const sqliteReadCost = Math.max(0, (monthlySqliteR - 25_000_000_000) / 1_000_000) * 0.001;
    const sqliteWriteCost = Math.max(0, (monthlySqliteW - 50_000_000) / 1_000_000) * 1.00;
    const totalInfra = workersCost + doReqCost + sqliteReadCost + sqliteWriteCost;
    const net = monthlyRev - totalInfra;
    const marginPct = monthlyRev > 0 ? Math.max(-100, Math.min(100, Math.round((net / monthlyRev) * 100))) : 0;
    const infraSharePct = monthlyRev > 0 ? Math.min(100, Math.round((totalInfra / monthlyRev) * 100)) : 100;

    return {
      dau,
      paid,
      monthlyRev,
      perDauDrive,
      perDauReq,
      monthlyReq,
      monthlySqliteR,
      monthlySqliteW,
      driveCapPct: Math.min(100, Math.round((perDauDrive / DAILY_DRIVE_CAP) * 1000) / 10),
      totalInfra,
      workersCost,
      doReqCost,
      sqliteReadCost,
      sqliteWriteCost,
      net,
      marginPct,
      infraSharePct,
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
    if (bytes < 1024) return `${bytes} B`;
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
        this.error.set(this.t(`Reset failed (${response.status}).`, `تعذّر تصفير القياسات (${response.status}).`));
        return;
      }
      dialog?.close();
      await this.refresh();
    } catch {
      this.error.set(this.t('Network error during reset.', 'خطأ في الاتصال أثناء التصفير.'));
    } finally {
      this.resetting.set(false);
    }
  }
}
