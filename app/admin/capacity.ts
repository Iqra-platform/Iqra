import { Component, computed, input, output, signal } from '@angular/core';
import type { Language } from './settings';

type LimitKind = 'hard' | 'free' | 'bill' | 'rate' | 'app';

type CapacityMeter = {
  labelEn: string;
  labelAr: string;
  limitKind: LimitKind;
  pct: number;
  usedText: string;
  limitText: string;
  daysToLimit?: number | null;
  source: 'actual' | 'measured' | 'estimated';
  sourceLabelEn: string;
  sourceLabelAr: string;
};

type CapacityProvider = {
  id: string;
  vendor: 'google' | 'cloudflare' | 'neon';
  name: string;
  planEn: string;
  planAr: string;
  consoleUrl: string;
  meters: CapacityMeter[];
  noteEn?: string;
  noteAr?: string;
};

type CostRow = {
  id?: string;
  serviceEn: string;
  serviceAr: string;
  monthToDate: string;
  projected: string;
  sourceKind: 'actual' | 'estimated' | 'none';
  sourceEn: string;
  sourceAr: string;
};

type CapacitySnapshot = {
  generatedAt: string;
  nearestLimit?: { labelEn: string; labelAr: string; pct: number; daysToLimit?: number | null };
  providers: CapacityProvider[];
  costs: CostRow[];
  totalMonthToDate?: string;
  totalProjected?: string;
};

type PlaceholderCard = {
  id: string;
  vendor: 'google' | 'cloudflare' | 'neon';
  name: string;
  planEn: string;
  planAr: string;
  limitKind: LimitKind;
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

  readonly vendorFilter = signal<'all' | 'cloudflare' | 'google' | 'neon'>('all');
  readonly snapshot = signal<CapacitySnapshot | null>(null);
  readonly state = signal<'loading' | 'live' | 'empty' | 'unconnected' | 'error'>('loading');
  readonly refreshing = signal(false);
  readonly statusMessage = signal('');

  readonly placeholderProviders: readonly PlaceholderCard[] = [
    {
      id: 'drive', vendor: 'google', name: 'Google Drive API',
      planEn: 'Standard Tier · Free', planAr: 'الفئة القياسية · مجانية', limitKind: 'rate',
      quotaSummaryEn: '1,000,000 units/min per project · 10,000 units/min per user (configured) · 1 TiB/day egress.',
      quotaSummaryAr: '1,000,000 وحدة/دقيقة للمشروع · 10,000 وحدة/دقيقة لكل مستخدم (مضبوطة) · 1 TiB نقل بيانات يوميًا.',
      plannedSourceEn: 'Cloud Monitoring (serviceruntime) + Gateway governor',
      plannedSourceAr: 'Cloud Monitoring + منظّم البوابة',
      consoleUrl: 'https://console.cloud.google.com/apis/api/drive.googleapis.com/quotas',
    },
    {
      id: 'workers', vendor: 'cloudflare', name: 'Cloudflare Workers',
      planEn: 'Free / Workers Paid', planAr: 'مجانية / مدفوعة ($5 شهريًا)', limitKind: 'free',
      quotaSummaryEn: 'Requests, CPU time, and subrequests compared against monthly plan allowance.',
      quotaSummaryAr: 'الطلبات وزمن المعالجة CPU والطلبات الفرعية مقارنة بالحصة الشهرية.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'do', vendor: 'cloudflare', name: 'Cloudflare Durable Objects',
      planEn: 'Included in Workers Paid', planAr: 'ضمن باقة Workers المدفوعة', limitKind: 'bill',
      quotaSummaryEn: 'Monthly requests, duration (GB-s), and SQLite storage rows/bytes.',
      quotaSummaryAr: 'الطلبات الشهرية والمدة (GB-s) وتخزين SQLite.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'queues', vendor: 'cloudflare', name: 'Cloudflare Queues',
      planEn: 'Included in Workers Paid', planAr: 'ضمن باقة Workers المدفوعة', limitKind: 'free',
      quotaSummaryEn: 'Monthly operations and backlog message count.',
      quotaSummaryAr: 'العمليات الشهرية وعدد الرسائل المتراكمة.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'cloud-run', vendor: 'google', name: 'Google Cloud Run',
      planEn: 'Always Free allowance', planAr: 'الحصة المجانية الدائمة', limitKind: 'free',
      quotaSummaryEn: 'Monthly requests, vCPU-seconds, and GiB-seconds for the Control Plane service.',
      quotaSummaryAr: 'الطلبات الشهرية وزمن المعالجة vCPU-seconds والذاكرة لخدمة لوحة التحكم.',
      plannedSourceEn: 'Cloud Monitoring',
      plannedSourceAr: 'Cloud Monitoring',
      consoleUrl: 'https://console.cloud.google.com/run',
    },
    {
      id: 'neon', vendor: 'neon', name: 'Neon PostgreSQL',
      planEn: 'Free plan (scale-to-zero)', planAr: 'الخطة المجانية (إيقاف تلقائي عند الخمول)', limitKind: 'hard',
      quotaSummaryEn: 'Compute hours (CU-hours) and storage limit per billing period.',
      quotaSummaryAr: 'ساعات الحوسبة (CU-hours) وحد التخزين لكل دورة فوترة.',
      plannedSourceEn: 'Neon API GET /projects/{id}',
      plannedSourceAr: 'Neon API GET /projects/{id}',
      consoleUrl: 'https://console.neon.tech/',
    },
  ];

  readonly fallbackCosts: readonly CostRow[] = [
    { id: 'cf', serviceEn: 'Cloudflare (Workers + DO + Queues)', serviceAr: 'Cloudflare (Workers + DO + Queues)', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Phase 2 · Not connected', sourceAr: 'المرحلة الثانية · غير مرتبط' },
    { id: 'drive', serviceEn: 'Google Drive API', serviceAr: 'Google Drive API', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Non-billable Standard Tier', sourceAr: 'فئة غير قابلة للمحاسبة' },
    { id: 'run', serviceEn: 'Google Cloud Run', serviceAr: 'Google Cloud Run', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Phase 2 · Not connected', sourceAr: 'المرحلة الثانية · غير مرتبط' },
    { id: 'neon', serviceEn: 'Neon PostgreSQL', serviceAr: 'Neon PostgreSQL', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free plan', sourceAr: 'مجانية' },
    { id: 'domain', serviceEn: 'Domain', serviceAr: 'النطاق', monthToDate: '~$0.80', projected: '~$0.80', sourceKind: 'estimated', sourceEn: 'Fixed manual estimate', sourceAr: 'مبلغ ثابت تقديري' },
  ];

  readonly liveProviders = computed(() => {
    const snap = this.snapshot();
    if (!snap) return [];
    const f = this.vendorFilter();
    return f === 'all' ? snap.providers : snap.providers.filter(p => p.vendor === f);
  });

  readonly filteredPlaceholders = computed(() => {
    const f = this.vendorFilter();
    return f === 'all' ? this.placeholderProviders : this.placeholderProviders.filter(p => p.vendor === f);
  });

  readonly displayCosts = computed(() => this.snapshot()?.costs ?? this.fallbackCosts);

  constructor() { void this.load(); }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  kindLabel(kind: LimitKind) {
    const map: Record<LimitKind, [string, string]> = {
      hard: ['Hard limit', 'حد صارم'],
      free: ['Free allowance', 'حصة مجانية'],
      bill: ['Billable overage', 'مدفوع بعد الحصة'],
      rate: ['Rate limit', 'حد معدل'],
      app: ['Internal budget', 'ميزانية داخلية'],
    };
    return this.t(...map[kind]);
  }

  barLevel(pct: number): 'ok' | 'warn' | 'bad' {
    return pct >= 90 ? 'bad' : pct >= 70 ? 'warn' : 'ok';
  }

  async load() {
    this.state.set('loading');
    this.statusMessage.set('');
    try {
      const res = await fetch('/admin/capacity/latest', { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 204) {
        this.snapshot.set(null);
        this.state.set('empty');
        return;
      }
      if (res.status === 404) {
        this.snapshot.set(null);
        this.state.set('unconnected');
        return;
      }
      if (!res.ok) {
        this.snapshot.set(null);
        this.state.set('error');
        return;
      }
      this.snapshot.set(await res.json() as CapacitySnapshot);
      this.state.set('live');
    } catch {
      this.snapshot.set(null);
      this.state.set('unconnected');
    }
  }

  async refresh() {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    this.statusMessage.set('');
    try {
      const res = await fetch('/admin/capacity/refresh', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
      });
      if (res.status === 204) {
        this.snapshot.set(null);
        this.state.set('empty');
        this.statusMessage.set(this.t('No connected providers returned data yet. Check provider credentials and server logs.', 'لم يُرجع أي مزوّد بيانات بعد. تحقّق من مفاتيح المزوّدين وسجلات الخادم.'));
        return;
      }
      if (res.status === 403) {
        this.statusMessage.set(this.t('Only the owner can refresh provider snapshots.', 'تحديث لقطات المزوّدين متاح للمالك فقط.'));
        return;
      }
      if (res.status === 404) {
        this.statusMessage.set(this.t('Provider snapshot refresh is not enabled on this server yet.', 'تحديث لقطات المزوّدين غير مفعّل على الخادم الحالي بعد.'));
        return;
      }
      if (res.status === 429) {
        this.statusMessage.set(this.t('Snapshot refresh is temporarily rate-limited. Try again later.', 'تحديث اللقطة مقيّد مؤقتًا. حاول لاحقًا.'));
        return;
      }
      if (!res.ok) {
        this.statusMessage.set(this.t('Could not refresh provider snapshots.', 'تعذّر تحديث لقطات المزوّدين.'));
        return;
      }
      this.snapshot.set(await res.json() as CapacitySnapshot);
      this.state.set('live');
      this.statusMessage.set(this.t('Provider snapshot refreshed.', 'تم تحديث لقطة المزوّدين.'));
    } catch {
      this.statusMessage.set(this.t('Could not refresh provider snapshots.', 'تعذّر تحديث لقطات المزوّدين.'));
    } finally {
      this.refreshing.set(false);
    }
  }
}
