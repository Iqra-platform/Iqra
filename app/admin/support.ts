import { Component, input, signal } from '@angular/core';
import { AdminPagination } from './pagination';
import { TicketCustomer } from './ticket-customer';
import { AdminRequestError } from './plans';
import { type Language } from './settings';

const statuses = ['new', 'in_review', 'needs_details', 'closed'] as const;
type TicketStatus = typeof statuses[number];
type TicketKind = 'idea' | 'bug';

type TicketSummary = {
  id: string;
  reference: number;
  kind: TicketKind;
  subject: string;
  status: TicketStatus;
  revision: number;
  createdAt: string;
  updatedAt: string;
  accountId?: string; maskedEmail?: string|null; country?:string|null;
};

type TicketDetail = TicketSummary & {
  steps?: string | null;
  diagnostics?: { appVersion: string; deviceClass: string; platform: string; osVersion: string } | null;
  messages: { id: string; authorKind: 'reader' | 'staff'; body: string; createdAt: string }[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
  if (!response.ok) throw new AdminRequestError(response.status);
  return response.json() as Promise<T>;
}

const ticketPath = (id: string) => '/admin/tickets/' + encodeURIComponent(id);

@Component({
  selector: 'iqra-admin-support',
  templateUrl: './support.html',
  imports: [TicketCustomer, AdminPagination],
})
export class AdminSupport {
  readonly language = input.required<Language>();
  readonly tickets = signal<TicketSummary[]>([]);
  readonly detail = signal<TicketDetail | null>(null);
  readonly kind = signal('');
  readonly status = signal('');
  readonly reference = signal('');
  readonly total = signal<number|null>(null);
  readonly currentPage = signal(1);
  readonly pageSize = signal(10);
  readonly from = signal("");
  readonly through = signal("");
  readonly cursors = signal<(string|null)[]>([null]);
  readonly cursor = signal<string | null>(null);
  readonly nextStatus = signal<TicketStatus | null>(null);
  readonly body = signal('');
  readonly reason = signal('');
  readonly busy = signal(false);
  readonly conflict = signal(false);
  readonly message = signal('');
  readonly showFilters = signal(false);
  readonly showReaderDrawer = signal(false);
  readonly statuses = statuses;

  private retry: { payload: string; key: string } | null = null;
  private appliedQuery = '';

  constructor() { void this.load(); }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }

  statusLabel(status: TicketStatus) {
    switch (status) {
      case 'new': return this.t('New', 'جديد');
      case 'in_review': return this.t('In review', 'قيد المراجعة');
      case 'needs_details': return this.t('Needs details', 'نحتاج تفاصيل');
      case 'closed': return this.t('Closed', 'مغلق');
    }
  }

  kindLabel(kind: TicketKind) { return kind === 'bug' ? this.t('Bug report', 'بلاغ مشكلة') : this.t('Feature idea', 'اقتراح ميزة'); }
  hasDraft() {
    return !!this.body().trim() || !!this.reason().trim() ||
      (this.nextStatus() !== null && this.nextStatus() !== this.detail()?.status);
  }

  canSearch() { return !this.reference() || /^[1-9][0-9]{0,14}$/.test(this.reference()); }

  async load(index=1, refresh=true) {
    if(this.busy()||!this.canSearch()||this.hasDraft()) return;
    if((!!this.from())!==(!!this.through()) || this.from()>this.through()) {this.message.set(this.t('Choose valid dates.','اختر تواريخ صحيحة.'));return;}
    this.busy.set(true); this.message.set('');
    try {
      if(refresh){this.total.set(null);this.cursors.set([null]);index=1;}
      const params=new URLSearchParams(refresh?'':this.appliedQuery);
      if(refresh){
        if(this.kind()) params.set('kind',this.kind());
        if(this.status()) params.set('status',this.status());
        if(this.reference()) params.set('reference',this.reference());
        if(this.from()){params.set('from',this.from());params.set('through',this.through());}
        this.appliedQuery=params.toString();
      }
      params.set('limit',String(this.pageSize()));
      const cursor=this.cursors()[index-1];
      if(this.total()===null && index>1 && cursor) params.set('cursor',cursor);
      else params.set('page',String(index));
      if(this.total()===null && index===1) params.set('includeTotal','true');
      const page=await request<{items:TicketSummary[];nextCursor:string|null;total?:number|null}>('/admin/tickets?'+params);
      this.tickets.set(page.items);this.currentPage.set(index);this.cursor.set(page.nextCursor);
      if(typeof page.total==='number') this.total.set(page.total);
      const visited=this.cursors().slice(0,index);
      this.cursors.set(page.nextCursor?[...visited,page.nextCursor]:visited);
    } catch(error){this.showError(error);}
    finally{this.busy.set(false);}
  }
  resize(size:number){this.pageSize.set(size);void this.load();}
  quickStatus(next: string) {
    if (this.busy() || this.hasDraft()) return;
    this.status.set(next);
    void this.load(1, true);
  }
  country(code:string|null|undefined){return code?new Intl.DisplayNames([this.language()],{type:'region'}).of(code):this.t('Country unknown','الدولة غير معروفة');}

  private reset() {
    this.body.set('');
    this.reason.set('');
    this.nextStatus.set(this.detail()?.status ?? null);
    this.retry = null;
    this.conflict.set(false);
  }

  discard() { this.reset(); }

  async open(id: string, preserveDraft = false) {
    if (this.busy() || (this.hasDraft() && !preserveDraft)) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const previous = this.detail();
      const updated = await request<TicketDetail>(ticketPath(id));
      this.detail.set(updated);
      if (!preserveDraft) this.reset();
      else {
        if (this.nextStatus() === previous?.status || !this.availableStatuses(updated.status).includes(this.nextStatus()!)) {
          this.nextStatus.set(updated.status);
        }
        this.retry = null;
        this.conflict.set(false);
        this.message.set(this.t('Latest ticket loaded. Review your draft before sending.', 'تم تحميل أحدث تفاصيل الطلب. راجع مسودتك قبل الإرسال.'));
      }
    } catch (error) { this.showError(error); }
    finally { this.busy.set(false); }
  }

  availableStatuses(current: TicketStatus): TicketStatus[] {
    return current === 'closed' ? ['closed', 'in_review'] : statuses.filter(status => status !== 'new' || current === 'new');
  }

  canSave() {
    const detail = this.detail();
    const next = this.nextStatus();
    const body = this.body().trim().normalize('NFC');
    const reason = this.reason().trim().normalize('NFC');
    if (!detail || !next || this.conflict() || this.busy() || Array.from(body).length > 2000 || Array.from(reason).length > 500) return false;
    if (detail.status === 'closed') return next === 'in_review' && !!reason;
    if (next === detail.status) return !!body;
    return this.availableStatuses(detail.status).includes(next) && (next !== 'needs_details' || !!body);
  }

  private showError(error: unknown) {
    const status = error instanceof AdminRequestError ? error.status : null;
    this.message.set(status === 401 || status === 403
      ? this.t('Access to reader messages is restricted.', 'الوصول لرسائل القرّاء يقتصر على فريق الدعم.')
      : this.t('Could not complete the request. Try again.', 'تعذّر إكمال الطلب. حاول مرة أخرى.'));
  }

  async save() {
    const detail = this.detail();
    if (!detail || !this.canSave()) return;
    const body = this.body().trim().normalize('NFC');
    const reason = this.reason().trim().normalize('NFC');
    const next = this.nextStatus();
    const payload = JSON.stringify({
      revision: detail.revision,
      ...(next !== detail.status ? { status: next } : {}),
      ...(body ? { body } : {}),
      ...(reason ? { reason } : {}),
    });
    if (this.retry?.payload !== payload) this.retry = { payload, key: crypto.randomUUID() };
    this.busy.set(true);
    try {
      const result = await request<{ id: string; revision: number; status: TicketStatus }>(ticketPath(detail.id) + '/updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': this.retry.key },
        body: payload,
      });
      this.detail.set({ ...detail, revision: result.revision, status: result.status });
      this.tickets.update(tickets => tickets.map(ticket => ticket.id === detail.id ? { ...ticket, ...result } : ticket));
      this.reset();
      this.message.set(this.t('Update saved.', 'تم حفظ التحديث.'));
      try { this.detail.set(await request<TicketDetail>(ticketPath(detail.id))); }
      catch {
        this.conflict.set(true);
        this.message.set(this.t('Update saved. Reload the ticket to see the latest conversation.', 'تم حفظ التحديث. أعد تحميل الطلب لعرض أحدث المحادثة.'));
      }
    } catch (error) {
      if (error instanceof AdminRequestError && error.status === 409) {
        this.conflict.set(true);
        this.message.set(this.t('Another update was recorded. Reload the ticket to review your draft.', 'تم تسجيل تحديث آخر. أعد تحميل الطلب لمراجعة مسودتك.'));
      } else this.showError(error);
    } finally { this.busy.set(false); }
  }
}
