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
  ['Product & growth', 'المنتج والنمو'],
  ['Subscriptions', 'الاشتراكات'],
  ['Coupons', 'القسائم'],
  ['Revenue', 'الإيرادات'],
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
  readonly initialProductSubTab = input<'overview' | 'operations' | 'features' | 'countries'>('overview');
  readonly productSubTabVersion = input<number>(0);
  readonly periods = periods;
  readonly period = signal<Period>('month');
  readonly today = cairoToday();
  readonly start = signal(presetRange('month', this.today).start);
  readonly end = signal(this.today);
  readonly applied = signal<DateRange>(presetRange('month', this.today));
  readonly error = signal(false);
  readonly growthTab = signal(0);
  readonly productSubTab = signal<'overview' | 'operations' | 'features' | 'countries'>('overview');
  readonly showTestLedger = signal(false);
  readonly registeredTotal = signal<number | null>(null);
  readonly subscribersTotal = signal<number | null>(null);

  readonly activeTabs = computed(() => this.page() === 'growth' ? growthTabs : []);
  readonly showDateBar = computed(() => {
    if (this.page() !== 'growth') return true;
    const tab = this.growthTab();
    if (tab === 1 || tab === 2) return true; // Subscriptions, Coupons
    if (tab === 0 && this.productSubTab() === 'countries') return true; // First-party countries
    if (tab === 3 && this.showTestLedger()) return true; // Revenue test ledger
    return false;
  });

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
    effect(() => {
      const version = this.productSubTabVersion();
      const sub = this.initialProductSubTab();
      if (version >= 0) untracked(() => this.productSubTab.set(sub));
    });
    void this.loadAccountTotals();
  }

  async loadAccountTotals() {
    const fetchCount = async (query: string): Promise<number | null> => {
      try {
        const res = await fetch('/admin/customers?' + query + 'limit=1&page=1&includeTotal=true', {
          credentials: 'same-origin', cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = await res.json() as { total?: number | null };
        return typeof data.total === 'number' ? data.total : null;
      } catch {
        return null;
      }
    };
    const [all, subs] = await Promise.all([
      fetchCount(''),
      fetchCount('plan=subscriber&'),
    ]);
    if (all !== null) this.registeredTotal.set(all);
    if (subs !== null) this.subscribersTotal.set(subs);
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
