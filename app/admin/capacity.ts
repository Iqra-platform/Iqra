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

  readonly activeTab = signal<'quotas' | 'costs'>('quotas');
  readonly vendorFilter = signal<'all' | 'cloudflare' | 'google' | 'neon'>('all');
  readonly snapshot = signal<CapacitySnapshot | null>(null);
  readonly state = signal<'loading' | 'live' | 'empty' | 'unconnected' | 'error'>('loading');
  readonly refreshing = signal(false);
  readonly statusMessage = signal('');
  private autoRefreshed = false;

  readonly placeholderProviders: readonly PlaceholderCard[] = [
    {
      id: 'drive', vendor: 'google', name: 'Google Drive API',
      planEn: 'Standard Tier · Free', planAr: 'الفئة القياسية · مجانية', limitKind: 'rate',
      quotaSummaryEn: '1,000,000 units/min per project · 10,000 units/min per user (configured) · 1 TiB/day egress.',
      quotaSummaryAr: '1,000,000 وحدة/دقيقة للمشروع · 10,000 وحدة/دقيقة لكل مستخدم (مضبوطة) · 1 TiB نقل بيانات يوميًا.',
      plannedSourceEn: 'Gateway governor + Cloud Monitoring',
      plannedSourceAr: 'منظّم البوابة + Cloud Monitoring',
      consoleUrl: 'https://console.cloud.google.com/apis/api/drive.googleapis.com/quotas',
    },
    {
      id: 'workers', vendor: 'cloudflare', name: 'Cloudflare Workers',
      planEn: 'Free · 100k/day (~3M/mo)', planAr: 'مجانية · 100 ألف/يوم (~3 مليون/شهر)', limitKind: 'hard',
      quotaSummaryEn: '100,000 requests/day hard limit (error 1027, no charge) · 10 ms CPU/request on Free.',
      quotaSummaryAr: 'حد صارم 100,000 طلب/يوم (خطأ 1027 دون تكلفة) · 10 مللي ثانية CPU للطلب في المجانية.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'do', vendor: 'cloudflare', name: 'Cloudflare Durable Objects',
      planEn: 'Free · 100k/day (~3M/mo)', planAr: 'مجانية · 100 ألف/يوم (~3 مليون/شهر)', limitKind: 'hard',
      quotaSummaryEn: '100,000 requests/day (~3M/mo) · 13,000 GB-s/day duration · 100k SQLite rows written/day.',
      quotaSummaryAr: '100,000 طلب/يوم (~3 مليون/شهر) · 13,000 GB-s/يوم · 100 ألف صف SQLite مكتوب يوميًا.',
      plannedSourceEn: 'Cloudflare GraphQL Analytics API',
      plannedSourceAr: 'Cloudflare GraphQL Analytics API',
      consoleUrl: 'https://dash.cloudflare.com/',
    },
    {
      id: 'cloud-run', vendor: 'google', name: 'Google Cloud Run',
      planEn: 'Always Free allowance', planAr: 'الحصة المجانية الدائمة', limitKind: 'free',
      quotaSummaryEn: '2M requests/mo · 180,000 vCPU-seconds/mo · 360,000 GiB-seconds/mo.',
      quotaSummaryAr: '2 مليون طلب/شهر · 180,000 vCPU-s/شهر · 360,000 GiB-s/شهر.',
      plannedSourceEn: 'Cloud Monitoring',
      plannedSourceAr: 'Cloud Monitoring',
      consoleUrl: 'https://console.cloud.google.com/run',
    },
    {
      id: 'neon', vendor: 'neon', name: 'Neon PostgreSQL',
      planEn: 'Free plan (scale-to-zero)', planAr: 'الخطة المجانية (إيقاف تلقائي)', limitKind: 'hard',
      quotaSummaryEn: '100 CU-hours/mo · 1 GB storage · 5 GB egress. Suspends compute without deleting data.',
      quotaSummaryAr: '100 CU-h شهريًا · تخزين 1 GB · نقل 5 GB. يتوقف التشغيل مؤقتًا دون حذف البيانات.',
      plannedSourceEn: 'Neon API GET /projects/{id}',
      plannedSourceAr: 'Neon API GET /projects/{id}',
      consoleUrl: 'https://console.neon.tech/',
    },
  ];

  readonly fallbackCosts: readonly CostRow[] = [
    { id: 'cf', serviceEn: 'Cloudflare (Workers + DO)', serviceAr: 'Cloudflare (Workers + DO)', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Not connected', sourceAr: 'غير مرتبط' },
    { id: 'drive', serviceEn: 'Google Drive API', serviceAr: 'Google Drive API', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Standard Tier (non-billable)', sourceAr: 'الفئة القياسية (غير قابلة للمحاسبة)' },
    { id: 'run', serviceEn: 'Google Cloud Run', serviceAr: 'Google Cloud Run', monthToDate: '—', projected: '—', sourceKind: 'none', sourceEn: 'Not connected', sourceAr: 'غير مرتبط' },
    { id: 'neon', serviceEn: 'Neon PostgreSQL', serviceAr: 'Neon PostgreSQL', monthToDate: '$0', projected: '$0', sourceKind: 'actual', sourceEn: 'Free plan (hard limits)', sourceAr: 'الخطة المجانية (حدود صارمة)' },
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

  readonly displayCosts = computed(() => {
    const rows = this.snapshot()?.costs ?? this.fallbackCosts;
    return rows.filter(r => !/domain/i.test(r.serviceEn));
  });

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
        if (!this.autoRefreshed) {
          this.autoRefreshed = true;
          void this.refresh();
        }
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
