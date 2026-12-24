import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { Repo } from '../core/repo';
import { DEBUG_TOOLS } from './debug-flag';

export type DevActionKey =
  | 'highlights'
  | 'notes'
  | 'bookmarks'
  | 'positions'
  | 'readMarks'
  | 'reviews'
  | 'sessions'
  | 'booksImported'
  | 'booksUploaded'
  | 'booksDownloaded'
  | 'uploadBytes'
  | 'downloadBytes';

export type DevActionDeltas = Partial<Record<DevActionKey, number>>;

type TransferSink = (kind: 'upload' | 'download', bytes: number, item?: 'book' | 'cover') => void;
let transferSink: TransferSink | null = null;

/** Dev-only hook called by GatewayDrive without adding DI overhead to production or unit tests. */
export function recordDevBookTransfer(kind: 'upload' | 'download', bytes: number, item: 'book' | 'cover' = 'book'): void {
  if (!DEBUG_TOOLS || !transferSink || !Number.isFinite(bytes) || bytes < 0) return;
  transferSink(kind, Math.trunc(bytes), item);
}

const FLUSH_INTERVAL_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class DevMetricsService {
  private readonly session = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly repo = inject(Repo);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pending: DevActionDeltas = {};
  private readonly seenBookIds = new Set<string>();
  private flushing = false;
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    if (!DEBUG_TOOLS || !this.session) return;

    transferSink = (kind, bytes, item) => {
      if (kind === 'upload') {
        if (item !== 'cover') this.bump('booksUploaded', 1);
        this.bump('uploadBytes', bytes);
      } else {
        this.bump('booksDownloaded', 1);
        this.bump('downloadBytes', bytes);
      }
    };

    this.repo.changes$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ table, rec }) => {
        if (rec.deleted) return;
        if (table === 'books') {
          if (!this.seenBookIds.has(rec.id)) {
            this.seenBookIds.add(rec.id);
            this.bump('booksImported', 1);
          }
          return;
        }
        if (table === 'annotations') {
          const kind = rec['type'];
          if (kind === 'highlight' || kind === 'area') this.bump('highlights', 1);
          else if (kind === 'bookmark') this.bump('bookmarks', 1);
          else this.bump('notes', 1);
          return;
        }
        if (table === 'positions') this.bump('positions', 1);
        else if (table === 'readMarks') this.bump('readMarks', 1);
        else if (table === 'review') this.bump('reviews', 1);
        else if (table === 'sessions') this.bump('sessions', 1);
      });

    this.timer = setInterval(() => void this.flush(), FLUSH_INTERVAL_MS);
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void this.flush();
    };
    const onPageHide = () => void this.flush();
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);

    this.destroyRef.onDestroy(() => {
      transferSink = null;
      if (this.timer) clearInterval(this.timer);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
    });
  }

  private bump(key: DevActionKey, delta: number): void {
    if (!delta || delta <= 0) return;
    this.pending[key] = (this.pending[key] ?? 0) + Math.trunc(delta);
  }

  private async flush(): Promise<void> {
    if (!DEBUG_TOOLS || !this.session || this.flushing || !this.session.accountId()) return;
    const keys = Object.keys(this.pending) as DevActionKey[];
    if (!keys.length) return;

    const batch: DevActionDeltas = {};
    for (const key of keys) {
      const val = this.pending[key] ?? 0;
      if (val > 0) batch[key] = val;
      delete this.pending[key];
    }
    if (!Object.keys(batch).length) return;

    this.flushing = true;
    try {
      const response = await this.session.request('/v1/dev/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actions: batch }),
      });
      if (!response.ok && response.status !== 404) {
        this.restore(batch);
      }
    } catch {
      this.restore(batch);
    } finally {
      this.flushing = false;
    }
  }

  private restore(batch: DevActionDeltas): void {
    for (const [key, val] of Object.entries(batch) as [DevActionKey, number][]) {
      const current = this.pending[key] ?? 0;
      this.pending[key] = Math.min(key.endsWith('Bytes') ? 50_000_000_000 : 100_000, current + val);
    }
  }
}
