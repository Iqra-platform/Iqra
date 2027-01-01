import { Component, DestroyRef, HostListener, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { DateRange } from './report-dates';
import { CustomerPrivateDetails } from './customer-private-details';
import { AdminPagination } from './pagination';
import { labelFor, type Language } from './settings';

type Account = { id: string; joinedAt: string; planCode: string; state: string; maskedEmail: string | null; accessSource?: string; accessExpiresAt?: string | null; country?: string | null; countryObservedOn?: string | null };
type Subscription = { id: string; account: Account; planCode: string; source: string; status: string; startedAt: string; periodEnd: string | null };
type Row = Account | Subscription;
type Page = { items: Row[]; nextCursor: string | null; total?: number | null };
type State = 'loading' | 'ready' | 'unavailable' | 'denied' | 'failed';

@Component({
  selector: 'iqra-admin-customers',
  imports: [CustomerPrivateDetails, AdminPagination],
  templateUrl: './customers.html',
})
export class AdminCustomers {
  readonly language = input.required<Language>();
  readonly subscriptions = input.required<boolean>();
  readonly dates = input<DateRange | null>(null);
  readonly initialState = input('');
  readonly initialLimitKey = input('');
  readonly initialThreshold = input(90);
  readonly filterVersion = input(0);
  readonly openSubscriptions = output<string>();
  readonly emailQuery = signal('');
  readonly showMoreFilters = signal(false);
  readonly emailMatches = signal<{id: string; maskedEmail: string | null}[]>([]);
  readonly emailMessage = signal('');
  readonly emailBusy = signal(false);
  readonly selectedAccount = signal<string | null>(null);
  readonly id = signal('');
  readonly searchText = signal('');
  readonly plan = signal('');
  readonly accountState = signal('');
  readonly source = signal('');
  readonly limitFilter = signal('');
  readonly threshold = signal(90);
  readonly usageLimits = ['books.up.bytesPerDay','books.down.bytesPerDay','books.down.bytesPer7Days','drive.unitsPerDay','sync.writes.perDay','sync.writes.perMinute','sync.checks.perMinute','books.restore.bytesPer30Days','calendar.callsPerDay'];
  readonly filters = signal({ id: '', plan: '', state: '', source: '', limitKey:'', threshold:90 });
  readonly error = signal(false);
  readonly state = signal<State>('loading');
  readonly data = signal<Page | null>(null);
  readonly number = signal(0);
  readonly pageSize = signal(10);
  readonly total = signal<number|null>(null);
  readonly cursors = signal<(string | null)[]>([null]);
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.abort());
    effect(() => {
      const version = this.filterVersion();
      if (version === 0) return;
      const state = this.initialState();
      const limitKey = this.initialLimitKey();
      const threshold = this.initialThreshold();
      untracked(() => {
        this.accountState.set(state);
        this.limitFilter.set(this.subscriptions() ? '' : limitKey);
        if (limitKey) this.showMoreFilters.set(true);
        this.threshold.set(threshold);
        this.filters.set({
          id: this.id().trim(),
          plan: this.plan().trim(),
          state,
          source: this.source(),
          limitKey: this.subscriptions() ? '' : limitKey,
          threshold,
        });
      });
    });
    effect(() => {
      this.dates();
      this.subscriptions();
      this.filters();
      untracked(() => {
        this.total.set(null); this.cursors.set([null]);
        void this.open(0);
      });
    });
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  limitLabel(key: string) { return labelFor(key, this.language()); }
  country(code: string | null | undefined) { return code ? new Intl.DisplayNames([this.language()], { type: 'region' }).of(code) ?? code : this.t('Country unknown', 'الدولة غير معروفة'); }
  account(row: Row): Account { return 'account' in row ? row.account : row; }
  subscription(row: Row): Subscription | null { return 'account' in row ? row : null; }

  async findEmail() {
    if (this.emailBusy()) return;
    this.emailBusy.set(true); this.emailMessage.set(''); this.emailMatches.set([]);
    try {
      const response = await fetch('/admin/customers/search', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ email: this.emailQuery().trim() }) });
      if (!response.ok) throw new Error();
      const matches = await response.json() as {id: string; maskedEmail: string | null}[];
      this.emailMatches.set(matches);
      if (!matches.length) this.emailMessage.set(this.t('No matching accounts.', 'لا توجد حسابات مطابقة.'));
    } catch { this.emailMessage.set(this.t('Search unavailable or permission required.', 'البحث غير متاح أو يتطلب صلاحية.')); }
    finally { this.emailQuery.set(''); this.emailBusy.set(false); }
  }

  readonly selectedRow = signal<Account | null>(null);
  selectAccount(row: Row) {
    const user = this.account(row);
    if (this.selectedAccount() === row.id) {
      this.selectedAccount.set(null);
      this.selectedRow.set(null);
    } else {
      this.selectedAccount.set(row.id);
      this.selectedRow.set(user);
    }
  }
  closeDetails() {
    this.selectedAccount.set(null);
    this.selectedRow.set(null);
  }
  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.selectedRow()) this.closeDetails();
  }
  exportCsv() {
    const items = this.data()?.items ?? [];
    if (!items.length) return;
    const header = ['account_id', 'masked_email', 'plan', 'state', 'country', 'joined_at'];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...items.map(row => {
        const u = this.account(row);
        return [u.id, u.maskedEmail ?? '', u.planCode, u.state, u.country ?? '', u.joinedAt.slice(0, 10)].map(esc).join(',');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'iqra-accounts-masked.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  hasActiveFilters(): boolean {
    const f = this.filters();
    return !!(f.id || f.plan || f.state || f.source || f.limitKey || this.searchText().trim());
  }

  submitSmartSearch() {
    const raw = this.searchText().trim();
    if (raw.includes('@')) {
      this.emailQuery.set(raw);
      void this.findEmail();
      return;
    }
    this.id.set(raw);
    this.apply();
  }

  selectMatch(id: string) {
    this.emailMatches.set([]);
    this.id.set(id);
    this.searchText.set(id);
    this.apply();
  }

  updateAccountState(accountId: string, nextState: string) {
    this.selectedRow.update(row => row && row.id === accountId ? { ...row, state: nextState } : row);
    this.data.update(page => {
      if (!page) return page;
      return {
        ...page,
        items: page.items.map(item => {
          if ('account' in item) {
            return item.account.id === accountId
              ? { ...item, account: { ...item.account, state: nextState } }
              : item;
          }
          return item.id === accountId ? { ...item, state: nextState } : item;
        }),
      };
    });
  }

  apply() {
    const id = this.id().trim();
    const plan = this.plan().trim();
    const invalid = (!!id && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))
      || (!!plan && !/^[a-z0-9_]{1,40}$/.test(plan)) || (!!this.limitFilter() && (!Number.isInteger(this.threshold()) || this.threshold()<1 || this.threshold()>100));
    this.error.set(invalid);
    if (!invalid) this.filters.set({ id, plan, state: this.accountState(), source: this.source(), limitKey:this.subscriptions()?'':this.limitFilter(), threshold:this.threshold() });
  }

  reset() { this.searchText.set(""); this.id.set(""); this.plan.set(""); this.accountState.set(""); this.source.set(""); this.limitFilter.set(""); this.threshold.set(90); this.emailQuery.set(""); this.emailMatches.set([]); this.emailMessage.set(""); this.apply(); }
  resize(size:number) { this.pageSize.set(size); this.total.set(null); this.cursors.set([null]); void this.open(0); }
  async open(index: number) {
    const cursors = this.cursors();
    if (index < 0 || (this.total()===null && index >= cursors.length) || (this.total()!==null && index>0 && index*this.pageSize()>=this.total()!)) return;
    this.selectedAccount.set(null);
    this.request?.abort();
    const request = new AbortController();
    this.request = request;
    this.number.set(index);
    this.state.set('loading');
    this.data.set(null);
    try {
      const query = new URLSearchParams({ limit: String(this.pageSize()), page: String(index+1) });
      const dates = this.dates();
      const filters = this.filters();
      if (dates) {
        query.set('from', dates.start);
        query.set('through', dates.end);
      }
      if (filters.id) query.set('accountId', filters.id);
      if (filters.plan) query.set('plan', filters.plan);
      if (filters.state) query.set('state', filters.state);
      if (this.subscriptions() && filters.source) query.set('source', filters.source);
      if (!this.subscriptions() && filters.limitKey) {query.set('limitKey',filters.limitKey);query.set('threshold',String(filters.threshold));}
      const cursor = cursors[index];
      if (this.total()===null && index===0) query.set('includeTotal','true');
      if (this.total()===null && cursor) { query.delete('page'); query.set('cursor',cursor); }
      const route = this.subscriptions() ? '/admin/customer-subscriptions' : '/admin/customers';
      const response = await fetch(route + '?' + query, {
        credentials: 'same-origin', cache: 'no-store', signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (!response.ok) {
        this.state.set(response.status === 404 ? 'unavailable' : [401, 403].includes(response.status) ? 'denied' : 'failed');
        return;
      }
      const data = await response.json() as Page;
      if (request.signal.aborted) return;
      if (typeof data.total==="number") this.total.set(data.total);
      this.cursors.set(data.nextCursor
        ? [...cursors.slice(0, index + 1), data.nextCursor, ...(cursors[index + 1] === data.nextCursor ? cursors.slice(index + 2) : [])]
        : cursors.slice(0, index + 1));
      this.data.set(data);
      this.state.set('ready');
    } catch {
      if (!request.signal.aborted) this.state.set('failed');
    }
  }
}
