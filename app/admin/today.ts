import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { definitions, labelFor, type Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type AuditEntry = { id: string; at: string; actor: string; action: string; targetType: string; targetId: string; reason: string };
type Snapshot = {
  from: string;
  through: string;
  generatedAt: string;
  metrics: {
    observedAccounts?: number;
    currentAccounts?: { total: number; subscribers: number; couponAccounts: number; newAccounts?: number };
    attention?: { openMessages: number; pastDue: number; uploadDenials: number };
    activity?: { dau?: number; mau?: number; sampledDays: number };
    observedDenials: Denial[];
  };
};
type CapacityHealthAlert = {
  id: string;
  severity: 'high' | 'mid';
  titleEn: string;
  titleAr: string;
  detailEn: string;
  detailAr: string;
};
type CapacitySummary = {
  generatedAt: string;
  nearestLimit?: { labelEn: string; labelAr: string; pct: number };
  totalMonthToDate?: string;
  totalProjected?: string;
  health?: {
    status?: 'ok' | 'warn' | 'bad' | 'unknown';
    alerts?: CapacityHealthAlert[];
    cloudRun?: { errors5xx24h?: number };
    pipeline?: { deadLetters24h?: number };
  };
};

export type TodayCounts = { attention: number; openMessages: number; protection: number };

export type TodayDestination = {
  target: 'support' | 'customers' | 'protection' | 'growth' | 'revenue' | 'capacity' | 'settings-profiles' | 'settings-audit';
  state?: string;
  limitKey?: string;
  tab?: string;
};

type AttentionItem = {
  id: string;
  severity: 'high' | 'mid' | 'low';
  title: string;
  reason: string;
  count: number;
  actionLabel: string;
  destination: TodayDestination;
};

@Component({
  selector: 'iqra-admin-today',
  templateUrl: './today.html',
})
export class AdminToday {
  readonly language = input.required<Language>();
  readonly activeProfileName = input<string | null>(null);
  readonly navigate = output<TodayDestination>();
  readonly countsLoaded = output<TodayCounts>();

  readonly activeTab = signal<'attention' | 'changes'>('attention');
  readonly snapshot = signal<Snapshot | null>(null);
  readonly state = signal<'loading' | 'ready' | 'empty' | 'unavailable' | 'denied' | 'failed'>('loading');
  readonly liveTotalAccounts = signal<number | null>(null);
  readonly liveRestricted = signal<{ throttled: number; suspended: number; blocked: number; loaded: boolean }>({
    throttled: 0, suspended: 0, blocked: 0, loaded: false,
  });
  readonly liveOpenTickets = signal<number | null>(null);
  readonly capacitySummary = signal<CapacitySummary | null>(null);
  readonly recentAudit = signal<AuditEntry[]>([]);
  readonly auditState = signal<'loading' | 'ready' | 'unavailable'>('loading');

  private controller?: AbortController;

  readonly totalAccounts = computed(() =>
    this.snapshot()?.metrics.currentAccounts?.total ?? this.liveTotalAccounts(),
  );

  readonly restrictedCount = computed(() => {
    const r = this.liveRestricted();
    return r.throttled + r.suspended + r.blocked;
  });

  readonly totalDeniedAccounts = computed(() =>
    (this.snapshot()?.metrics.observedDenials ?? []).reduce((sum, row) => sum + row.deniedAccounts, 0),
  );

  readonly readerIssuesCount = computed<number | null>(() => {
    const hasSnap = this.snapshot() !== null;
    const hasRestricted = this.liveRestricted().loaded;
    if (!hasSnap && !hasRestricted) return null;
    const uploadDenials = this.snapshot()?.metrics.attention?.uploadDenials ?? 0;
    return Math.max(this.totalDeniedAccounts(), uploadDenials, this.restrictedCount());
  });

  readonly openMessagesCount = computed(() =>
    this.snapshot()?.metrics.attention?.openMessages ?? this.liveOpenTickets(),
  );

  readonly openQueueTotal = computed<number | null>(() => {
    const msgs = this.openMessagesCount();
    const hasRestricted = this.liveRestricted().loaded;
    if (msgs === null && !hasRestricted) return null;
    return (msgs ?? 0) + this.restrictedCount();
  });

  readonly systemHealthStatus = computed<'ok' | 'warn' | 'bad' | 'unknown'>(() =>
    this.capacitySummary()?.health?.status ?? 'unknown',
  );

  readonly systemHealthLabel = computed(() => {
    const st = this.systemHealthStatus();
    if (st === 'ok') return this.t('Healthy', 'سليم');
    if (st === 'warn') return this.t('Needs watch', 'يحتاج متابعة');
    if (st === 'bad') return this.t('Degraded', 'متأثر');
    return this.t('Pending', 'بانتظار التحديث');
  });

  readonly systemHealthDetail = computed(() => {
    const h = this.capacitySummary()?.health;
    if (!h) return this.t('Open Capacity to refresh service data', 'افتح السعة والتكلفة لتحديث البيانات');
    const parts: string[] = [];
    const e5 = h.cloudRun?.errors5xx24h;
    const dl = h.pipeline?.deadLetters24h;
    if (typeof e5 === 'number') parts.push(`${this.num(e5)} 5xx`);
    if (typeof dl === 'number') parts.push(`${this.num(dl)} ${this.t('dead letters', 'مهام فاشلة')}`);
    if (parts.length) return parts.join(' · ');
    const alerts = h.alerts?.length ?? 0;
    return alerts > 0
      ? this.t(`${this.num(alerts)} active alert(s)`, `${this.num(alerts)} تنبيه نشط`)
      : this.t('All monitored services running normally', 'جميع الخدمات المراقَبة تعمل بشكل طبيعي');
  });

  readonly attentionItems = computed<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    const report = this.snapshot();
    const attention = report?.metrics.attention;
    const activeBase = report?.metrics.activity?.mau ?? this.totalAccounts() ?? 0;
    const painThresholdPct = Number(definitions['analytics.limitPainPct']?.defaults.free ?? 2);

    const openMsg = this.openMessagesCount() ?? 0;
    if (openMsg > 0) {
      items.push({
        id: 'open-messages',
        severity: 'mid',
        title: this.t(`${this.num(openMsg)} open reader message(s)`, `${this.num(openMsg)} رسالة قراء مفتوحة`),
        reason: this.t('Open the inbox to respond to pending bug reports or reader requests.', 'افتح صندوق الوارد للرد على البلاغات وطلبات القرّاء المعلّقة.'),
        count: openMsg,
        actionLabel: this.t('Open messages', 'فتح الرسائل'),
        destination: { target: 'support' },
      });
    }

    if (attention && attention.uploadDenials > 0) {
      items.push({
        id: 'upload-denials',
        severity: 'high',
        title: this.t(`${this.num(attention.uploadDenials)} account(s) denied book uploads today`, `مُنع ${this.num(attention.uploadDenials)} حساب من رفع الكتب اليوم`),
        reason: this.t('Review affected accounts and check whether the daily upload limit is too strict.', 'راجع الحسابات المتأثرة وتحقق مما إذا كان حد الرفع اليومي ضيقًا.'),
        count: attention.uploadDenials,
        actionLabel: this.t('Review accounts', 'مراجعة الحسابات'),
        destination: { target: 'customers', limitKey: 'books.up.bytesPerDay' },
      });
    }

    if (this.liveRestricted().loaded && this.restrictedCount() > 0) {
      items.push({
        id: 'restricted-accounts',
        severity: this.liveRestricted().blocked > 0 ? 'high' : 'mid',
        title: this.t(`${this.num(this.restrictedCount())} restricted account(s)`, `${this.num(this.restrictedCount())} حساب مقيّد أو موقوف`),
        reason: this.t(
          `Throttled: ${this.liveRestricted().throttled} · Suspended: ${this.liveRestricted().suspended} · Blocked: ${this.liveRestricted().blocked}`,
          `مقيّد: ${this.liveRestricted().throttled} · موقوف: ${this.liveRestricted().suspended} · محظور: ${this.liveRestricted().blocked}`,
        ),
        count: this.restrictedCount(),
        actionLabel: this.t('Open protection', 'فتح الحماية'),
        destination: { target: 'protection', tab: 'accounts' },
      });
    }

    const cap = this.capacitySummary()?.nearestLimit;
    if (cap && cap.pct >= 70) {
      items.push({
        id: 'capacity-near',
        severity: cap.pct >= 90 ? 'high' : 'mid',
        title: this.t(`${cap.labelEn} is at ${cap.pct}%`, `«${cap.labelAr}» بلغ ${cap.pct}%`),
        reason: this.t('Review provider quotas before approaching plan boundaries.', 'راجع حصص المزوّدين قبل الاقتراب من حدود الباقة.'),
        count: 1,
        actionLabel: this.t('Open capacity', 'عرض السعة'),
        destination: { target: 'capacity', tab: 'quotas' },
      });
    }

    for (const alert of this.capacitySummary()?.health?.alerts ?? []) {
      items.push({
        id: 'health-' + alert.id,
        severity: alert.severity,
        title: this.t(alert.titleEn, alert.titleAr),
        reason: this.t(alert.detailEn, alert.detailAr),
        count: 1,
        actionLabel: this.t('Inspect health', 'فحص صحة الخدمات'),
        destination: { target: 'capacity', tab: 'health' },
      });
    }

    if (attention && attention.pastDue > 0) {
      items.push({
        id: 'past-due',
        severity: 'mid',
        title: this.t(`${this.num(attention.pastDue)} past-due subscription record(s)`, `${this.num(attention.pastDue)} سجل اشتراك متأخر`),
        reason: this.t('Inspect subscription status in the Growth & revenue workspace.', 'راجع حالة الاشتراكات ضمن قسم النمو والإيرادات.'),
        count: attention.pastDue,
        actionLabel: this.t('View subscriptions', 'عرض الاشتراكات'),
        destination: { target: 'growth', tab: 'subscriptions' },
      });
    }

    for (const denial of report?.metrics.observedDenials ?? []) {
      if (denial.limitKey === 'books.up.bytesPerDay' && (attention?.uploadDenials ?? 0) > 0) continue;
      const pct = activeBase > 0 ? (denial.deniedAccounts / activeBase) * 100 : 0;
      if (denial.deniedAccounts > 0 && (activeBase === 0 || pct >= painThresholdPct)) {
        const limitLabel = labelFor(denial.limitKey, this.language());
        items.push({
          id: 'denial-' + denial.limitKey,
          severity: pct >= painThresholdPct * 2 ? 'high' : 'low',
          title: this.t(`${this.num(denial.deniedAccounts)} account(s) hit ${limitLabel}`, `بلغ ${this.num(denial.deniedAccounts)} حسابًا حدّ «${limitLabel}»`),
          reason: activeBase > 0
            ? this.t(`${pct.toFixed(1)}% of active accounts (alert threshold: ${painThresholdPct}%).`, `${pct.toFixed(1)}% من الحسابات النشطة (عتبة التنبيه: ${painThresholdPct}%).`)
            : this.t('Denials observed in the latest report.', 'رُصدت حالات رفض في التقرير الأخير.'),
          count: denial.deniedAccounts,
          actionLabel: this.t('Inspect limit', 'فحص الحد'),
          destination: { target: 'customers', limitKey: denial.limitKey },
        });
      }
    }

    return items;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    effect(() => {
      this.language();
      untracked(() => {
        if (this.state() === 'loading' && !this.snapshot()) void this.load();
      });
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(value: number | null | undefined) { return value == null ? '—' : new Intl.NumberFormat(this.language()).format(value); }

  private emitCounts() {
    this.countsLoaded.emit({
      attention: this.attentionItems().length,
      openMessages: this.openMessagesCount() ?? 0,
      protection: this.readerIssuesCount() ?? 0,
    });
  }

  async load() {
    this.controller?.abort();
    const request = new AbortController();
    this.controller = request;
    const signal = request.signal;
    this.state.set('loading');
    this.auditState.set('loading');
    const today = new Date().toISOString().slice(0, 10);
    const params = new URLSearchParams({ from: '0001-01-01', through: today });

    const fetchTotal = async (query: string): Promise<number | null> => {
      try {
        const res = await fetch('/admin/customers?' + query + '&limit=1&page=1&includeTotal=true', {
          credentials: 'same-origin', cache: 'no-store', signal,
        });
        if (!res.ok) return null;
        const data = await res.json() as { total?: number | null };
        return typeof data.total === 'number' ? data.total : null;
      } catch {
        return null;
      }
    };

    const snapshotTask = (async () => {
      try {
        const response = await fetch('/admin/reports/usage?' + params, { credentials: 'same-origin', cache: 'no-store', signal });
        if (signal.aborted) return;
        if (response.status === 204) { this.snapshot.set(null); this.state.set('empty'); return; }
        if (!response.ok) {
          this.snapshot.set(null);
          this.state.set(response.status === 404 ? 'unavailable' : [401, 403].includes(response.status) ? 'denied' : 'failed');
          return;
        }
        this.snapshot.set(await response.json() as Snapshot);
        this.state.set('ready');
      } catch {
        if (!signal.aborted) { this.snapshot.set(null); this.state.set('failed'); }
      }
    })();

    const accountsTask = (async () => {
      const [all, throttled, suspended, blocked] = await Promise.all([
        fetchTotal(''),
        fetchTotal('state=throttled'),
        fetchTotal('state=suspended'),
        fetchTotal('state=blocked'),
      ]);
      if (signal.aborted) return;
      if (all !== null) this.liveTotalAccounts.set(all);
      if (throttled !== null || suspended !== null || blocked !== null) {
        this.liveRestricted.set({
          throttled: throttled ?? 0,
          suspended: suspended ?? 0,
          blocked: blocked ?? 0,
          loaded: true,
        });
      }
    })();

    const ticketsTask = (async () => {
      try {
        const res = await fetch('/admin/tickets?status=new&limit=1&page=1&includeTotal=true', {
          credentials: 'same-origin', cache: 'no-store', signal,
        });
        if (!res.ok || signal.aborted) return;
        const data = await res.json() as { total?: number | null; items?: unknown[] };
        this.liveOpenTickets.set(typeof data.total === 'number' ? data.total : (data.items?.length ?? 0));
      } catch { /* ignore */ }
    })();

    const capacityTask = (async () => {
      try {
        const res = await fetch('/admin/capacity/latest', { credentials: 'same-origin', cache: 'no-store', signal });
        if (!res.ok || res.status === 204 || signal.aborted) { this.capacitySummary.set(null); return; }
        this.capacitySummary.set(await res.json() as CapacitySummary);
      } catch {
        if (!signal.aborted) this.capacitySummary.set(null);
      }
    })();

    const auditTask = (async () => {
      try {
        const response = await fetch('/admin/audit?page=1&limit=5', { credentials: 'same-origin', cache: 'no-store', signal });
        if (signal.aborted) return;
        if (!response.ok) { this.recentAudit.set([]); this.auditState.set('unavailable'); return; }
        const data = await response.json() as { items?: AuditEntry[] };
        this.recentAudit.set(data.items ?? []);
        this.auditState.set('ready');
      } catch {
        if (!signal.aborted) { this.recentAudit.set([]); this.auditState.set('unavailable'); }
      }
    })();

    await Promise.all([snapshotTask, accountsTask, ticketsTask, capacityTask, auditTask]);
    if (!signal.aborted) this.emitCounts();
  }
}
