import { Component, DestroyRef, HostListener, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { CustomerPrivateDetails } from './customer-private-details';
import { AdminUsageReport } from './usage-report';
import { cairoToday, presetRange } from './report-dates';
import { labelFor, type Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type Threshold = { limitKey: string; threshold: number; observedAccounts: number; reachedAccounts: number; subscriberObserved: number; subscriberReached: number };
type Snapshot = {
  from: string;
  through: string;
  generatedAt: string;
  metrics: {
    currentAccounts?: { total: number; subscribers: number };
    attention?: { uploadDenials: number };
    settledThresholds?: Threshold[];
    observedDenials: Denial[];
  };
};
type AccountRow = { id: string; joinedAt: string; planCode: string; state: string; maskedEmail: string | null; country?: string | null };

@Component({
  selector: 'iqra-admin-protection',
  imports: [CustomerPrivateDetails, AdminUsageReport],
  templateUrl: './protection.html',
})
export class AdminProtection {
  readonly language = input.required<Language>();
  readonly initialTab = input<'accounts' | 'fit' | 'reach'>('accounts');
  readonly navigate = output<string>();

  readonly activeTab = signal<'accounts' | 'fit' | 'reach'>('accounts');
  readonly queueState = signal<'all' | 'throttled' | 'suspended' | 'blocked'>('all');
  readonly flaggedRows = signal<AccountRow[]>([]);
  readonly flaggedLoading = signal(false);
  readonly selectedRow = signal<AccountRow | null>(null);
  readonly snapshot = signal<Snapshot | null>(null);
  readonly snapshotState = signal<'loading' | 'ready' | 'empty' | 'unavailable'>('loading');
  readonly stateCounts = signal<{ throttled: number | null; suspended: number | null; blocked: number | null }>({
    throttled: null, suspended: null, blocked: null,
  });

  readonly today = cairoToday();
  readonly monthRange = presetRange('month', this.today);

  private controller?: AbortController;

  readonly totalDenials = computed(() =>
    (this.snapshot()?.metrics.observedDenials ?? []).reduce((sum, row) => sum + row.deniedAccounts, 0),
  );

  readonly topDeniedLimit = computed<Denial | null>(() => {
    const denials = [...(this.snapshot()?.metrics.observedDenials ?? [])].sort((a, b) => b.deniedAccounts - a.deniedAccounts);
    return denials[0] ?? null;
  });

  readonly limitFitRows = computed(() => {
    const report = this.snapshot();
    if (!report) return [];
    const keys = [...new Set([
      ...(report.metrics.settledThresholds ?? []).map(row => row.limitKey),
      ...(report.metrics.observedDenials ?? []).map(row => row.limitKey),
    ])];
    return keys.map(key => {
      const at100 = (report.metrics.settledThresholds ?? []).find(row => row.limitKey === key && row.threshold === 100)
        ?? (report.metrics.settledThresholds ?? []).find(row => row.limitKey === key && row.threshold === 90);
      const denial = (report.metrics.observedDenials ?? []).find(row => row.limitKey === key);
      const observed = at100?.observedAccounts ?? 0;
      const reached = at100?.reachedAccounts ?? 0;
      const denied = denial?.deniedAccounts ?? 0;
      const reachedPct = observed > 0 ? (reached / observed) * 100 : null;
      const subShare = reached > 0 && at100 ? (at100.subscriberReached / reached) * 100 : null;
      return { key, threshold: at100?.threshold ?? 100, observed, reached, reachedPct, subShare, denied };
    }).sort((a, b) => b.denied - a.denied || b.reached - a.reached);
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    effect(() => {
      const tab = this.initialTab();
      untracked(() => this.activeTab.set(tab));
    });
    void this.loadSnapshot();
    void this.loadStateCounts();
    void this.loadFlagged('all');
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.selectedRow()) this.selectedRow.set(null);
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(value: number | null | undefined) { return value == null ? '—' : new Intl.NumberFormat(this.language()).format(value); }
  label(key: string) { return labelFor(key, this.language()); }
  pct(value: number | null) { return value == null ? '—' : `${value.toFixed(1)}%`; }
  country(code: string | null | undefined) { return code ? new Intl.DisplayNames([this.language()], { type: 'region' }).of(code) ?? code : this.t('Country unknown', 'الدولة غير معروفة'); }

  selectQueueState(state: 'all' | 'throttled' | 'suspended' | 'blocked') {
    this.queueState.set(state);
    this.activeTab.set('accounts');
    void this.loadFlagged(state);
  }

  openInReaders(opts: { state?: string; limitKey?: string; threshold?: number }) {
    if (opts.state) this.navigate.emit('readers-state:' + opts.state);
    else if (opts.limitKey) this.navigate.emit(`readers-limit:${opts.limitKey}:${opts.threshold ?? 90}`);
    else this.navigate.emit('customers');
  }

  onReachNavigate(dest: string) {
    if (dest.startsWith('limit:')) this.openInReaders({ limitKey: dest.slice(6), threshold: 90 });
    else this.navigate.emit(dest);
  }

  updateAccountState(accountId: string, nextState: string) {
    this.selectedRow.update(r => r && r.id === accountId ? { ...r, state: nextState } : r);
    this.flaggedRows.update(list => list.map(r => r.id === accountId ? { ...r, state: nextState } : r));
    void this.loadStateCounts();
  }

  async loadStateCounts() {
    const fetchCount = async (state: 'throttled' | 'suspended' | 'blocked'): Promise<number | null> => {
      try {
        const res = await fetch(`/admin/customers?state=${state}&limit=1&page=1&includeTotal=true`, {
          credentials: 'same-origin', cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = await res.json() as { total?: number | null };
        return typeof data.total === 'number' ? data.total : null;
      } catch {
        return null;
      }
    };
    const [throttled, suspended, blocked] = await Promise.all([
      fetchCount('throttled'),
      fetchCount('suspended'),
      fetchCount('blocked'),
    ]);
    this.stateCounts.set({ throttled, suspended, blocked });
  }

  async loadFlagged(state: 'all' | 'throttled' | 'suspended' | 'blocked') {
    this.flaggedLoading.set(true);
    try {
      const states = state === 'all' ? ['throttled', 'suspended', 'blocked'] : [state];
      const results = await Promise.all(states.map(async s => {
        const res = await fetch(`/admin/customers?state=${s}&limit=15&page=1`, {
          credentials: 'same-origin', cache: 'no-store',
        });
        if (!res.ok) return [] as AccountRow[];
        const data = await res.json() as { items?: AccountRow[] };
        return data.items ?? [];
      }));
      this.flaggedRows.set(results.flat());
    } catch {
      this.flaggedRows.set([]);
    } finally {
      this.flaggedLoading.set(false);
    }
  }

  async loadSnapshot() {
    this.controller?.abort();
    const request = new AbortController();
    this.controller = request;
    this.snapshotState.set('loading');
    try {
      const params = new URLSearchParams({ from: '0001-01-01', through: new Date().toISOString().slice(0, 10) });
      const response = await fetch('/admin/reports/usage?' + params, {
        credentials: 'same-origin', cache: 'no-store', signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (response.status === 204) { this.snapshot.set(null); this.snapshotState.set('empty'); return; }
      if (!response.ok) { this.snapshot.set(null); this.snapshotState.set('unavailable'); return; }
      this.snapshot.set(await response.json() as Snapshot);
      this.snapshotState.set('ready');
    } catch {
      if (!request.signal.aborted) { this.snapshot.set(null); this.snapshotState.set('unavailable'); }
    }
  }
}
