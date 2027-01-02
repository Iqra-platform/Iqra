import { Component, DestroyRef, HostListener, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { CustomerPrivateDetails } from './customer-private-details';
import { labelFor, type Language } from './settings';

type Denial = { limitKey: string; window: string; deniedOperations: number; deniedAccounts: number };
type Threshold = {
  limitKey: string;
  threshold: number;
  observedAccounts: number;
  reachedAccounts: number;
  subscriberObserved: number;
  subscriberReached: number;
  freeObserved?: number;
  freeReached?: number;
};
type Snapshot = {
  from: string;
  through: string;
  generatedAt: string;
  coverage?: { daysWithSamples: number; requestedDays: number };
  metrics: {
    currentAccounts?: { total: number; subscribers: number };
    attention?: { uploadDenials: number };
    journalOps?: number;
    syncReadOperations?: number;
    checkpointRequests?: number;
    settledThresholds?: Threshold[];
    observedDenials: Denial[];
  };
};
type AccountRow = { id: string; joinedAt: string; planCode: string; state: string; maskedEmail: string | null; country?: string | null };

const DEFAULT_LIMIT_KEYS = [
  'books.up.bytesPerDay', 'books.down.bytesPerDay', 'books.down.bytesPer7Days', 'books.restore.bytesPer30Days',
  'drive.unitsPerDay', 'sync.writes.perDay', 'sync.writes.perMinute', 'sync.checks.perMinute',
  'readingSync.appendOpsPerDay', 'readingSync.appendOpsPerMinute', 'calendar.callsPerDay',
];

@Component({
  selector: 'iqra-admin-protection',
  imports: [CustomerPrivateDetails],
  templateUrl: './protection.html',
})
export class AdminProtection {
  readonly language = input.required<Language>();
  readonly initialTab = input<'accounts' | 'limits' | 'fit' | 'reach'>('accounts');
  readonly navigate = output<string>();

  readonly activeTab = signal<'accounts' | 'limits'>('accounts');
  readonly queueState = signal<'all' | 'throttled' | 'suspended' | 'blocked'>('all');
  readonly flaggedRows = signal<AccountRow[]>([]);
  readonly flaggedLoading = signal(false);
  readonly selectedRow = signal<AccountRow | null>(null);
  readonly selectedLimitKey = signal<string | null>(null);
  readonly selectedThreshold = signal(90);
  readonly snapshot = signal<Snapshot | null>(null);
  readonly snapshotState = signal<'loading' | 'ready' | 'empty' | 'unavailable' | 'denied' | 'limited'>('loading');
  readonly runningReport = signal(false);
  readonly stateCounts = signal<{ throttled: number | null; suspended: number | null; blocked: number | null }>({
    throttled: null, suspended: null, blocked: null,
  });

  private controller?: AbortController;

  readonly thresholds = computed(() => {
    const observed = [...new Set((this.snapshot()?.metrics.settledThresholds ?? []).map(row => row.threshold))].sort((a, b) => a - b);
    return observed.length ? observed : [25, 50, 75, 90, 100];
  });

  readonly activeThreshold = computed(() =>
    this.thresholds().includes(this.selectedThreshold()) ? this.selectedThreshold() : this.thresholds()[0],
  );

  readonly totalDenials = computed(() =>
    (this.snapshot()?.metrics.observedDenials ?? []).reduce((sum, row) => sum + row.deniedAccounts, 0),
  );

  readonly topDeniedLimit = computed<Denial | null>(() => {
    const denials = [...(this.snapshot()?.metrics.observedDenials ?? [])].sort((a, b) => b.deniedAccounts - a.deniedAccounts);
    return denials[0] ?? null;
  });

  readonly unifiedLimitRows = computed(() => {
    const report = this.snapshot();
    const threshold = this.activeThreshold();
    const settled = report?.metrics.settledThresholds ?? [];
    const denials = report?.metrics.observedDenials ?? [];
    const keys = [...new Set([
      ...DEFAULT_LIMIT_KEYS,
      ...settled.map(row => row.limitKey),
      ...denials.map(row => row.limitKey),
    ])];
    const orderIndex = (key: string) => {
      const idx = DEFAULT_LIMIT_KEYS.indexOf(key);
      return idx === -1 ? 999 : idx;
    };
    return keys.map(key => {
      const sample = settled.find(row => row.limitKey === key && row.threshold === threshold);
      const fitSample = settled.find(row => row.limitKey === key && row.threshold === 100)
        ?? settled.find(row => row.limitKey === key && row.threshold === 90);
      const denial = denials.find(row => row.limitKey === key);
      const observed = sample?.observedAccounts ?? 0;
      const reached = sample?.reachedAccounts ?? 0;
      const denied = denial?.deniedAccounts ?? (report ? 0 : null);
      const reachedPct = observed > 0 ? (reached / observed) * 100 : null;
      const subShare = reached > 0 && sample ? (sample.subscriberReached / reached) * 100 : null;
      const highPct = fitSample && fitSample.observedAccounts > 0
        ? (fitSample.reachedAccounts / fitSample.observedAccounts) * 100
        : null;
      // Fit always evaluates denials and high-threshold saturation (90-100%) so low threshold inspection never distorts it.
      const status: 'strict' | 'watch' | 'ok' | 'none' = !report
        ? 'none'
        : (denied ?? 0) > 0 || (highPct ?? 0) >= 15
          ? 'strict'
          : (highPct ?? 0) >= 5
            ? 'watch'
            : 'ok';
      return { key, threshold, observed: report ? observed : null, reached: report ? reached : null, reachedPct, subShare, denied, status };
    }).sort((a, b) => (b.denied ?? -1) - (a.denied ?? -1) || orderIndex(a.key) - orderIndex(b.key) || a.key.localeCompare(b.key));
  });

  readonly detailRows = computed(() => {
    const key = this.selectedLimitKey();
    if (!key) return [];
    return (this.snapshot()?.metrics.settledThresholds ?? [])
      .filter(row => row.limitKey === key)
      .sort((a, b) => a.threshold - b.threshold);
  });

  readonly detailDenial = computed(() => {
    const key = this.selectedLimitKey();
    if (!key) return null;
    return (this.snapshot()?.metrics.observedDenials ?? []).find(row => row.limitKey === key) ?? null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    effect(() => {
      const tab = this.initialTab();
      untracked(() => this.activeTab.set(tab === 'accounts' ? 'accounts' : 'limits'));
    });
    void this.loadSnapshot(false);
    void this.loadStateCounts();
    void this.loadFlagged('all');
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.selectedLimitKey()) this.selectedLimitKey.set(null);
    else if (this.selectedRow()) this.selectedRow.set(null);
  }

  t(en: string, ar: string) { return this.language() === 'ar' ? ar : en; }
  num(value: number | null | undefined) { return value == null ? '—' : new Intl.NumberFormat(this.language()).format(value); }
  label(key: string) { return labelFor(key, this.language()); }
  pct(value: number | null) { return value == null ? '—' : `${value.toFixed(1)}%`; }
  barWidth(value: number | null) { return value == null || value <= 0 ? 0 : Math.min(100, Math.max(4, Math.round(value))); }
  fitLabel(status: 'strict' | 'watch' | 'ok' | 'none') {
    if (status === 'strict') return this.t('Too strict', 'ضيق');
    if (status === 'watch') return this.t('Needs watch', 'يحتاج متابعة');
    if (status === 'ok') return this.t('Healthy', 'ملائم');
    return '—';
  }
  country(code: string | null | undefined) { return code ? new Intl.DisplayNames([this.language()], { type: 'region' }).of(code) ?? code : this.t('Country unknown', 'الدولة غير معروفة'); }

  selectQueueState(state: 'all' | 'throttled' | 'suspended' | 'blocked') {
    const next = state !== 'all' && this.queueState() === state ? 'all' : state;
    this.queueState.set(next);
    this.activeTab.set('accounts');
    void this.loadFlagged(next);
  }

  openInReaders(opts: { state?: string; limitKey?: string; threshold?: number }) {
    if (opts.state) this.navigate.emit('readers-state:' + opts.state);
    else if (opts.limitKey) this.navigate.emit(`readers-limit:${opts.limitKey}:${opts.threshold ?? 90}`);
    else this.navigate.emit('customers');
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

  async loadSnapshot(refresh: boolean) {
    this.controller?.abort();
    const request = new AbortController();
    this.controller = request;
    if (refresh) this.runningReport.set(true);
    else this.snapshotState.set('loading');
    try {
      const today = new Date().toISOString().slice(0, 10);
      const from = refresh ? new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10) : '0001-01-01';
      const params = new URLSearchParams({ from, through: today });
      const response = await fetch('/admin/reports/usage?' + params, {
        method: refresh ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (response.status === 204) { this.snapshot.set(null); this.snapshotState.set('empty'); return; }
      if (response.status === 401 || response.status === 403) { this.snapshotState.set('denied'); return; }
      if (response.status === 429) { this.snapshotState.set('limited'); return; }
      if (!response.ok) { this.snapshotState.set('unavailable'); return; }
      this.snapshot.set(await response.json() as Snapshot);
      this.snapshotState.set('ready');
    } catch {
      if (!request.signal.aborted) this.snapshotState.set('unavailable');
    } finally {
      this.runningReport.set(false);
    }
  }
}
