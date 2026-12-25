import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { cairoToday, periods, presetRange, validRange, type DateRange, type Period } from './report-dates';
import { AdminAudit } from './audit';
import { AdminUsageReport } from './usage-report';
import { AdminCoupons } from './coupons';
import { AdminOrders } from './orders';
import { AdminCustomers } from './customers';
import { AdminGa4Panel } from './ga4-panel';
import type { Language } from './settings';

export type ReportPage = 'growth' | 'customers' | 'coupons' | 'audit';

const growthTabs = [
  ['Growth', 'النمو'],
  ['Countries', 'الدول'],
  ['Revenue', 'الإيرادات'],
  ['Subscriptions', 'سجلات الاشتراك'],
  ['Coupons', 'القسائم'],
  ['GA4 Analytics', 'تحليلات GA4'],
] as const;

@Component({
  selector: 'iqra-admin-reports',
  templateUrl: './reports.html',
  imports: [AdminAudit, AdminUsageReport, AdminCoupons, AdminOrders, AdminCustomers, AdminGa4Panel],
})
export class AdminReports {
  readonly navigate = output<string>();
  readonly page = input.required<ReportPage>();
  readonly language = input.required<Language>();
  readonly initialGrowthTab = input<number>(0);
  readonly periods = periods;
  readonly period = signal<Period>('month');
  readonly today = cairoToday();
  readonly start = signal(presetRange('month', this.today).start);
  readonly end = signal(this.today);
  readonly applied = signal<DateRange>(presetRange('month', this.today));
  readonly error = signal(false);
  readonly growthTab = signal(0);
  readonly showTestLedger = signal(false);

  readonly activeTabs = computed(() => this.page() === 'growth' ? growthTabs : []);
  readonly labels: Record<Period, readonly [string, string]> = {
    today: ['Today', 'اليوم'], week: ['Last 7 days', 'آخر 7 أيام'],
    month: ['Last 30 days', 'آخر 30 يومًا'], quarter: ['Last 90 days', 'آخر 90 يومًا'],
    all: ['All time', 'منذ البداية'], custom: ['Custom range', 'فترة مخصصة'],
  };

  constructor() {
    effect(() => {
      const tab = this.initialGrowthTab();
      untracked(() => this.growthTab.set(tab));
    });
  }

  title() {
    const map: Record<ReportPage, [string, string]> = {
      growth: ['Growth & revenue', 'النمو والإيرادات'],
      customers: ['Readers', 'القرّاء'],
      coupons: ['Coupons', 'القسائم'],
      audit: ['Audit log', 'سجل التغييرات'],
    };
    return this.t(...map[this.page()]);
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  selectTab(index: number) {
    if (this.page() === 'growth') this.growthTab.set(index);
  }

  selectPeriod(value: Period) {
    this.period.set(value);
    this.error.set(false);
    if (value !== 'custom' && value !== 'all') {
      const range = presetRange(value, this.today);
      this.applied.set(range);
      this.start.set(range.start);
      this.end.set(range.end);
    }
  }

  applyRange() {
    const start = this.start();
    const end = this.end();
    const valid = validRange(start, end, this.today);
    this.error.set(!valid);
    if (valid) this.applied.set({ start, end });
  }
}
