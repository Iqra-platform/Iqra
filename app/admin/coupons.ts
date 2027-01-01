import { Component, DestroyRef, HostListener, effect, inject, input, signal, untracked } from '@angular/core';
import { AdminPagination } from './pagination';
import type { Language } from './settings';
import type { DateRange } from './report-dates';

type Campaign = { id: string; label: string; durationMonths: number; claimBefore: string; cap: number;
  redeemed: number; paused: boolean; revision: number };
type Page = { items: Campaign[]; nextCursor: string | null; total?: number | null };

@Component({ selector: 'iqra-admin-coupons', imports: [AdminPagination], templateUrl: './coupons.html' })
export class AdminCoupons {
  readonly language = input.required<Language>();
  readonly dates = input<DateRange | null>(null);
  readonly page = signal<Page | null>(null);
  readonly pageSize = signal(10);
  readonly total = signal<number|null>(null);
  readonly cursors = signal<(string | null)[]>([null]);
  readonly current = signal(0);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly creating = signal(false);
  readonly code = signal('');
  readonly label = signal('');
  readonly months = signal('');
  readonly cap = signal('');
  readonly deadline = signal('');
  readonly reason = signal('');
  readonly confirmation = signal(false);
  readonly pause = signal<Campaign | null>(null);
  private controller = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    effect(() => { this.dates(); untracked(() => { this.total.set(null); this.cursors.set([null]); void this.load(0); }); });
  }
  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  integer(raw: string): number | null {
    const value = raw.trim().replace(/[٠-٩۰-۹]/g, digit =>
      String(digit.charCodeAt(0) - (digit >= '۰' ? 0x6f0 : 0x660)));
    if (!/^[0-9]+$/.test(value)) return null;
    const amount = Number(value);
    return Number.isSafeInteger(amount) && amount > 0 && amount <= 2147483647 ? amount : null;
  }
  durationPreview(): string {
    const months = this.integer(this.months());
    if (months === null) return '—';
    const now = new Date();
    const day = now.getUTCDate();
    now.setUTCDate(1);
    now.setUTCMonth(now.getUTCMonth() + months);
    if (!Number.isFinite(now.getTime()) || now.getUTCFullYear() > 9999) return '—';
    const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    now.setUTCDate(Math.min(day, lastDay));
    return now.toISOString().slice(0, 10);
  }
  validCreate() {
    return /^[a-z0-9-]{3,64}$/i.test(this.code().trim()) && !!this.label().trim()
      && this.integer(this.months()) !== null && this.integer(this.cap()) !== null
      && this.durationPreview() !== '—' && !!this.deadline()
      && Date.parse(this.deadline() + 'Z') > Date.now() && !!this.reason().trim();
  }
  resize(size:number) { this.pageSize.set(size); this.total.set(null); this.cursors.set([null]); void this.load(0); }
  async load(index: number) {
    if (this.busy()) return;
    const cursor = this.cursors()[index];
    if (index < 0 || (this.total() === null && cursor === undefined) || (this.total() !== null && index > 0 && index * this.pageSize() >= this.total()!)) return;
    this.busy.set(true); this.message.set('');
    try {
      const query = new URLSearchParams({ limit:String(this.pageSize()), page:String(index+1) });
      const range = this.dates();
      if (range) { query.set('from', range.start); query.set('through', range.end); }
      if(this.total()===null && index===0) query.set('includeTotal','true');
      if(this.total()===null && cursor){query.delete('page'); query.set('cursor',cursor);}
      const result = await fetch('/admin/coupons?' + query, { credentials: 'same-origin', signal: this.controller.signal });
      if (!result.ok) { this.error(result.status); return; }
      const page = await result.json() as Page;
      if(typeof page.total==="number") this.total.set(page.total);
      this.page.set(page); this.current.set(index);
      const visited = this.cursors().slice(0, index + 1);
      this.cursors.set(page.nextCursor ? [...visited, page.nextCursor] : visited);
    } catch { if (!this.controller.signal.aborted) this.error(500); }
    finally { this.busy.set(false); }
  }
  beginCreate() {
    this.creating.set(true); this.pause.set(null); this.confirmation.set(false); this.reason.set('');
    this.code.set(''); this.label.set(''); this.months.set(''); this.cap.set(''); this.deadline.set('');
  }
  beginPause(item: Campaign) {
    this.pause.set(item); this.creating.set(false); this.confirmation.set(false); this.reason.set('');
  }
  cancel() { this.creating.set(false); this.pause.set(null); this.confirmation.set(false); this.code.set(''); }
  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.creating() || this.pause()) this.cancel();
  }
  async save() {
    if (this.busy() || !this.confirmation()) return;
    const item = this.pause();
    if (item ? !this.reason().trim() : !this.validCreate()) return;
    this.busy.set(true);
    this.message.set('');
    let success = false;
    try {
      const body = item ? { revision: item.revision, paused: !item.paused, reason: this.reason() } : {
        code: this.code().trim(), label: this.label().trim(), planCode: 'subscriber',
        durationMonths: this.integer(this.months()), redemptionCap: this.integer(this.cap()),
        claimBefore: new Date(this.deadline() + 'Z').toISOString(), reason: this.reason(),
      };
      const response = await fetch(item ? '/admin/coupons/' + encodeURIComponent(item.id) + '/pause' : '/admin/coupons', {
        method: item ? 'PUT' : 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: this.controller.signal,
      });
      if (!response.ok) { this.error(response.status); return; }
      success = true; this.cancel();
    } catch { if (!this.controller.signal.aborted) this.error(500); }
    finally { this.busy.set(false); }
    if (success) { this.total.set(null); this.cursors.set([null]); await this.load(0); this.message.set(this.t('Campaign saved.', 'تم حفظ الحملة.')); }
  }
  async retryDelivery() {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const response = await fetch('/admin/coupons/deliveries/retry', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: this.controller.signal,
      });
      if (!response.ok) { this.error(response.status); return; }
      const result = await response.json() as { examined: number; applied: number; pending: number; expired: number };
      this.message.set(this.t('Delivery attempts: ', 'محاولات التفعيل: ') + result.examined + ' · '
        + this.t('Applied: ', 'تم التفعيل: ') + result.applied + ' · ' + this.t('Pending: ', 'قيد التفعيل: ') + result.pending);
    } catch { if (!this.controller.signal.aborted) this.error(500); }
    finally { this.busy.set(false); }
  }
  error(status: number) {
    this.message.set(status === 403 ? this.t('Owner permission required.', 'يلزم إذن المالك.')
      : status === 404 || status === 503 ? this.t('Coupon capability is unavailable.', 'إدارة القسائم غير متاحة.')
      : status === 409 ? this.t('Code exists or the campaign changed. Refresh before retrying.', 'الرمز موجود أو الحملة اتغيّرت. حدّث البيانات قبل المحاولة.')
      : this.t('Could not complete the request. Check current records before retrying.', 'تعذّر إكمال الطلب. راجع السجلات قبل إعادة المحاولة.'));
  }
}
