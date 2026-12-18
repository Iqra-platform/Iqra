import { Component, computed, input, output, signal } from '@angular/core';
import { cairoToday, periods, presetRange, validRange, type DateRange, type Period } from './report-dates';
import { AdminAudit } from './audit';
import { AdminUsageReport } from './usage-report';
import { AdminCoupons } from './coupons';
import { AdminOrders } from './orders';
import { AdminCustomers } from './customers';
import type { Language } from './settings';

export type ReportPage = 'overview' | 'customers' | 'payments' | 'usage' | 'coupons' | 'audit';

const tabs = {
  overview: [['Summary', 'الملخص'], ['Subscriptions', 'الاشتراكات'], ['Countries', 'الدول'], ['Reports', 'التقارير']],
  customers: [['Accounts', 'الحسابات'], ['Subscriptions', 'الاشتراكات']],
} as const;

const unavailable = {
  overview: ['Overview data is not available yet.', 'بيانات النظرة العامة غير متاحة حاليًا.'],
  customers: ['Customer records are not available yet.', 'سجلات العملاء غير متاحة حاليًا.'],
  payments: ['Payment history is not available yet.', 'سجل المدفوعات غير متاح حاليًا.'],
  usage: ['Usage reports are not available yet.', 'تقارير الاستخدام غير متاحة حاليًا.'],
  coupons: ['Coupon management is not available yet.', 'إدارة القسائم غير متاحة حاليًا.'],
  audit: ['Audit history is not available yet.', 'سجل تغييرات الإدارة غير متاح حاليًا.'],
} as const;

@Component({
  selector: 'iqra-admin-reports',
  templateUrl: './reports.html',
  imports: [AdminAudit, AdminUsageReport, AdminCoupons, AdminOrders, AdminCustomers],
})
export class AdminReports {
  readonly navigate = output<string>();
  readonly page = input.required<ReportPage>();
  readonly language = input.required<Language>();
  readonly periods = periods;
  readonly period = signal<Period>('month');
  readonly today = cairoToday();
  readonly start = signal(presetRange('month', this.today).start);
  readonly end = signal(this.today);
  readonly applied = signal<DateRange>(presetRange('month', this.today));
  readonly error = signal(false);
  readonly selection = signal({ overview: 0, customers: 0 });
  readonly activeTabs = computed(() => {
    const page = this.page();
    return page === 'overview' || page === 'customers' ? tabs[page] : [];
  });
  readonly activeTab = computed(() => {
    const page = this.page();
    return page === 'overview' || page === 'customers' ? this.selection()[page] : 0;
  });
  readonly labels: Record<Period, readonly [string, string]> = {
    today: ['Today', 'اليوم'], week: ['Last 7 days', 'آخر ٧ أيام'],
    month: ['Last 30 days', 'آخر ٣٠ يومًا'], quarter: ['Last 90 days', 'آخر ٩٠ يومًا'],
    all: ['All time', 'كل الوقت'], custom: ['Custom range', 'فترة مخصصة'],
  };

  title() { const labels:Record<ReportPage,[string,string]> = {overview:["Overview","نظرة عامة"],customers:["Users","المستخدمون"],payments:["Payments","المدفوعات"],usage:["Usage","الاستخدام"],coupons:["Coupons","القسائم"],audit:["Audit log","سجل التغييرات"]}; return this.t(...labels[this.page()]); }
  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  selectTab(index: number) {
    const page = this.page();
    if (page === 'overview' || page === 'customers') {
      this.selection.update(selection => ({ ...selection, [page]: index }));
    }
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

  unavailableMessage() {
    const [en, ar] = unavailable[this.page()];
    return this.t(en, ar);
  }
}
