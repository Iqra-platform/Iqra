import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { AdminPagination } from './pagination';
import type { Language } from './settings';
import type { DateRange } from './report-dates';

type Order = { id: string; accountId: string; planCode: string; environment: string; currency: string; amountMinor: string; createdAt: string; maskedEmail?: string|null; country?:string|null; provider?:string|null; providerOrderRef?:string|null; status?:string };
type Detail = { order: Order; attempts: { id: string; provider: string; merchant: string; environment: string; providerOrderRef: string | null; providerAttemptRef: string | null }[];
  effects: { id: string; attemptId: string; kind: string; amountMinor: string; occurredAt: string }[]; truncated: boolean };
type Page = { items: Order[]; nextCursor: string | null; total?: number | null };

@Component({ selector: 'iqra-admin-orders', imports: [AdminPagination], templateUrl: './orders.html' })
export class AdminOrders {
  readonly language = input.required<Language>();
  readonly dates = input<DateRange | null>(null);
  readonly initialAccount = input('');
  readonly account = signal('');
  readonly orderId = signal('');
  readonly provider = signal('');
  readonly merchant = signal('');
  readonly environment = signal('');
  readonly status = signal('');
  readonly providerRef = signal('');
  readonly advanced = signal(false);
  readonly page = signal<Page | null>(null);
  readonly detail = signal<Detail | null>(null);
  readonly error = signal('');
  readonly busy = signal(false);
  readonly pageSize = signal(10);
  readonly total = signal<number|null>(null);
  readonly cursors = signal<(string | null)[]>([null]);
  readonly current = signal(0);
  private filters = { account: '', orderId: '', provider: '', merchant: '', environment: '', providerRef: '', status: '' };
  private controller = new AbortController();
  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    effect(() => {
      this.dates(); const account = this.initialAccount();
      untracked(() => { if (account) { this.account.set(account); this.filters.account = account; } this.total.set(null); this.cursors.set([null]); void this.load(0); });
    });
  }
  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  formatMoney(value: string, currency: string) {
    if (!/^\d+$/.test(value) || !/^[A-Z]{3}$/.test(currency)) return '—';
    const formatter = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' });
    const digits = formatter.resolvedOptions().maximumFractionDigits ?? 0;
    const divisor = 10n ** BigInt(digits);
    const amount = BigInt(value);
    const integer = amount / divisor;
    const fraction = (amount % divisor).toString().padStart(digits, '0');
    return formatter.formatToParts(integer).map(part => part.type === 'fraction' ? fraction : part.value).join('');
  }
  apply() {
    const isId = (id: string) => !id || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
    if (!isId(this.account().trim()) || !isId(this.orderId().trim())) {
      this.error.set(this.t('Enter valid order or account IDs.', 'أدخل معرّفات حساب أو طلب صحيحة.')); return;
    }
    const ref = this.providerRef().trim();
    if (ref && (!this.provider().trim() || !this.merchant().trim() || !this.environment())) {
      this.error.set(this.t('Select a provider, merchant and environment for an external reference.', 'حدد البوابة والتاجر والبيئة للبحث بالمرجع الخارجي.')); return;
    }
    this.filters = { account: this.account().trim(), orderId: this.orderId().trim(),
      provider: this.provider().trim(), merchant: this.merchant().trim(), environment: this.environment(), providerRef: ref, status:this.status() };
    this.total.set(null); this.cursors.set([null]); void this.load(0);
  }
  reset() { if(this.busy()) return; this.account.set(this.initialAccount()); this.orderId.set(''); this.provider.set(''); this.merchant.set(''); this.environment.set(''); this.providerRef.set(''); this.status.set(''); this.apply(); }
  statusLabel(status: string | undefined) { const labels:Record<string,[string,string]>={paid:['Paid','مدفوع'],refunded:['Refunded','مسترد'],partial_refund:['Partial refund','استرداد جزئي'],failed:['Failed','فشل'],pending:['Pending','قيد الانتظار'],review:['Needs review','يحتاج مراجعة']}; return status && labels[status] ? this.t(...labels[status]):'—'; }
  country(code: string | undefined|null) { return code ? new Intl.DisplayNames([this.language()],{type:'region'}).of(code) ?? code : this.t('Country unknown','الدولة غير معروفة'); }
  resize(size:number) { this.pageSize.set(size); this.total.set(null); this.cursors.set([null]); void this.load(0); }
  async load(index: number) {
    if (this.busy()) return;
    const cursor = this.cursors()[index];
    if (index<0 || (this.total()===null && cursor===undefined) || (this.total()!==null && index>0 && index*this.pageSize()>=this.total()!)) return;
    this.busy.set(true); this.error.set(''); this.detail.set(null);
    try {
      const query = new URLSearchParams({ limit:String(this.pageSize()), page:String(index+1) });
      const range = this.dates();
      if (range) { query.set('from', range.start); query.set('through', range.end); }
      if (this.filters.account) query.set('accountId', this.filters.account);
      if (this.filters.orderId) query.set('orderId', this.filters.orderId);
      for(const name of ['provider','merchant','environment','providerRef','status'] as const) { if(this.filters[name]) query.set(name,this.filters[name]); }
      if(this.total()===null && index===0) query.set('includeTotal','true');
      if(this.total()===null && cursor){query.delete('page'); query.set('cursor',cursor);}
      const response = await fetch('/admin/orders?' + query, { credentials: 'same-origin', signal: this.controller.signal });
      if (!response.ok) { this.failure(response.status); return; }
      const result = await response.json() as Page;
      if(typeof result.total==="number") this.total.set(result.total);
      this.page.set(result); this.current.set(index);
      const visited = this.cursors().slice(0, index + 1);
      this.cursors.set(result.nextCursor ? [...visited, result.nextCursor] : visited);
    } catch { if (!this.controller.signal.aborted) this.failure(500); }
    finally { this.busy.set(false); }
  }
  async open(id: string) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const response = await fetch('/admin/orders/' + encodeURIComponent(id), {
        credentials: 'same-origin', signal: this.controller.signal,
      });
      if (!response.ok) { this.failure(response.status); return; }
      this.detail.set(await response.json() as Detail);
    } catch { if (!this.controller.signal.aborted) this.failure(500); }
    finally { this.busy.set(false); }
  }
  failure(status: number) {
    this.error.set(status === 403 ? this.t('Owner permission required.', 'يلزم إذن المالك.')
      : status === 404 ? this.t('Payment records are unavailable.', 'سجلات المدفوعات غير متاحة.')
      : this.t('Could not load payment records.', 'تعذّر تحميل سجلات المدفوعات.'));
  }
}
