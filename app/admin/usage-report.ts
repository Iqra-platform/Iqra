import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import type { DateRange } from './report-dates';
import { AdminPagination } from './pagination';
import type { Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type Snapshot = {
  from: string; through: string; generatedAt: string;
  coverage: { status: string; requestedDays: number; daysWithSamples: number; dailyReports: number; allTime?: boolean; firstObservedDay?: string };
  metrics: { observedAccounts?: number; syncReadOperations?: number; syncWriteOperations?: number;
    syncCheckOperations?: number; bookUploadBytes?: number; bookDownloadBytes?: number; driveUnits?: number;
    activity?: {dau?: number; dauSubscribers?: number; mau?: number; mauSubscribers?: number; sampledDays: number; countries: {country: string | null; accounts: number; subscribers: number}[]};
    currentAccounts?: {total: number; subscribers: number; couponAccounts: number};
    subscriptionStarts?: {source: string; records: number; accounts: number}[];
    observedDenials: Denial[] };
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
  readonly countryPage = signal(1);
  readonly countryPageSize = signal(10);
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
  share(numerator: number, denominator: number) {
    return denominator ? new Intl.NumberFormat(this.language(), { style: 'percent', maximumFractionDigits: 1 }).format(numerator / denominator) : '—';
  }
  async fetch(refresh: boolean) {
    this.countryPage.set(1);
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
