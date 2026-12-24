import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { definitions, labelFor, type Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type Threshold = { limitKey: string; threshold: number; observedAccounts: number; reachedAccounts: number; subscriberObserved: number; subscriberReached: number };
type AuditEntry = { id: string; at: string; actor: string; action: string; targetType: string; targetId: string; reason: string };
type Snapshot = {
  from: string;
  through: string;
  generatedAt: string;
  coverage: { status: string; requestedDays: number; daysWithSamples: number; dailyReports: number; allTime?: boolean };
  metrics: {
    observedAccounts?: number;
    currentAccounts?: { total: number; subscribers: number; couponAccounts: number; newAccounts?: number };
    attention?: { openMessages: number; pastDue: number; uploadDenials: number };
    activity?: { dau?: number; mau?: number; sampledDays: number };
    settledThresholds?: Threshold[];
    observedDenials: Denial[];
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

  readonly snapshot = signal<Snapshot | null>(null);
  readonly state = signal<'loading' | 'ready' | 'empty' | 'unavailable' | 'denied' | 'failed'>('loading');
  readonly recentAudit = signal<AuditEntry[]>([]);
  readonly auditState = signal<'loading' | 'ready' | 'unavailable'>('loading');

  private controller?: AbortController;

  readonly totalDeniedAccounts = computed(() => {
    const denials = this.snapshot()?.metrics.observedDenials ?? [];
    return denials.reduce((sum, row) => sum + row.deniedAccounts, 0);
  });

  readonly readerIssuesCount = computed(() => {
    const uploadDenials = this.snapshot()?.metrics.attention?.uploadDenials ?? 0;
    return Math.max(this.totalDeniedAccounts(), uploadDenials);
  });

  readonly attentionItems = computed<AttentionItem[]>(() => {
    const report = this.snapshot();
    if (!report) return [];
    const items: AttentionItem[] = [];
    const attention = report.metrics.attention;
    const activeBase = report.metrics.activity?.mau ?? report.metrics.currentAccounts?.total ?? 0;
    const painThresholdPct = Number(definitions['analytics.limitPainPct']?.defaults.free ?? 2);

    if (attention && attention.uploadDenials > 0) {
      items.push({
        id: 'upload-denials',
        severity: 'high',
        title: this.t(`${this.num(attention.uploadDenials)} account(s) denied book uploads today`, `مُنع ${this.num(attention.uploadDenials)} حساب من رفع الكتب اليوم`),
        reason: this.t('Review affected accounts and check whether the daily upload limit is too strict.', 'راجع الحسابات المتأثرة وتحقق مما إذا كان حد الرفع اليومي ضيقًا.'),
        count: attention.uploadDenials,
        actionLabel: this.t('Review accounts', 'مراجعة الحسابات'),
        destination: { target: 'protection', limitKey: 'books.up.bytesPerDay', tab: 'accounts' },
      });
    }

    if (attention && attention.openMessages > 0) {
      items.push({
        id: 'open-messages',
        severity: 'mid',
        title: this.t(`${this.num(attention.openMessages)} open reader message(s)`, `${this.num(attention.openMessages)} رسالة قراء مفتوحة`),
        reason: this.t('Open the inbox to respond to pending bug reports or reader requests.', 'افتح صندوق الوارد للرد على البلاغات وطلبات القرّاء المعلّقة.'),
        count: attention.openMessages,
        actionLabel: this.t('Open messages', 'فتح الرسائل'),
        destination: { target: 'support' },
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

    for (const denial of report.metrics.observedDenials ?? []) {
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
            : this.t('Denials observed in the saved snapshot.', 'رُصدت حالات رفض في اللقطة المحفوظة.'),
          count: denial.deniedAccounts,
          actionLabel: this.t('Inspect limit', 'فحص الحد'),
          destination: { target: 'protection', limitKey: denial.limitKey, tab: 'accounts' },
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

  async load() {
    this.controller?.abort();
    const request = new AbortController();
    this.controller = request;
    this.state.set('loading');
    this.auditState.set('loading');
    const today = new Date().toISOString().slice(0, 10);
    const params = new URLSearchParams({ from: '0001-01-01', through: today });
    const snapshotTask = (async () => {
      try {
        const response = await fetch('/admin/reports/usage?' + params, {
          credentials: 'same-origin', cache: 'no-store', signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (response.status === 204) {
          this.snapshot.set(null);
          this.state.set('empty');
          return;
        }
        if (!response.ok) {
          this.snapshot.set(null);
          this.state.set(response.status === 404 ? 'unavailable' : [401, 403].includes(response.status) ? 'denied' : 'failed');
          return;
        }
        const data = await response.json() as Snapshot;
        if (request.signal.aborted) return;
        this.snapshot.set(data);
        this.state.set('ready');
        this.countsLoaded.emit({
          attention: this.attentionItems().length,
          openMessages: data.metrics.attention?.openMessages ?? 0,
          protection: Math.max(
            (data.metrics.observedDenials ?? []).reduce((s, r) => s + r.deniedAccounts, 0),
            data.metrics.attention?.uploadDenials ?? 0,
          ),
        });
      } catch {
        if (!request.signal.aborted) {
          this.snapshot.set(null);
          this.state.set('failed');
        }
      }
    })();

    const auditTask = (async () => {
      try {
        const response = await fetch('/admin/audit?page=1&limit=5', {
          credentials: 'same-origin', cache: 'no-store', signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (!response.ok) {
          this.recentAudit.set([]);
          this.auditState.set('unavailable');
          return;
        }
        const data = await response.json() as { items?: AuditEntry[] };
        if (request.signal.aborted) return;
        this.recentAudit.set(data.items ?? []);
        this.auditState.set('ready');
      } catch {
        if (!request.signal.aborted) {
          this.recentAudit.set([]);
          this.auditState.set('unavailable');
        }
      }
    })();

    await Promise.all([snapshotTask, auditTask]);
  }
}
