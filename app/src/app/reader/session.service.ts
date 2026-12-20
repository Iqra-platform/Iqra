import { Injectable, inject } from '@angular/core';
import { CLOCK } from '../core/clock';
import { DB, type IqraDb } from '../core/db';
import { newId } from '../core/ids';
import type { Book, ReadingSession } from '../core/models';
import { Repo } from '../core/repo';
import { SessionTracker, type SessionSnapshot } from './session-tracker';

const CHECKPOINT_MS = 30_000;
const FIRST_WRITE_MS = 1_000;
const STARTED_AFTER_PAGES = 3;

export interface CompletedReading {
  title: string;
  format: Book['format'];
  activeMs: number;
  readCount: number;
}

export interface ReaderSessionHandle {
  activity(): void;
  pageChanged(page: number): void;
  end(): Promise<void>;
}

/** One continuous run of reading: one tracker, one ReadingSession record. */
class Run {
  readonly id = newId();
  readonly tracker: SessionTracker;
  private written: { activeMs: number; pages: number } | undefined;
  private chain: Promise<void> = Promise.resolve();
  private checkedPages = 0;
  private started = false;

  constructor(
    private readonly bookId: string,
    now: number,
    page: number,
    private readonly db: IqraDb,
    private readonly repo: Repo,
    private readonly countPages: boolean,
  ) {
    this.tracker = new SessionTracker(now, page);
  }

  /** Writes the record (queued after earlier writes). `final` also writes short sessions. */
  write(snap: SessionSnapshot, final: boolean): Promise<void> {
    const next = this.chain.then(() => this.persist(snap, final));
    this.chain = next.catch((err) => console.warn('Could not save the reading session', err));
    return this.chain;
  }

  private async persist(snap: SessionSnapshot, final: boolean): Promise<void> {
    if (!this.countPages) snap = { ...snap, pagesRead: [] };
    if (snap.activeMs <= 0 && snap.pagesRead.length === 0) return;
    if (!final && snap.activeMs < FIRST_WRITE_MS) return;
    if (this.written?.activeMs === snap.activeMs && this.written.pages === snap.pagesRead.length && !final) return;
    await this.repo.put<ReadingSession>('sessions', { id: this.id, bookId: this.bookId, ...snap });
    if (snap.pagesRead.length > this.checkedPages) {
      await this.markStarted(snap);
      this.checkedPages = snap.pagesRead.length;
    }
    // Only a fully successful write counts as written, so a failed put or start update is retried.
    this.written = { activeMs: snap.activeMs, pages: snap.pagesRead.length };
  }

  /** First day with at least 3 distinct pages read: sets startedAt and moves to-read to reading. */
  private async markStarted(snap: SessionSnapshot): Promise<void> {
    if (this.started) return;
    const sessions = (await this.db.sessions.where('bookId').equals(this.bookId).toArray()).filter((s) => !s.deleted);
    const pages = new Set<number>(snap.pagesRead);
    for (const s of sessions) for (const p of s.pagesRead) pages.add(p);
    if (pages.size < STARTED_AFTER_PAGES) return;
    const day = new Date(snap.startedAt);
    const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    await this.repo.update<Book>('books', this.bookId, (book) => {
      this.started = true;
      if (book.startedAt !== undefined) return null;
      return { startedAt, status: book.status === 'to-read' ? 'reading' : book.status };
    }, { syncClass: 'readingState' });
  }
}

/** Turns reader activity into ReadingSession records, with periodic checkpoints so a crash keeps the time so far. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly clock = inject(CLOCK);

  private completion?: Promise<CompletedReading | undefined>;

  takeCompletion(): Promise<CompletedReading | undefined> | undefined {
    const result = this.completion;
    this.completion = undefined;
    return result;
  }

  start(book: Book, page: number): ReaderSessionHandle {
    let current = page;
    let run: Run | undefined;
    let paused = document.visibilityState === 'hidden';
    let ended: Promise<void> | undefined;
    let writes = Promise.resolve();
    let activeMs = 0;
    const read = new Set<number>();

    const begin = () => {
      run = new Run(book.id, this.clock.now(), current, this.db, this.repo, book.format !== 'epub');
    };
    const finishRun = () => {
      const r = run;
      run = undefined;
      if (r) {
        const snapshot = r.tracker.end(this.clock.now());
        activeMs += snapshot.activeMs;
        for (const unit of snapshot.pagesRead) read.add(unit);
        writes = Promise.all([writes, r.write(snapshot, true)]).then(() => undefined);
      }
      return writes;
    };
    const checkpoint = () => {
      if (!run) return;
      const now = this.clock.now();
      if (run.tracker.tick(now).ended) void finishRun();
      else void run.write(run.tracker.snapshot(now), false);
    };
    const pause = () => {
      if (paused || ended) return;
      paused = true;
      run?.tracker.pause(this.clock.now());
      checkpoint();
    };
    const resume = () => {
      if (!paused || ended || document.visibilityState === 'hidden') return;
      paused = false;
      if (run) {
        const now = this.clock.now();
        run.tracker.resume(now);
        run.tracker.pageChanged(now, current);
      } else begin();
    };
    const visibilityChanged = () => {
      if (document.visibilityState === 'hidden') pause();
      else resume();
    };

    if (!paused) begin();
    const timer = setInterval(() => { if (!paused) checkpoint(); }, CHECKPOINT_MS);
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);

    const ensure = (): Run | undefined => {
      if (ended || paused || document.visibilityState === 'hidden') return undefined;
      if (!run) begin();
      return run;
    };

    return {
      activity: () => ensure()?.tracker.activity(this.clock.now()),
      pageChanged: (p) => {
        current = p;
        ensure()?.tracker.pageChanged(this.clock.now(), p);
      },
      end: () => {
        if (ended) return ended;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', visibilityChanged);
        window.removeEventListener('pagehide', pause);
        window.removeEventListener('pageshow', resume);
        this.completion = finishRun().then(() => activeMs >= FIRST_WRITE_MS || read.size
          ? { title: book.title, format: book.format, activeMs, readCount: read.size }
          : undefined);
        ended = this.completion.then(() => undefined);
        return ended;
      },
    };
  }
}
