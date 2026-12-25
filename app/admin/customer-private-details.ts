import { Component, computed, effect, input, output, signal } from '@angular/core';
import { AdminOrders } from './orders';
import { defaultValueFor, type Language } from './settings';

export type LinkedSubscription = { planCode: string; source: string; status: string; periodEnd: string | null };
type Access = { revision: number; operationId: string | null; blocked: boolean; confirmed: boolean };
type Usage = { accountId: string; asOf: number; today: Record<string, number>; week: Record<string, number>; month: Record<string, number> };
type ReaderError = { at: string; route: string; code: string; status: number; meaningEn?: string; meaningAr?: string };
type ReaderTab = 'timeline' | 'usage' | 'errors' | 'billing' | 'controls';
type TimelineEvent = { at: string; kind: 'error' | 'action' | 'account'; text: string };

type MetricSpec = {
  key: string;
  en: string;
  ar: string;
  isBytes?: boolean;
  todayLimitKey?: string;
  weekLimitKey?: string;
};

@Component({
  selector: 'iqra-customer-private-details',
  imports: [AdminOrders],
  templateUrl: './customer-private-details.html',
})
export class CustomerPrivateDetails {
  readonly accountId = input.required<string>();
  readonly accountState = input<string>('active');
  readonly accountPlan = input<string>('free');
  readonly accountJoined = input<string>('');
  readonly accountCountry = input<string>('');
  readonly subscriptions = input<LinkedSubscription[] | null>(null);
  readonly stateChanged = output<string>();
  readonly language = input.required<Language>();

  readonly activeTab = signal<ReaderTab>('timeline');
  readonly timelineFilter = signal<'all' | 'error' | 'action' | 'account'>('all');
  readonly stateReason = signal('');
  readonly suspendDuration = signal(3);
  readonly suspendUnit = signal<'days' | 'hours'>('days');
  readonly stateBusy = signal(false);
  readonly stateMessage = signal('');
  readonly access = signal<Access | null>(null);
  readonly accessReason = signal('');
  readonly accessMessage = signal('');
  readonly accessBusy = signal(false);
  readonly showOrders = signal(false);
  readonly showEmailReveal = signal(false);
  readonly email = signal<string | null>(null);
  readonly usage = signal<Usage | null>(null);
  readonly usageError = signal('');
  readonly errors = signal<ReaderError[]>([]);
  readonly errorsState = signal<'idle' | 'loading' | 'ready' | 'unconnected' | 'failed'>('idle');
  readonly errorRouteFilter = signal('');
  readonly errorCodeFilter = signal('');
  readonly reason = signal('identity-review');
  readonly message = signal('');
  readonly busy = signal(false);
  readonly window = signal<'today' | 'week' | 'month'>('today');

  readonly metrics: readonly MetricSpec[] = [
    { key: 'upBytes', en: 'Book uploads', ar: 'رفع الكتب', isBytes: true, todayLimitKey: 'books.up.bytesPerDay' },
    { key: 'downBytes', en: 'Book downloads', ar: 'تنزيل الكتب', isBytes: true, todayLimitKey: 'books.down.bytesPerDay', weekLimitKey: 'books.down.bytesPer7Days' },
    { key: 'restoreBytes', en: 'Restored books', ar: 'استعادة الكتب', isBytes: true },
    { key: 'driveUnits', en: 'Drive units', ar: 'وحدات Drive', todayLimitKey: 'drive.unitsPerDay' },
    { key: 'syncReads', en: 'Sync reads', ar: 'قراءة المزامنة' },
    { key: 'syncWrites', en: 'Sync writes', ar: 'كتابة المزامنة', todayLimitKey: 'sync.writes.perDay' },
    { key: 'syncChecks', en: 'Sync checks', ar: 'فحوص المزامنة' },
    { key: 'calendarCalls', en: 'Calendar requests', ar: 'طلبات التقويم', todayLimitKey: 'calendar.callsPerDay' },
  ];

  readonly errorRoutes = computed(() => [...new Set(this.errors().map(e => e.route))]);
  readonly errorCodes = computed(() => [...new Set(this.errors().map(e => String(e.status)))]);

  readonly filteredErrors = computed(() => {
    const route = this.errorRouteFilter();
    const code = this.errorCodeFilter();
    return this.errors().filter(e => (!route || e.route === route) && (!code || String(e.status) === code));
  });

  readonly timelineEvents = computed<TimelineEvent[]>(() => {
    const items: TimelineEvent[] = [];
    const state = this.accountState();
    for (const err of this.errors().slice(0, 10)) {
      items.push({
        at: err.at.slice(0, 16).replace('T', ' '),
        kind: 'error',
        text: `${err.route} · ${err.status} ${err.code}` + (this.errorMeaning(err) ? ` — ${this.errorMeaning(err)}` : ''),
      });
    }
    if (state === 'suspended') {
      items.push({ at: this.t('Current', 'حاليًا'), kind: 'action', text: this.t('Account is temporarily suspended.', 'الحساب موقوف مؤقتًا.') });
    } else if (state === 'throttled') {
      items.push({ at: this.t('Current', 'حاليًا'), kind: 'action', text: this.t('Account is throttled by protection limits.', 'الحساب مقيّد بواسطة حدود الحماية.') });
    } else if (state === 'blocked') {
      items.push({ at: this.t('Current', 'حاليًا'), kind: 'action', text: this.t('Account is blocked by admin.', 'الحساب محظور من الإدارة.') });
    }
    if (this.accountJoined()) {
      items.push({
        at: this.accountJoined().slice(0, 10),
        kind: 'account',
        text: this.t(`Account created on ${this.accountPlan()} plan.`, `إنشاء الحساب على باقة ${this.accountPlan()}.`),
      });
    }
    const filter = this.timelineFilter();
    return filter === 'all' ? items : items.filter(item => item.kind === filter);
  });

  readonly diagnosis = computed(() => {
    const state = this.accountState();
    if (state === 'blocked') {
      return {
        severity: 'high' as const,
        text: this.t('Account is blocked by admin. Cloud operations and new sign-ins are stopped; local reading remains available.', 'الحساب محظور من الإدارة. أُوقفت العمليات السحابية وتسجيل الدخول الجديد مع بقاء القراءة المحلية.'),
      };
    }
    if (state === 'suspended') {
      return {
        severity: 'high' as const,
        text: this.t('Account is temporarily suspended. Review recent usage and errors before lifting the suspension.', 'الحساب موقوف مؤقتًا. راجع الاستخدام الأخير والأخطاء قبل رفع الإيقاف.'),
      };
    }
    if (state === 'throttled') {
      return {
        severity: 'mid' as const,
        text: this.t('Account is throttled after hitting protection limits. Check the Usage vs limits tab.', 'الحساب مقيّد مؤقتًا بعد بلوغ حدود الحماية. راجع تبويب «الاستهلاك مقابل الحدود».'),
      };
    }
    const report = this.usage();
    if (report) {
      const hit = this.metrics.find(metric => {
        const limit = this.limitFor(metric, 'today');
        const value = report.today[metric.key];
        return limit != null && limit > 0 && value != null && value >= limit;
      });
      if (hit) {
        return {
          severity: 'mid' as const,
          text: this.t(`Today's metered usage reached the catalog default for ${hit.en}.`, `بلغ الاستخدام المقاس اليوم القيمة الافتراضية لحد «${hit.ar}».`),
        };
      }
    }
    if (this.errorsState() === 'ready' && this.errors().length > 0) {
      const latest = this.errors()[0];
      return {
        severity: 'mid' as const,
        text: this.t(`Latest recorded error: ${latest.status} ${latest.code} on ${latest.route}.`, `أحدث خطأ مسجّل: ${latest.status} ${latest.code} على مسار ${latest.route}.`),
      };
    }
    return null;
  });

  constructor() {
    effect(() => {
      this.accountId();
      this.activeTab.set('timeline');
      this.timelineFilter.set('all');
      this.access.set(null);
      this.accessReason.set('');
      this.accessMessage.set('');
      this.stateReason.set('');
      this.stateMessage.set('');
      this.suspendDuration.set(3);
      this.suspendUnit.set('days');
      this.showOrders.set(false);
      this.showEmailReveal.set(false);
      this.email.set(null);
      this.usage.set(null);
      this.usageError.set('');
      this.errors.set([]);
      this.errorsState.set('idle');
      this.errorRouteFilter.set('');
      this.errorCodeFilter.set('');
      this.message.set('');
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(value: number | null | undefined) { return value == null ? '—' : new Intl.NumberFormat(this.language()).format(value); }
  formatMetricValue(metric: MetricSpec, value: number | null | undefined): string {
    if (value == null) return '—';
    if (!metric.isBytes) return this.num(value);
    if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${value} B`;
  }
  errorMeaning(err: ReaderError) { return this.language() === 'ar' ? (err.meaningAr ?? err.meaningEn ?? '') : (err.meaningEn ?? err.meaningAr ?? ''); }

  selectTab(tab: ReaderTab) {
    this.activeTab.set(tab);
    if (tab === 'usage' && !this.usage() && !this.busy()) {
      void this.load('usage');
    }
    if (tab === 'errors' && this.errorsState() === 'idle') {
      void this.loadErrors();
    }
    if (tab === 'controls' && !this.access() && !this.accessBusy()) {
      void this.loadAccess();
    }
  }

  limitFor(metric: MetricSpec, window: 'today' | 'week' | 'month'): number | null {
    const key = window === 'today' ? metric.todayLimitKey : window === 'week' ? metric.weekLimitKey : undefined;
    if (!key) return null;
    const plan = this.accountPlan() === 'subscriber' ? 'subscriber' : 'free';
    const raw = defaultValueFor(plan, key);
    return typeof raw === 'number' && raw > 0 ? raw : null;
  }

  usagePct(metric: MetricSpec, report: Usage): number | null {
    const limit = this.limitFor(metric, this.window());
    const value = report[this.window()][metric.key];
    if (!limit || value == null) return null;
    return Math.min(100, Math.round((value / limit) * 100));
  }

  async loadErrors() {
    if (this.errorsState() === 'loading') return;
    const id = this.accountId();
    this.errorsState.set('loading');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/errors', {
        credentials: 'same-origin', cache: 'no-store',
      });
      if (id !== this.accountId()) return;
      if (response.status === 404 || response.status === 204) {
        this.errors.set([]);
        this.errorsState.set('unconnected');
        return;
      }
      if (!response.ok) {
        this.errorsState.set('failed');
        return;
      }
      const data = await response.json() as { items?: ReaderError[] } | ReaderError[];
      if (id !== this.accountId()) return;
      this.errors.set(Array.isArray(data) ? data : (data.items ?? []));
      this.errorsState.set('ready');
    } catch {
      if (id === this.accountId()) this.errorsState.set('failed');
    }
  }

  async load(kind: 'email' | 'usage') {
    if (this.busy()) return;
    const id = this.accountId();
    this.busy.set(true);
    this.message.set('');
    if (kind === 'usage') this.usageError.set('');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/' + kind, {
        credentials: 'same-origin', cache: 'no-store', method: kind === 'email' ? 'POST' : 'GET',
        ...(kind === 'email' && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: this.reason() }) }),
      });
      if (id !== this.accountId()) return;
      if (!response.ok) {
        const msg = response.status === 403 ? this.t('Permission required.', 'يلزم توفر صلاحية مناسبة.')
          : this.t('This detail is currently unavailable.', 'هذه البيانات غير متاحة حاليًا.');
        if (kind === 'usage') this.usageError.set(msg);
        else this.message.set(msg);
        return;
      }
      if (kind === 'email') {
        const data = await response.json() as { email: string | null };
        if (id === this.accountId()) {
          this.email.set(data.email ?? this.t('No recorded email', 'لا يوجد بريد مسجّل'));
          this.showEmailReveal.set(false);
        }
      } else {
        const data = await response.json() as Usage;
        if (id === this.accountId() && data.accountId === id) this.usage.set(data);
      }
    } catch {
      if (id === this.accountId()) {
        const msg = this.t('Could not load details.', 'تعذّر تحميل البيانات.');
        if (kind === 'usage') this.usageError.set(msg);
        else this.message.set(msg);
      }
    } finally { this.busy.set(false); }
  }

  async loadAccess() {
    if (this.accessBusy()) return;
    const id = this.accountId();
    this.accessBusy.set(true); this.accessMessage.set('');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/access', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error();
      const result = await response.json() as Access;
      if (id === this.accountId()) this.access.set(result);
    } catch { if (id === this.accountId()) this.accessMessage.set(this.t('Access controls unavailable or permission required.', 'التحكم في الحساب غير متاح أو يتطلب صلاحية.')); }
    finally { this.accessBusy.set(false); }
  }

  async changeAccess() {
    const current = this.access();
    if (!current || this.accessBusy() || (current.confirmed && !this.accessReason().trim())) return;
    const id = this.accountId();
    const change = current.confirmed
      ? { expectedRevision: current.revision, operationId: crypto.randomUUID(), blocked: !current.blocked, reason: this.accessReason().trim() }
      : { expectedRevision: current.revision - 1, operationId: current.operationId, blocked: current.blocked, reason: 'Retry pending access command' };
    this.accessBusy.set(true); this.accessMessage.set('');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/access', {
        method: 'PUT', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error();
      const result = await response.json() as Access;
      if (id === this.accountId()) { this.access.set(result); this.accessReason.set(''); }
    } catch { if (id === this.accountId()) {
      this.access.set(null);
      this.accessMessage.set(this.t('Could not confirm the change. Reload account controls before retrying.', 'تعذّر تأكيد التغيير. أعد تحميل التحكم في الحساب قبل المحاولة.'));
    } } finally { this.accessBusy.set(false); }
  }

  async changeState(target: 'active' | 'suspended') {
    const reason = this.stateReason().trim();
    if (this.stateBusy() || !reason) return;
    let durationHours: number | undefined;
    if (target === 'suspended') {
      const value = Math.floor(Number(this.suspendDuration()));
      durationHours = this.suspendUnit() === 'days' ? value * 24 : value;
      if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 2160) {
        this.stateMessage.set(this.t('Enter a valid duration between 1 hour and 90 days.', 'أدخل مدة صالحة بين ساعة واحدة و90 يومًا.'));
        return;
      }
    }
    const id = this.accountId();
    this.stateBusy.set(true);
    this.stateMessage.set('');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/state', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state: target,
          ...(target === 'suspended' ? { durationHours } : {}),
          reason,
        }),
      });
      if (id !== this.accountId()) return;
      if (!response.ok) {
        if (response.status === 403) {
          this.stateMessage.set(this.t('Owner permission required.', 'يلزم إذن المالك.'));
        } else if (response.status === 409) {
          this.stateMessage.set(this.t('Unblock the account first before changing state.', 'ارفع الحظر عن الحساب أولًا قبل تغيير حالته.'));
        } else {
          this.stateMessage.set(this.t('Could not update account state.', 'تعذّر تحديث حالة الحساب.'));
        }
        return;
      }
      const result = await response.json() as { state: string; until: number | null };
      if (id !== this.accountId()) return;
      this.stateReason.set('');
      this.stateMessage.set(
        result.state === 'suspended' && result.until
          ? this.t(`Account suspended until ${this.isoDate(result.until)}.`, `تم إيقاف الحساب مؤقتًا حتى ${this.isoDate(result.until)}.`)
          : this.t('Account reactivated.', 'تم رفع الإيقاف وتفعيل الحساب.'),
      );
      this.stateChanged.emit(result.state);
    } catch {
      if (id === this.accountId()) {
        this.stateMessage.set(this.t('Could not update account state.', 'تعذّر تحديث حالة الحساب.'));
      }
    } finally {
      this.stateBusy.set(false);
    }
  }

  isoDate(value: number) { return new Date(value).toISOString(); }
}
