import { Component, computed, input, output, signal } from '@angular/core';
import type { Language } from './settings';

type ProviderCard = {
  id: string;
  vendor: 'google' | 'cloudflare' | 'neon';
  name: string;
  planEn: string;
  planAr: string;
  limitKind: 'hard' | 'free' | 'bill' | 'rate';
  quotaSummaryEn: string;
  quotaSummaryAr: string;
  plannedSourceEn: string;
  plannedSourceAr: string;
  consoleUrl: string;
};

type CostRow = {
  id: string;
  serviceEn: string;
  serviceAr: string;
  monthToDate: string;
  projected: string;
  sourceKind: 'actual' | 'estimated' | 'none';
  sourceEn: string;
  sourceAr: string;
};

@Component({
  selector: 'iqra-admin-capacity',
  templateUrl: './capacity.html',
})
export class AdminCapacity {
  readonly language = input.required<Language>();
  readonly openLab = output<void>();

  readonly vendorFilter = signal<'all' | 'cloudflare' | 'google' | 'neon'>('all');

  readonly providers: readonly ProviderCard[] = [
    {
      id: 'drive',
      vendor: 'google',
      name: 'Google Drive API',
      planEn: 'Standard Tier · Free',
      planAr: 'الفئة القياسية · مجانية',
      limitKind: 'rate',
      quotaSummaryEn: '1,000,000 units/min per project · 10,000 units/min per user (configured) · 1 TiB/day egress.',
      quotaSummaryAr: '1,000,000 وحدة/دقيقة للمشروع · 10,000 وحدة/دقيقة لكل مستخدم (مضبوطة) · 1 TiB نقل بيانات يوميًا.',
      plannedSourceEn: 'Cloud Monitoring (serviceruntime) + Gateway governor',
      plannedSourceAr: 'Cloud Monitoring + منظّم البوابة',
      consoleUrl: 'https://console.cloud.google.com/apis/api/drive.googleapis.com/quotas',
    },
    {
      id: 'workers',
      vendor: 'cloudflare',
      name: 'Cloudflare Workers',
      planEn: 'Free / Workers Paid',
      planAr: 'مجانية / مدفوعة ($5 شهريًا)',
      limitKind: 'free',
      quotaSummaryEn: 'Requests, CPU time, and subrequests compared against monthly plan allowance.',
      quotaSummaryAr: 'الطلبات وزمن المعالجة CPU والطلبات الفرعية مقارنة بالحصة الشهرية.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'do',
      vendor: 'cloudflare',
      name: 'Cloudflare Durable Objects',
      planEn: 'Included in Workers Paid',
      planAr: 'ضمن باقة Workers المدفوعة',
      limitKind: 'bill',
      quotaSummaryEn: 'Monthly requests, duration (GB-s), and SQLite storage rows/bytes.',
      quotaSummaryAr: 'الطلبات الشهرية والمدة (GB-s) وتخزين SQLite.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'queues',
      vendor: 'cloudflare',
      name: 'Cloudflare Queues',
      planEn: 'Included in Workers Paid',
      planAr: 'ضمن باقة Workers المدفوعة',
      limitKind: 'free',
      quotaSummaryEn: 'Monthly operations and backlog message count.',
      quotaSummaryAr: 'العمليات الشهرية وعدد الرسائل المتراكمة.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'cloud-run',
      vendor: 'google',
      name: 'Google Cloud Run',
      planEn: 'Always Free allowance',
      planAr: 'الحصة المجانية الدائمة',
      limitKind: 'free',
      quotaSummaryEn: 'Monthly requests, vCPU-seconds, and GiB-seconds for the Control Plane service.',
      quotaSummaryAr: 'الطلبات الشهرية وزمن المعالجة vCPU-seconds والذاكرة لخدمة لوحة التحكم.',
      plannedSourceEn: 'Cloud Monitoring',
      plannedSourceAr: 'Cloud Monitoring',
      consoleUrl: 'https://console.cloud.google.com/run',
    },
    {
      id: 'neon',
      vendor: 'neon',
      name: 'Neon PostgreSQL',
      planEn: 'Free plan (scale-to-zero)',
      planAr: 'الخطة المجانية (إيقاف تلقائي عند الخمول)',
      limitKind: 'hard',
      quotaSummaryEn: 'Compute hours (CU-hours) and storage limit per billing period.',
      quotaSummaryAr: 'ساعات الحوسبة (CU-hours) وحد التخزين لكل دورة فوترة.',
      plannedSourceEn: 'Neon API GET /projects/{id}',
      plannedSourceAr: 'Neon API GET /projects/{id}',
      consoleUrl: 'https://console.neon.tech/',
    },
  ];

  readonly filteredProviders = computed(() => {
    const filter = this.vendorFilter();
    return filter === 'all' ? this.providers : this.providers.filter(p => p.vendor === filter);
  });

  readonly costRows: readonly CostRow[] = [
    { id: 'cf', serviceEn: 'Cloudflare (Workers + DO + Queues)', serviceAr: 'Cloudflare (Workers + DO + Queues)', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Phase 2 · Not connected', sourceAr: 'المرحلة الثانية · غير مرتبط' },
    { id: 'drive', serviceEn: 'Google Drive API', serviceAr: 'Google Drive API', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Non-billable Standard Tier', sourceAr: 'فئة غير قابلة للمحاسبة' },
    { id: 'run', serviceEn: 'Google Cloud Run', serviceAr: 'Google Cloud Run', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Phase 2 · Not connected', sourceAr: 'المرحلة الثانية · غير مرتبط' },
    { id: 'neon', serviceEn: 'Neon PostgreSQL', serviceAr: 'Neon PostgreSQL', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free plan', sourceAr: 'مجانية' },
    { id: 'domain', serviceEn: 'Domain', serviceAr: 'النطاق', monthToDate: '~$0.80', projected: '~$0.80', sourceKind: 'estimated', sourceEn: 'Fixed manual estimate', sourceAr: 'مبلغ ثابت تقديري' },
  ];

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  kindLabel(kind: ProviderCard['limitKind']) {
    const map: Record<ProviderCard['limitKind'], [string, string]> = {
      hard: ['Hard limit', 'حد صارم'],
      free: ['Free allowance', 'حصة مجانية'],
      bill: ['Billable overage', 'مدفوع بعد الحصة'],
      rate: ['Rate limit', 'حد معدل'],
    };
    return this.t(...map[kind]);
  }
}
