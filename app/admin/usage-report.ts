import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { DateRange } from './report-dates';
import { AdminPagination } from './pagination';
import type { Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type Threshold = { limitKey: string; threshold: number; observedAccounts: number; reachedAccounts: number; subscriberObserved: number; subscriberReached: number; freeObserved: number; freeReached: number };
type CollectionPoint = {currency: string; date: string; grossMinor: string; refundMinor: string; review: number; failures: number};
type Snapshot = {
  from: string; through: string; generatedAt: string;
  coverage: { status: string; requestedDays: number; daysWithSamples: number; dailyReports: number; allTime?: boolean; firstObservedDay?: string };
  metrics: { observedAccounts?: number; syncReadOperations?: number; syncWriteOperations?: number;
    syncCheckOperations?: number; bookUploadBytes?: number; bookDownloadBytes?: number; driveUnits?: number;
    journalOps?: number; checkpointRequests?: number; checkpointUnits?: number;
    activity?: {dau?: number; dauSubscribers?: number; mau?: number; mauSubscribers?: number; sampledDays: number; trend?: {date: string; accounts: number}[]; countries: {country: string | null; accounts: number; subscribers: number}[]};
    currentAccounts?: {total: number; subscribers: number; couponAccounts: number; newAccounts?: number};
    attention?: {openMessages: number; pastDue: number; uploadDenials: number};
    collections?: CollectionPoint[];
    subscriptionStarts?: {source: string; records: number; accounts: number}[];
    settledThresholds?: Threshold[]; observedDenials: Denial[] };
};

@Component({
  selector: 'iqra-usage-report',
  imports: [AdminPagination],
  templateUrl: './usage-report.html',
})
export class AdminUsageReport {
  readonly language = input.required<Language>();
  readonly dates = input<DateRange | null>(null);
  readonly allTime = input(false);
  readonly mode = input<'usage' | 'summary' | 'subscriptions' | 'countries'>('usage');
  readonly navigate = output<string>();
  readonly countryPage = signal(1);
  readonly limitPage = signal(1);
  readonly limitPageSize = signal(10);
  readonly selectedThreshold = signal(90);
  readonly selectedLimit = signal('books.up.bytesPerDay');
  readonly cohort = signal<'registered'|'dau'|'mau'>('registered');
  readonly chartSelection = signal<'collections'|'activity' | null>(null);
  readonly chart = computed(() => this.chartSelection() ?? (this.snapshot()?.metrics.collections?.length ? 'collections' : 'activity'));
  readonly currency = signal('');
  readonly limitKeys = computed(() => [...new Set([
    'books.up.bytesPerDay', 'books.down.bytesPerDay', 'books.down.bytesPer7Days', 'books.restore.bytesPer30Days',
    'drive.unitsPerDay', 'sync.writes.perDay', 'sync.writes.perMinute', 'sync.checks.perMinute',
    'readingSync.appendOpsPerDay', 'readingSync.appendOpsPerMinute', 'calendar.callsPerDay',
    ...(this.snapshot()?.metrics.settledThresholds ?? []).map(row => row.limitKey),
    ...(this.snapshot()?.metrics.observedDenials ?? []).map(row => row.limitKey),
  ])]);
  readonly thresholds = computed(() => {
    const observed = [...new Set((this.snapshot()?.metrics.settledThresholds ?? []).map(row => row.threshold))].sort((a,b) => a-b);
    return observed.length ? observed : [25,50,75,90,100];
  });
  readonly activeThreshold = computed(() => this.thresholds().includes(this.selectedThreshold()) ? this.selectedThreshold() : this.thresholds()[0]);
  readonly selectedRows = computed(() => (this.snapshot()?.metrics.settledThresholds ?? []).filter(row => row.limitKey === this.selectedLimit()).sort((a,b)=>a.threshold-b.threshold));
  readonly currencies = computed(() => [...new Set((this.snapshot()?.metrics.collections ?? []).map(row => row.currency))]);
  readonly chartCurrency = computed(() => this.currencies().includes(this.currency()) ? this.currency() : this.currencies()[0]);
  readonly collections = computed(() => (this.snapshot()?.metrics.collections ?? []).filter(row=>row.currency===this.chartCurrency()));
  readonly collectionTotals = computed(() => {
    const rows = this.collections();
    if (!rows.length) return null;
    return rows.reduce((sum,row)=>({gross:sum.gross+BigInt(row.grossMinor), refunds:sum.refunds+BigInt(row.refundMinor), review:sum.review+row.review, failures:sum.failures+row.failures}), {gross:0n,refunds:0n,review:0,failures:0});
  });

  readonly countryPageSize = signal(10);
  readonly thresholdPage = signal(1);
  readonly thresholdSize = signal(10);
  readonly snapshot = signal<Snapshot | null>(null);
  readonly range = signal<DateRange | null>(null);
  readonly state = signal<'loading' | 'ready' | 'empty' | 'unavailable' | 'denied' | 'failed' | 'limited'>('loading');
  private controller?: AbortController;
  private yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    effect(() => {
      const dates = this.allTime() ? { start: '0001-01-01', end: this.yesterday } : this.dates();
      const end = dates && dates.end < this.yesterday ? dates.end : this.yesterday;
      this.range.set(dates && dates.start <= end ? { start: dates.start, end } : null);
      untracked(() => void this.fetch(false));
    });
  }
  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(value: number | null | undefined) { return value == null ? '—' : new Intl.NumberFormat(this.language()).format(value); }
  money(minor: bigint | undefined, currency: string | undefined) {
    if (minor === undefined || !currency || !/^[A-Z]{3}$/.test(currency)) return '—';
    const formatter = new Intl.NumberFormat('en', {style:'currency',currency,currencyDisplay:'code'});
    const digits = formatter.resolvedOptions().maximumFractionDigits ?? 0;
    const absolute = minor < 0n ? -minor : minor;
    const divisor = 10n ** BigInt(digits);
    const whole = absolute / divisor; const fraction = (absolute % divisor).toString().padStart(digits,'0');
    return (minor < 0n ? '−' : '') + formatter.formatToParts(whole).map(part=>part.type==='fraction'?fraction:part.value).join('');
  }
  bar(value: number, max: number) { return max > 0 ? Math.max(0, value / max * 100) : 0; }
  BigIntView(value: string) { return BigInt(value); }
  collectionBar(row: CollectionPoint) {
    const values = this.collections().map(item=>BigInt(item.grossMinor));
    const max = values.reduce((a,b)=>a>b?a:b,0n);
    return max ? Number(BigInt(row.grossMinor)*10000n/max)/100 : 0;
  }
  activityMax() { return Math.max(0,...(this.snapshot()?.metrics.activity?.trend ?? []).map(row=>row.accounts)); }
  sample(key: string, threshold = this.activeThreshold()) {
    return this.snapshot()?.metrics.settledThresholds?.find(row=>row.limitKey===key && row.threshold===threshold);
  }
  denies(key: string) { return this.snapshot()?.metrics.observedDenials.find(row=>row.limitKey===key); }
  selectLimit(key: string) { this.selectedLimit.set(key); this.thresholdPage.set(1); }
  chooseThreshold(value: number) { this.selectedThreshold.set(value); this.limitPage.set(1); }
  cohortCounts() {
    const metrics=this.snapshot()?.metrics;
    if(this.cohort()==='dau') return {total:metrics?.activity?.dau,subscriber:metrics?.activity?.dauSubscribers,coupon:undefined};
    if(this.cohort()==='mau') return {total:metrics?.activity?.mau,subscriber:metrics?.activity?.mauSubscribers,coupon:undefined};
    return {total:metrics?.currentAccounts?.total,subscriber:metrics?.currentAccounts?.subscribers,coupon:metrics?.currentAccounts?.couponAccounts};
  }
  percentage(numerator: number, denominator: number) {
    return denominator ? new Intl.NumberFormat(this.language(), { style: 'percent', maximumFractionDigits: 1 }).format(numerator / denominator) : '—';
  }
  label(key: string) {
    const labels: Record<string, [string, string]> = {
      'drive.unitsPerDay': ['Drive units / day', 'وحدات Drive يوميًا'],
      'sync.writes.perDay': ['Sync writes to Gateway / day', 'كتابة المزامنة إلى Gateway يوميًا'],
      'sync.checks.perMinute': ['Gateway sync checks / minute', 'فحوص المزامنة في Gateway بالدقيقة'],
      'readingSync.appendOpsPerMinute': ['Reading journal app → Gateway / minute', 'عمليات سجل القراءة من التطبيق إلى Gateway في الدقيقة'],
      'readingSync.appendOpsPerDay': ['Reading journal app → Gateway / day', 'عمليات سجل القراءة من التطبيق إلى Gateway يوميًا'],
      'sync.writes.perMinute': ['Sync writes to Gateway / minute', 'كتابة المزامنة إلى Gateway في الدقيقة'],
      'books.down.bytesPerDay': ['Book downloads from Drive / day', 'تنزيل الكتب من Drive يوميًا'],
      'books.down.bytesPer7Days': ['Book downloads from Drive / 7 days', 'تنزيل الكتب من Drive خلال ٧ أيام'],
      'books.restore.bytesPer30Days': ['Book restore / 30 days per device', 'استعادة الكتب خلال ٣٠ يومًا لكل جهاز'],
      'books.up.bytesPerDay': ['Book uploads to Drive / day', 'رفع الكتب إلى Drive يوميًا'],
      'calendar.callsPerDay': ['Calendar requests / day', 'طلبات التقويم يوميًا'],
    };
    return labels[key] ? this.t(...labels[key]) : key;
  }
  canRefresh() {
    const r = this.range();
    return !!r;
  }
  countryLabel(code: string | null) {
    if (!code) return this.t('Unknown country', 'الدولة غير معروفة');
    return new Intl.DisplayNames([this.language()], { type: 'region' }).of(code) ?? code;
  }
  countryTotal(report: Snapshot, subscribers = false) {
    return report.metrics.activity?.countries.reduce((total, row) => total + (subscribers ? row.subscribers : row.accounts), 0) ?? 0;
  }
  async fetch(refresh: boolean) {
    this.countryPage.set(1);
    this.limitPage.set(1);
    this.thresholdPage.set(1);
    this.controller?.abort();
    const range = this.range();
    if (!range) {
      this.snapshot.set(null); this.state.set('empty'); return;
    }
    const controller = new AbortController();
    this.controller = controller;
    this.state.set('loading');
    if (!refresh) this.snapshot.set(null);
    try {
      const query = new URLSearchParams({ from: range.start, through: range.end });
      const response = await fetch('/admin/reports/usage?' + query, {
        method: refresh ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 204) { this.snapshot.set(null); this.state.set('empty'); return; }
      if (!response.ok) {
        this.state.set(response.status === 404 ? 'unavailable' : [401, 403].includes(response.status) ? 'denied'
          : [409, 429].includes(response.status) ? 'limited' : 'failed');
        return;
      }
      const snapshot = await response.json() as Snapshot;
      if (!controller.signal.aborted) { this.snapshot.set(snapshot); this.state.set('ready'); }
    } catch { if (!controller.signal.aborted) this.state.set('failed'); }
  }
}
