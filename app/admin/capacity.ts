import { Component, input, output } from '@angular/core';
import type { Language } from './settings';

type ProviderCard = {
  id: string;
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

@Component({
  selector: 'iqra-admin-capacity',
  templateUrl: './capacity.html',
})
export class AdminCapacity {
  readonly language = input.required<Language>();
  readonly openLab = output<void>();

  readonly providers: readonly ProviderCard[] = [
    {
      id: 'drive',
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
