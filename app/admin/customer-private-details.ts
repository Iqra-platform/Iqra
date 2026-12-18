import { Component, effect, input, output, signal } from '@angular/core';
import { AdminOrders } from './orders';
import type { Language } from './settings';

type Access = { revision: number; operationId: string | null; blocked: boolean; confirmed: boolean };
type Usage = { accountId: string; asOf: number; today: Record<string, number>; week: Record<string, number>; month: Record<string, number> };

@Component({
  selector: 'iqra-customer-private-details',
  imports: [AdminOrders],
  templateUrl: './customer-private-details.html',
})
export class CustomerPrivateDetails {
  readonly accountId = input.required<string>();
  readonly accountState = input<string>('active');
  readonly stateChanged = output<string>();
  readonly language = input.required<Language>();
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
  readonly email = signal<string | null>(null);
  readonly usage = signal<Usage | null>(null);
  readonly reason = signal('identity-review');
  readonly message = signal('');
  readonly busy = signal(false);
  readonly window = signal<'today' | 'week' | 'month'>('today');
  readonly metrics = [
    { key: 'upBytes', en: 'Book uploads (bytes)', ar: 'رفع الكتب (بايت)' },
    { key: 'downBytes', en: 'Book downloads (bytes)', ar: 'تنزيل الكتب (بايت)' },
    { key: 'restoreBytes', en: 'Restored books (bytes)', ar: 'استعادة الكتب (بايت)' },
    { key: 'driveUnits', en: 'Drive units', ar: 'وحدات Drive' },
    { key: 'syncReads', en: 'Sync reads', ar: 'طلبات قراءة المزامنة' },
    { key: 'syncWrites', en: 'Sync writes', ar: 'طلبات كتابة المزامنة' },
    { key: 'syncChecks', en: 'Sync checks', ar: 'فحوص المزامنة' },
    { key: 'calendarCalls', en: 'Calendar requests', ar: 'طلبات التقويم' },
  ];

  constructor() {
    effect(() => {
      this.accountId();
      this.access.set(null);
      this.accessReason.set('');
      this.accessMessage.set('');
      this.stateReason.set('');
      this.stateMessage.set('');
      this.suspendDuration.set(3);
      this.suspendUnit.set('days');
      this.showOrders.set(false);
      this.email.set(null);
      this.usage.set(null);
      this.message.set('');
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  async load(kind: 'email' | 'usage') {
    if (this.busy()) return;
    const id = this.accountId();
    this.busy.set(true); this.message.set('');
    try {
      const response = await fetch('/admin/customers/' + encodeURIComponent(id) + '/' + kind, {
        credentials: 'same-origin', cache: 'no-store', method: kind === 'email' ? 'POST' : 'GET',
        ...(kind === 'email' && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: this.reason() }) }),
      });
      if (id !== this.accountId()) return;
      if (!response.ok) {
        this.message.set(response.status === 403 ? this.t('Permission required.', 'توجد حاجة إلى صلاحية.')
          : this.t('This detail is currently unavailable.', 'هذه البيانات غير متاحة حاليًا.'));
        return;
      }
      if (kind === 'email') {
        const data = await response.json() as { email: string | null };
        if (id === this.accountId()) this.email.set(data.email ?? this.t('No recorded email', 'لا يوجد بريد مسجّل'));
      } else {
        const data = await response.json() as Usage;
        if (id === this.accountId() && data.accountId === id) this.usage.set(data);
      }
    } catch { if (id === this.accountId()) this.message.set(this.t('Could not load details.', 'تعذّر تحميل البيانات.')); }
    finally { this.busy.set(false); }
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
        this.stateMessage.set(this.t('Enter a valid duration between 1 hour and 90 days.', 'أدخل مدة صالحة بين ساعة واحدة و٩٠ يومًا.'));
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
