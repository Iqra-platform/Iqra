import { diag, errorText } from '../debug/diag-log';
import { LiveSyncState } from './live-sync-state';
import { networkReason, operationFailed, operationSucceeded } from '../analytics/events';
import { Injectable, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import Dexie from 'dexie';
import type { Subscription } from 'rxjs';
import { AuthApi } from '../auth/auth.service';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { CLOCK } from '../core/clock';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { RemoteConfig } from '../core/remote-config';
import { withTimeout } from '../core/timeout';
import { DB, SyncState } from '../core/db';
import type { Annotation, Book, ID, Position, ReadMark, ReadingImport, ReadingSession, SyncRecord, TableName } from '../core/models';
import { Repo } from '../core/repo';
import { UploadQueue } from '../books/upload-queue';
import { COPY } from '../ui/copy';
import { DRIVE_ADAPTER, DriveAuthError, DriveConflictError, DriveTimeoutError, DriveTransientError, isCasDrive, type CasDriveAdapter, type DriveFileInfo, type DriveShardWrite, type DriveShardWriteResult } from './drive-adapter';

/** Stop firing further shard requests in the current pass when the server rejects auth, rate-limits, times out, or is busy. */
function isPassAbortError(error: unknown): boolean {
  return error instanceof DriveAuthError
    || (error instanceof DriveTransientError && !(error instanceof DriveConflictError))
    || error instanceof DriveTimeoutError;
}
import { syncErrorMessage } from './sync-error';
import { duplicateBooks, mergeTable, pruneTombstones, wins } from './merge';
import { SCHEMA_VERSION, ShardDoc, shardFor } from './shards';
import { EventWindow, ShardDeadlines, autoAllowance, retryDelayMs, syncClassOf, timingFor, type SyncClass } from './sync-policy';

/**
 * `pending`: changes are saved on this device and wait for their class's sync time. `held`: the remote kill switch has
 * paused sync; local saving continues.
 */
export type SyncStatus = 'synced' | 'pending' | 'saving' | 'offline' | 'paused' | 'held' | 'error';

export interface SyncOptions {
  /**
   * Push every dirty shard now, whatever its class timer says (manual sync, leaving the reader, hiding the app,
   * sign-out). False for polls and timers: only due shards are pushed, and the automatic pass budget applies.
   * Default true.
   */
  flush?: boolean;
}

type ShardTables = ShardDoc['tables'];

const TABLES: TableName[] = [
  'books',
  'categories',
  'upNext',
  'goals',
  'settings',
  'annotations',
  'positions',
  'readMarks',
  'sessions',
  'readingImports',
  'review',
];
/** Drive files in appDataFolder that are sync shards. Covers and anything else are ignored. */
const SHARD_NAME = /^(?:(?:epub-)?(?:library|positions|review|book-.+|sessions-\d{4}-\d{2})|reading-imports)\.json$/;
/** A deleted book's local files are removed once its tombstone is this old. */
const LOCAL_SWEEP_MS = 15_000;
/** A run still going after this long is abandoned, so a stalled call cannot block later syncs. */
const RUN_TIMEOUT_MS = 2 * 60_000;
/** How long resume() waits for a silent token renewal before syncing with whatever token there is (none: it pauses). */
const SILENT_WAIT_MS = 20_000;

interface PullResult {
  errors: string[];
  /** Extra copies of duplicated shards, keyed by shard name. */
  extras: Map<string, DriveFileInfo[]>;
  /** The Drive file each shard is written to: the oldest copy. */
  primaryIds: Map<string, string>;
  /** Exact revisions of Gateway shards whose remote content has been merged. */
  casBases: Map<string, number>;
}

interface PreparedCasWrite {
  write: DriveShardWrite;
  dirtyVersion: number;
  requiresMergeRead: boolean;
}

function groupByName(listing: DriveFileInfo[]): Map<string, DriveFileInfo[]> {
  const groups = new Map<string, DriveFileInfo[]>();
  for (const file of listing) {
    const group = groups.get(file.name);
    if (group) group.push(file);
    else groups.set(file.name, [file]);
  }
  return groups;
}

function oldestFirst(files: DriveFileInfo[]): DriveFileInfo[] {
  return [...files].sort((x, y) => x.modifiedTime.localeCompare(y.modifiedTime) || x.id.localeCompare(y.id));
}

/** Parses a shard file. Null when it is not JSON, or it was written by a newer schema. */
function parseShardDoc(text: string): ShardDoc | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof json !== 'object' || json === null) return null;
  const doc = json as Partial<ShardDoc>;
  if (typeof doc.schemaVersion !== 'number' || doc.schemaVersion > SCHEMA_VERSION) return null;
  if (typeof doc.tables !== 'object' || doc.tables === null || Array.isArray(doc.tables)) return null;
  return { schemaVersion: SCHEMA_VERSION, tables: doc.tables };
}

/**
 * Keeps local records and the Drive appDataFolder in step (spec section 8).
 * Local writes arrive through Repo.changes$; each pass pulls changed files, removes duplicate
 * books, then pushes the dirty shards. Gateway acknowledgements clear only the dirty version uploaded;
 * direct Drive retains its original read/merge and restore-on-failure flow.
 */
@Injectable({ providedIn: 'root' })
export class SyncEngine implements OnDestroy {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly auth = inject(AuthApi);
  private readonly gatewaySession = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly clock = inject(CLOCK);
  private readonly uploads = inject(UploadQueue);
  private readonly config = inject(RemoteConfig);
  private readonly live = inject(LiveSyncState);
  private readonly deadlines = new ShardDeadlines();
  private readonly autoPasses = new EventWindow(
    () => getDevicePref<number[]>('syncAutoPasses', []),
    (times) => setDevicePref('syncAutoPasses', times),
  );

  private readonly statusSignal = signal<SyncStatus>('paused');
  private readonly lastSyncedSignal = signal<number | null>(null);
  private readonly lastErrorSignal = signal<string | null>(null);
  readonly status = computed<SyncStatus>(() => this.gatewaySession?.revokedSession?.() ? 'paused' : this.statusSignal());
  readonly lastSyncedAt = this.lastSyncedSignal.asReadonly();
  readonly lastError = this.lastErrorSignal.asReadonly();
  /** Whether the last finished pass pulled or pushed anything. The scheduler's poll backs off after idle passes. */
  lastPassChanged = false;

  get usesGateway(): boolean {
    return isCasDrive(this.drive);
  }

  /** Called after a pass that dropped duplicate books, so the app can clean up local copies. */
  onAfterPull: ((dropped: { keep: ID; drop: ID }[]) => Promise<void>) | null = null;

  private inFlight: Promise<void> | null = null;
  private livePull: Promise<void> | null = null;
  private inFlightFlush = false;
  /** A flush asked for while a non-flush pass runs: it starts when that pass ends. */
  private followUp: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryAttempt = 0;
  /** Changes on each run and on each abandoned run, so a stale run stops reporting. */
  private runId = 0;
  private started = false;
  private changesSub: Subscription | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set while a pass runs when it pulls or pushes something; copied to `lastPassChanged` when the pass ends. */
  private changed = false;

  constructor() {
    effect(() => {
      const live = this.live.mode() === 'live';
      untracked(() => { this.deadlines.retime(live); this.armDue(); });
    });
  }

  /**
   * Subscribes to local changes: each marks its shard dirty and arms a pass at its class's due time. When else to sync (start,
   * visibility, online, polling, leaving the reader) is the SyncScheduler's decision. Calling it again does nothing.
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.changesSub = this.repo.changes$.subscribe(({ table, rec, syncClass }) => this.onLocalChange(table, rec, syncClass));
  }

  private hasSyncAuth(): boolean {
    return this.gatewaySession ? this.gatewaySession.accountId() !== null : this.auth.token() !== null;
  }

  /**
   * Tries a silent token renewal when the token has expired, then syncs. The state flips to
   * expired only inside token(), so the expiry check must run here, not read state() alone.
   */
  async resume(options: SyncOptions = {}): Promise<void> {
    if (!this.gatewaySession && this.auth.state() !== 'signed-out' && this.auth.token() === null) {
      // A renewal that GIS never answers must not hold every caller: the poll re-arms only after resume() ends.
      await withTimeout(this.auth.trySilent(), SILENT_WAIT_MS).catch(() => false);
    }
    await this.syncNow(options);
  }

  /**
   * A flush event (hiding the app, leaving Review): pushes everything waiting, but only when something is waiting, so a
   * flush with nothing to send costs no Drive request.
   */
  async flushPending(): Promise<void> {
    if (!this.started) return;
    if (!(await this.db.syncState.filter((s) => s.dirty && !s.error).first())) return;
    await this.syncNow({ flush: true });
  }

  /** Runs one pass. Concurrent calls share the running pass; a flush asked during a non-flush pass runs right after it. */
  syncNow(options: SyncOptions = {}): Promise<void> {
    const flush = options.flush ?? true;
    if (this.inFlight) {
      if (!flush || this.inFlightFlush) return this.inFlight;
      this.followUp ??= this.inFlight.then(() => {
        this.followUp = null;
        return this.syncNow({ flush: true });
      });
      return this.followUp;
    }
    this.inFlightFlush = flush;
    this.inFlight = this.runWithWatchdog(flush).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** An invalidation arriving during a pass must reconcile after its current listing, coalescing concurrent hints. */
  pullAfterCurrentPass(): Promise<void> {
    this.livePull ??= (this.inFlight ?? Promise.resolve()).then(() => {
      this.livePull = null;
      if (this.live.mode() !== 'solo' && document.visibilityState === 'visible') return this.syncNow({ flush: false });
      return undefined;
    });
    return this.livePull;
  }

  /** Resolves when the run ends, or after RUN_TIMEOUT_MS with status error. */
  private runWithWatchdog(flush: boolean): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reportedFailure = false;
    const fail = (reason?: Parameters<typeof operationFailed>[1]) => {
      if (reportedFailure) return;
      reportedFailure = true;
      operationFailed(flush ? 'sync_manual' : 'sync_auto', reason);
    };
    const expired = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        this.runId += 1;
        fail('timeout');
        this.setError(COPY.sync.timedOut);
        resolve();
      }, RUN_TIMEOUT_MS);
    });
    return Promise.race([this.run(fail, flush), expired]).finally(() => clearTimeout(timer));
  }

  ngOnDestroy(): void {
    this.changesSub?.unsubscribe();
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    this.started = false;
  }

  private onLocalChange(table: TableName, rec: SyncRecord, syncClass?: SyncClass): void {
    const shard = shardFor(table, rec);
    const cls = syncClass ?? syncClassOf(table);
    const timing = timingFor(cls, table, rec, key => this.config.num(key));
    const liveTiming = timingFor(cls, table, rec, key => this.config.num(key), true);
    this.deadlines.note(shard, cls, timing, this.clock.now(), liveTiming, this.live.mode() === 'live');
    this.statusSignal.set(this.idleStatus());
    // The change event fires inside the caller's Dexie transaction; marking runs in its own.
    Dexie.ignoreTransaction(() => this.patchState(shard, { dirty: true })).catch((error: unknown) => this.handleFailure(error));
    this.armDue();
  }

  /** What to show while changes wait: offline, signed out, held by the kill switch, or waiting for their sync time. */
  private idleStatus(): SyncStatus {
    if (!navigator.onLine) return 'offline';
    if (!this.hasSyncAuth()) return 'paused';
    if (!this.config.flag('sync.enabled')) return 'held';
    return 'pending';
  }

  /** Arms one timer for the earliest due shard, replacing any timer already armed. */
  private armDue(at = this.deadlines.earliest()): void {
    clearTimeout(this.debounceTimer);
    if (at === undefined || !this.started) return;
    const delay = Math.max(0, at - this.clock.now());
    this.debounceTimer = setTimeout(() => void this.syncNow({ flush: false }), delay);
  }

  /** A failed pass retries with exponential backoff and jitter (sync.retry.*). */
  private armRetry(): void {
    clearTimeout(this.retryTimer);
    if (!this.started || !navigator.onLine) return;
    const delay = retryDelayMs(this.retryAttempt, (key) => this.config.num(key));
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => void this.syncNow({ flush: false }), delay);
  }

  private async run(fail: (reason?: Parameters<typeof operationFailed>[1]) => void, flush: boolean): Promise<void> {
    if (!navigator.onLine) {
      diag('sync', 'skipped: offline');
      this.statusSignal.set('offline');
      return;
    }
    if (!this.hasSyncAuth()) {
      diag('sync', 'skipped: no token', {
        auth: this.auth.state(),
        gateway: this.gatewaySession ? (this.gatewaySession.accountId() ? 'connected' : 'disconnected') : 'none',
      });
      this.statusSignal.set('paused');
      return;
    }
    if (!this.config.flag('sync.enabled')) {
      diag('sync', 'skipped: held by remote config');
      this.statusSignal.set('held');
      return;
    }
    const now = this.clock.now();
    const solo = this.live.mode() === 'solo';
    if (!flush && solo) {
      // Polls and timers keep to the automatic budget; a flush is never refused, but it counts.
      const allowance = autoAllowance(this.autoPasses, now, (key) => this.config.num(key));
      if (!allowance.allowed) {
        diag('sync', 'skipped: automatic budget used');
        this.armDue(Math.max(allowance.at, this.deadlines.earliest() ?? allowance.at));
        return;
      }
    }
    if (solo || flush) this.autoPasses.record(now);
    clearTimeout(this.retryTimer);
    const id = ++this.runId;
    const account = this.gatewaySession?.accountId();
    const current = (): boolean => id === this.runId && account === this.gatewaySession?.accountId();
    let authStopped = false;
    this.changed = false;
    try {
      if (await this.db.syncState.filter((s) => s.dirty).first()) this.statusSignal.set('saving');
      await this.runDueDeletes();
      diag('sync', 'pass start', { run: id, flush });
      const listing = await this.drive.listAppData();
      diag('sync', 'listed Drive', { files: listing.length, shards: listing.filter((f) => SHARD_NAME.test(f.name)).length });
      await this.ensurePositionShards();
      const pulled = await this.pull(listing);
      if (!current()) return;
      await this.removeDuplicateBooks();
      if (!current()) return;
      const errors = [...pulled.errors, ...(await this.push(pulled, flush, current))];
      await this.deleteMergedExtras(pulled.extras);
      if (!current()) return;
      await this.sweepLocalFiles();
      if (!current()) return;
      if (errors.length > 0) {
        diag('sync', 'pass failed', { run: id, errors: errors.length, first: errors[0] });
        fail();
        this.setError(errors[0]);
        this.armRetry();
        return;
      }
      this.retryAttempt = 0;
      this.lastErrorSignal.set(null);
      this.lastSyncedSignal.set(this.clock.now());
      this.lastPassChanged = this.changed;
      // Shards not yet due, or changed during the run, wait for their time.
      if (await this.db.syncState.filter((s) => s.dirty && !s.error).first()) {
        this.statusSignal.set('pending');
        this.armDue();
        return;
      }
      this.statusSignal.set('synced');
      if (flush) operationSucceeded('sync_manual');
      diag('sync', 'pass done', { run: id, changed: this.changed });
    } catch (error) {
      authStopped = error instanceof DriveAuthError;
      diag('sync', 'pass threw', { run: id, auth: authStopped, current: current(), error: errorText(error) });
      if (current()) {
        fail(authStopped ? 'permission' : networkReason(error));
        this.handleFailure(error);
        if (!authStopped) this.armRetry();
      } else if (id === this.runId && authStopped && !this.hasSyncAuth()) {
        fail('permission');
        this.statusSignal.set('paused');
      }
    } finally {
      if (id === this.runId && !this.hasSyncAuth() && this.statusSignal() === 'saving') {
        this.statusSignal.set('paused');
      }
      if (current() && !authStopped) this.runUploads();
    }
  }

  /** PDF uploads run after every pass that was not stopped by auth or offline, whatever the shards did. */
  private runUploads(): void {
    this.uploads
      .run()
      .then(() => {
        if (this.uploads.quotaFull() && this.statusSignal() !== 'paused') this.setError(COPY.sync.driveFull);
      })
      .catch((error: unknown) => console.error('Upload run failed', error));
  }

  private handleFailure(error: unknown): void {
    if (error instanceof DriveAuthError) {
      diag('sync', 'Drive rejected the token');
      if (!this.gatewaySession) this.auth.markExpired(error.token);
      this.statusSignal.set('paused');
      return;
    }
    console.warn('Sync failed', error);
    this.setError(syncErrorMessage(error));
  }

  private setError(message: string): void {
    this.lastErrorSignal.set(message);
    this.statusSignal.set('error');
  }

  /**
   * Downloads each changed file and merges it into the local tables. A shard that exists as
   * several Drive files (two devices created it at once) is merged from all of them; the oldest
   * becomes its remote file, and the others are removed after a successful push.
   */
  private async pull(listing: DriveFileInfo[]): Promise<PullResult> {
    const result: PullResult = { errors: [], extras: new Map(), primaryIds: new Map(), casBases: new Map() };
    const groups = groupByName(listing.filter((f) => SHARD_NAME.test(f.name)));
    // A shard whose file is gone forgets its remote id; the next push recreates the file.
    for (const state of await this.db.syncState.toArray()) {
      if (state.remoteId && !groups.has(state.shard)) {
        await this.patchState(state.shard, { remoteId: undefined, remoteModified: undefined, dirty: true });
      }
    }
    for (const [name, files] of groups) {
      try {
        const primary = oldestFirst(files)[0];
        result.primaryIds.set(name, primary.id);
        if (files.length > 1) {
          await this.pullDuplicates(name, oldestFirst(files), result);
          continue;
        }
        const state = await this.db.syncState.get(name);
        const unchanged = state?.remoteId === primary.id && state.remoteModified === primary.modifiedTime && !state.error &&
          (!/^(?:epub-)?book-/.test(name) || state.legacyPositionsChecked === true);
        if (unchanged && !isCasDrive(this.drive)) continue;
        // Older bookkeeping does not prove that every incoming record belonged to the shard.
        // Establish that once before enabling local-only CAS serialization on existing profiles.
        if (unchanged && state.requiresMergeRead !== undefined) {
          const rev = Number(primary.modifiedTime);
          if (Number.isSafeInteger(rev) && rev >= 0) {
            result.casBases.set(name, rev);
            continue;
          }
        }
        await this.pullOne(primary, result);
      } catch (error) {
        if (isPassAbortError(error)) throw error;
        console.warn('Sync pull failed', error);
        result.errors.push(syncErrorMessage(error));
      }
    }
    return result;
  }

  private async pullOne(file: DriveFileInfo, result: PullResult): Promise<void> {
    const gatewayRead = isCasDrive(this.drive) ? await this.drive.readShard(file.id) : null;
    const doc = parseShardDoc(gatewayRead ? gatewayRead.text : await this.drive.readText(file.id));
    if (!doc) {
      const message = COPY.sync.unreadable(file.name);
      await this.patchState(file.name, { error: message });
      result.errors.push(message);
      return;
    }
    await this.db.transaction('rw', this.syncTables(), async () => {
      const { needsPush } = await this.mergeIntoLocal(file.name, doc);
      await this.patchState(file.name, {
        remoteId: file.id,
        legacyPositionsChecked: /^(?:epub-)?book-/.test(file.name) ? true : undefined,
        remoteModified: gatewayRead ? String(gatewayRead.rev) : file.modifiedTime,
        ...(gatewayRead && { requiresMergeRead: this.requiresRemoteMerge(file.name, doc) }),
        error: undefined,
        ...(needsPush ? { dirty: true } : {}),
      });
    });
    if (gatewayRead) result.casBases.set(file.name, gatewayRead.rev);
  }

  /** Merges every copy of a duplicated shard. Dirty is set so the push writes the merged result. */
  private async pullDuplicates(name: string, files: DriveFileInfo[], result: PullResult): Promise<void> {
    const docs: ShardDoc[] = [];
    for (const file of files) {
      const doc = parseShardDoc(await this.drive.readText(file.id));
      if (!doc) {
        const message = COPY.sync.unreadable(name);
        await this.patchState(name, { error: message });
        result.errors.push(message);
        return;
      }
      docs.push(doc);
    }
    const [primary, ...extras] = files;
    await this.db.transaction('rw', this.syncTables(), async () => {
      for (const doc of docs) await this.mergeIntoLocal(name, doc);
      await this.patchState(name, {
        remoteId: primary.id,
        legacyPositionsChecked: /^(?:epub-)?book-/.test(name) ? true : undefined,
        remoteModified: primary.modifiedTime,
        error: undefined,
        dirty: true,
      });
    });
    result.extras.set(name, extras);
  }

  /**
   * Merges a shard's remote records into the local tables. Runs inside the sync transaction.
   * Local records compared are those in this shard and those whose id the file holds, so a
   * record moved to another shard still loses to a newer local copy.
   */
  private async mergeIntoLocal(shard: string, remote: ShardDoc): Promise<{ merged: ShardTables; needsPush: boolean }> {
    const now = this.clock.now();
    const merged: ShardTables = {};
    let needsPush = false;
    for (const table of TABLES) {
      if (table === 'readingImports' && shard !== 'reading-imports.json') continue;
      const remoteRecs = remote.tables[table] ?? [];
      const remoteIds = new Set(remoteRecs.map((r) => r.id));
      const local = ((await this.db.table(table).toArray()) as SyncRecord[]).filter(
        (r) => shardFor(table, r) === shard || remoteIds.has(r.id),
      );
      // An old vendor export can be imported years later. Keep its redacted deletion receipt.
      const retain = table === 'readingImports' ? (records: SyncRecord[]) => records : (records: SyncRecord[]) => pruneTombstones(records, now);
      const result = mergeTable(retain(local), remoteRecs);
      if (result.toLocal.length > 0 || remoteRecs.length !== local.length) {
        const localLive = local.filter((r) => !r.deleted).length;
        const remoteLive = remoteRecs.filter((r) => !r.deleted).length;
        const newlyDeleted = result.toLocal.filter((r) => r.deleted && local.some((l) => l.id === r.id && !l.deleted));
        diag('merge', `${shard} ${table}`, {
          localLive,
          localDeleted: local.length - localLive,
          remoteLive,
          remoteDeleted: remoteRecs.length - remoteLive,
          toLocal: result.toLocal.length,
          toLocalDeleted: result.toLocal.filter((r) => r.deleted).length,
          hidesLocal: newlyDeleted.length,
          hiddenIds: newlyDeleted.slice(0, 5).map((r) => `${r.id.slice(0, 8)}@${r.deviceId.slice(0, 8)}`),
          needsPush: result.needsPush,
        });
      }
      await this.applyRemote(table, result.toLocal);
      const legacyPositions = table === 'positions' && /^(?:epub-)?book-/.test(shard);
      if (legacyPositions) {
        // Never clean the old file before the destination has a durable acknowledged copy.
        const destinations = new Set(result.merged.map((record) => shardFor(table, record)));
        for (const destination of destinations) {
          const state = await this.db.syncState.get(destination);
          if (!state?.remoteId || result.toLocal.some((record) => shardFor(table, record) === destination)) {
            await this.patchState(destination, { dirty: true });
          }
        }
        const preserved = [];
        for (const record of remoteRecs) {
          const destination = await this.db.syncState.get(shardFor(table, record));
          if (!destination?.remoteId || destination.dirty || destination.error) preserved.push(record);
        }
        if (preserved.length) merged[table] = preserved;
        continue;
      }
      needsPush ||= result.needsPush;
      const kept = retain(result.merged);
      if (kept.length > 0) merged[table] = kept;
    }
    return { merged, needsPush };
  }

  /** Seed the new position shards for existing profiles, even when their old book files are unchanged. */
  private async ensurePositionShards(): Promise<void> {
    const names = new Set((await this.db.positions.toArray())
      .map((record) => shardFor('positions', record as unknown as SyncRecord)));
    for (const name of names) {
      if (!await this.db.syncState.get(name)) await this.patchState(name, { dirty: true });
    }
  }

  /**
   * Writes remote records as they are. A pulled tombstone never queues a Drive delete: only the
   * device that decides a deletion (Delete everywhere, or its own duplicate pass) does, so the
   * undo window of the deleting device stays intact.
   */
  private async applyRemote(table: TableName, recs: SyncRecord[]): Promise<void> {
    if (recs.length === 0) return;
    this.changed = true;
    await this.repo.applyRemote(table, recs);
  }

  /**
   * Keeps the earliest copy of each book and drops the rest. The dropped book's records move to
   * the kept book first, so a crash part-way leaves the next pass to finish the job.
   */
  private async removeDuplicateBooks(): Promise<void> {
    const books = await this.db.books.toArray();
    const pairs = duplicateBooks(books);
    if (pairs.length === 0) return;
    const byId = new Map(books.map((book) => [book.id, book]));
    diag('sync', 'duplicate books', { pairs: pairs.length, drops: pairs.slice(0, 5).map((p) => p.drop.slice(0, 8)) });
    for (const { keep, drop } of pairs) {
      const kept = byId.get(keep)!;
      const dropped = byId.get(drop)!;
      // The kept book's own files are never queued. An id the kept book lacks is taken over from the
      // dropped one, so the file stays reachable; a different id is a second copy and is queued.
      const carry: Partial<Pick<Book, 'driveFileId' | 'coverFileId'>> = {};
      const extra: string[] = [];
      for (const key of ['driveFileId', 'coverFileId'] as const) {
        if (!dropped[key]) continue;
        if (!kept[key]) carry[key] = dropped[key];
        else if (kept[key] !== dropped[key]) extra.push(dropped[key]);
      }
      await this.queueDriveDeletes(extra);
      if (Object.keys(carry).length > 0) {
        const updated = { ...kept, ...carry };
        await this.repo.put<Book>('books', updated);
        byId.set(keep, updated);
      }
      await this.moveBookRecords(drop, keep);
      await this.repo.softDelete('books', drop);
    }
    await this.onAfterPull?.(pairs);
  }

  private async moveBookRecords(drop: ID, keep: ID): Promise<void> {
    const imports = await this.db.readingImports.where('bookId').equals(drop).toArray();
    for (const entry of imports) {
      await this.repo.put<ReadingImport>('readingImports', { ...entry, bookId: keep });
    }
    const annotations = await this.db.annotations.where('bookId').equals(drop).toArray();
    for (const annotation of annotations) {
      await this.repo.put<Annotation>('annotations', { ...annotation, bookId: keep });
    }
    const sessions = await this.db.sessions.where('bookId').equals(drop).toArray();
    for (const session of sessions) {
      await this.repo.put<ReadingSession>('sessions', { ...session, bookId: keep });
    }
    // Position and read-mark ids start with the book id, so they are re-keyed.
    const positions = await this.db.positions.where('bookId').equals(drop).toArray();
    for (const position of positions) {
      const id = `${keep}:${position.deviceId}`;
      const existing = await this.db.positions.get(id);
      if (!existing || wins(position, existing)) {
        await this.repo.put<Position>('positions', { ...position, id, bookId: keep });
      }
      await this.repo.softDelete('positions', position.id);
    }
    const readMarks = await this.db.readMarks.where('bookId').equals(drop).toArray();
    for (const mark of readMarks) {
      const id = `${keep}:${mark.page}`;
      const existing = await this.db.readMarks.get(id);
      if (!existing || wins(mark, existing)) {
        await this.repo.put<ReadMark>('readMarks', { ...mark, id, bookId: keep });
      }
      await this.repo.softDelete('readMarks', mark.id);
    }
  }

  /** Writes the shards that changed locally. Returns the unreadable-file messages. */
  private async push(pulled: PullResult, flush: boolean, current: () => boolean): Promise<string[]> {
    const errors: string[] = [];
    const now = this.clock.now();
    const dirty = await this.db.syncState
      .filter((s) => s.dirty && !s.error && (flush || this.deadlines.isDue(s.shard, now)))
      .toArray();
    // A legacy book rewrite must observe the destination acknowledgement first. Normal shards
    // still share a batch; only a migration pass needs an ordered pair of writes.
    const migrating = dirty.some((state) => /^(?:epub-)?book-/.test(state.shard) && state.requiresMergeRead);
    const positions = dirty.filter((state) => /^(?:epub-)?positions\.json$/.test(state.shard));
    const remaining = dirty.filter((state) => !positions.includes(state));
    if (isCasDrive(this.drive)) {
      if (migrating && positions.length) {
        errors.push(...await this.pushCas(this.drive, positions, pulled, current));
        errors.push(...await this.pushCas(this.drive, remaining, pulled, current));
        return errors;
      }
      return this.pushCas(this.drive, dirty, pulled, current);
    }
    for (const state of [...positions, ...remaining]) {
      try {
        const message = await this.pushShard(state, pulled.primaryIds.get(state.shard));
        if (message) errors.push(message);
      } catch (error) {
        // One shard's failure must not stop the others. Its dirty flag is already restored.
        if (isPassAbortError(error)) throw error;
        console.warn('Sync push failed', error);
        errors.push(syncErrorMessage(error));
      }
    }
    return errors;
  }

  /** Preserve the merge path for records already stored under a legacy shard name. */
  private requiresRemoteMerge(shard: string, remote: ShardDoc): boolean {
    return TABLES.some((table) => (remote.tables[table] ?? []).some((record) =>
      shardFor(table, record) !== shard,
    ));
  }

  private async pushCas(drive: CasDriveAdapter, dirty: SyncState[], pulled: PullResult, current: () => boolean): Promise<string[]> {
    const errors: string[] = [];
    const prepared: PreparedCasWrite[] = [];
    for (const state of dirty) {
      if (!current()) return errors;
      const baseRev = pulled.casBases.get(state.shard) ?? (pulled.primaryIds.has(state.shard) ? undefined : 0);
      // A failed pull must never be acknowledged by writing local records over unmerged remote data.
      if (baseRev === undefined) continue;
      try {
        const preserveRemote = baseRev > 0 && state.requiresMergeRead === true;
        const item = await this.prepareCas(drive, state.shard, baseRev, preserveRemote);
        if (item) prepared.push(item);
        else errors.push(COPY.sync.unreadable(state.shard));
      } catch (error) {
        if (isPassAbortError(error)) throw error;
        errors.push(syncErrorMessage(error));
      }
    }
    if (!current() || prepared.length === 0) return errors;
    let outcomes: DriveShardWriteResult[];
    try {
      outcomes = prepared.length === 1
        ? [{ name: prepared[0].write.name, info: await drive.writeShard(prepared[0].write) }]
        : await drive.writeBatch(prepared.map((item) => item.write));
    } catch (error) {
      outcomes = prepared.map((item) => ({ name: item.write.name, error }));
    }
    let abortError: unknown;
    for (const item of prepared) {
      if (!current()) return errors;
      const name = item.write.name;
      const outcome = outcomes.find((result) => result.name === name);
      try {
        if (outcome && 'info' in outcome) {
          await this.commitCas(item, outcome.info, current);
        } else if (outcome?.error instanceof DriveConflictError) {
          if (abortError !== undefined) {
            errors.push(syncErrorMessage(outcome.error));
            continue;
          }
          // A 409 revision is evidence of a conflict, not a revision of merged local content.
          const retry = await this.prepareCas(drive, name, outcome.error.currentRev, true);
          if (!retry) {
            errors.push(COPY.sync.unreadable(name));
          } else if (current()) {
            await this.commitCas(retry, await drive.writeShard(retry.write), current);
          }
        } else {
          throw outcome?.error ?? new DriveTransientError('Missing batch shard result');
        }
      } catch (error) {
        // No dirty flag was cleared. A second conflict or failed/unknown outcome retries on a later pass.
        if (isPassAbortError(error)) {
          if (error instanceof DriveAuthError || abortError === undefined) abortError = error;
        } else {
          errors.push(syncErrorMessage(error));
        }
        diag('push', `${name} failed`, { error: errorText(error) });
      }
    }
    if (abortError !== undefined) throw abortError;
    return errors;
  }

  /** Serialize from the local transaction, merging a fresh remote document only when needed. */
  private async prepareCas(drive: CasDriveAdapter, name: string, baseRev: number, needsRead: boolean): Promise<PreparedCasWrite | null> {
    const read = needsRead ? await drive.readShard(name) : null;
    const remote = read ? parseShardDoc(read.text) : { schemaVersion: SCHEMA_VERSION, tables: {} };
    if (!remote) {
      await this.patchState(name, { error: COPY.sync.unreadable(name) });
      return null;
    }
    this.deadlines.clear(name);
    return this.db.transaction('rw', this.syncTables(), async () => {
      const { merged } = await this.mergeIntoLocal(name, remote);
      if (read) await this.patchState(name, {
        remoteId: name, remoteModified: String(read.rev), requiresMergeRead: this.requiresRemoteMerge(name, remote), error: undefined,
      });
      const state = await this.db.syncState.get(name);
      return {
        write: { name, json: JSON.stringify({ schemaVersion: SCHEMA_VERSION, tables: merged } satisfies ShardDoc), baseRev: read?.rev ?? baseRev },
        dirtyVersion: state?.dirtyVersion ?? 0,
        requiresMergeRead: this.requiresRemoteMerge(name, { schemaVersion: SCHEMA_VERSION, tables: merged }),
      };
    });
  }

  /** Keep the dirty bit durable until acknowledgement and retain any edit that arrived during the upload. */
  private async commitCas(item: PreparedCasWrite, info: DriveFileInfo, current: () => boolean): Promise<void> {
    if (!current()) return;
    await this.db.transaction('rw', this.db.syncState, async () => {
      const state = await this.db.syncState.get(item.write.name);
      if (!state || !current()) return;
      await this.db.syncState.put({
        ...state,
        remoteId: info.id,
        remoteModified: info.modifiedTime,
        requiresMergeRead: item.requiresMergeRead,
        legacyPositionsChecked: /^(?:epub-)?book-/.test(item.write.name) ? true : undefined,
        error: undefined,
        dirty: (state.dirtyVersion ?? 0) !== item.dirtyVersion,
      });
    });
    this.changed = true;
    diag('push', item.write.name, { created: item.write.baseRev === 0, bytes: item.write.json.length });
  }
  /** fileId comes only from the fresh listing; undefined creates the file. */
  private async pushShard(state: SyncState, listedId: string | undefined): Promise<string | null> {
    const shard = state.shard;
    const fileId = listedId;
    // Cleared before the read, so a change made during the push sets it (and its deadline) again.
    this.deadlines.clear(shard);
    await this.patchState(shard, { dirty: false });
    try {
      const remote: ShardDoc | null = fileId
        ? parseShardDoc(await this.drive.readText(fileId))
        : { schemaVersion: SCHEMA_VERSION, tables: {} };
      if (!remote) {
        const message = COPY.sync.unreadable(shard);
        await this.patchState(shard, { dirty: true, error: message });
        return message;
      }
      const { merged } = await this.db.transaction('rw', this.syncTables(), () => this.mergeIntoLocal(shard, remote));
      const json = JSON.stringify({ schemaVersion: SCHEMA_VERSION, tables: merged } satisfies ShardDoc);
      const info = await this.drive.writeAppDataJson(shard, json, fileId);
      diag('push', shard, { created: !fileId, bytes: json.length });
      this.changed = true;
      await this.patchState(shard, { remoteId: info.id, remoteModified: info.modifiedTime, error: undefined, legacyPositionsChecked: /^(?:epub-)?book-/.test(shard) ? true : undefined });
      return null;
    } catch (error) {
      diag('push', `${shard} failed`, { error: errorText(error) });
      await this.patchState(shard, { dirty: true });
      throw error;
    }
  }

  /**
   * Removes the extra copies of duplicated shards, once their records are in the primary file.
   * A shard still dirty or in error has not been pushed, so its extras stay. The listing is
   * taken again, and an extra changed since it was read is kept for the next pass.
   */
  private async deleteMergedExtras(extras: Map<string, DriveFileInfo[]>): Promise<void> {
    const ready: DriveFileInfo[] = [];
    for (const [name, files] of extras) {
      const state = await this.db.syncState.get(name);
      if (state && !state.dirty && !state.error) ready.push(...files);
    }
    if (ready.length === 0) return;
    const current = new Map((await this.drive.listAppData()).map((f) => [f.id, f.modifiedTime]));
    for (const file of ready) {
      if (current.get(file.id) !== file.modifiedTime) continue;
      try {
        await this.drive.deleteFile(file.id);
      } catch (error) {
        if (error instanceof DriveAuthError) throw error;
      }
    }
  }

  /**
   * Deletes the local PDF and cover of books that are deleted (here or on another device). A
   * tombstone younger than LOCAL_SWEEP_MS is left, which protects the undo window.
   */
  private async sweepLocalFiles(): Promise<void> {
    const now = this.clock.now();
    const gone = await this.db.books.filter((b) => !!b.deleted && now - b.updatedAt > LOCAL_SWEEP_MS).primaryKeys();
    if (gone.length === 0) return;
    await this.db.bookFiles.bulkDelete(gone);
    await this.db.covers.bulkDelete(gone);
  }

  /** Deletes Drive files queued by duplicate cleanup. Failed deletes stay queued. */
  private async runDueDeletes(): Promise<void> {
    const now = this.clock.now();
    const due = (await this.db.pendingDriveDeletes.toArray()).filter((d) => d.notBefore <= now);
    // A file a live book now points to (ids carried over from a duplicate) is never deleted.
    const inUse = new Set<string>();
    if (due.length > 0) {
      await this.db.books.each((b) => {
        if (b.deleted) return;
        inUse.add(b.driveFileId);
        if (b.coverFileId) inUse.add(b.coverFileId);
      });
    }
    for (const pending of due) {
      if (pending.fileId.endsWith('.json')) {
        // Legacy Gateway shard filenames were mistakenly queued on book delete; they are not Drive book fileIds.
        await this.db.pendingDriveDeletes.delete(pending.fileId);
        continue;
      }
      if (inUse.has(pending.fileId)) continue;
      try {
        await this.drive.deleteFile(pending.fileId);
      } catch (error) {
        if (error instanceof DriveAuthError) throw error;
        if (isPassAbortError(error)) break;
        continue;
      }
      await this.db.pendingDriveDeletes.delete(pending.fileId);
    }
  }

  private async queueDriveDeletes(fileIds: (string | undefined)[]): Promise<void> {
    const now = this.clock.now();
    for (const fileId of fileIds) {
      if (fileId) await this.db.pendingDriveDeletes.put({ fileId, notBefore: now });
    }
  }

  /** Read-modify-write on one shard's state. Atomic, so a concurrent dirty flag is not lost. */
  private patchState(shard: string, patch: Partial<SyncState>): Promise<void> {
    return this.db.transaction('rw', this.db.syncState, async () => {
      const existing = await this.db.syncState.get(shard);
      await this.db.syncState.put({
        dirty: existing?.dirty ?? false, ...existing, shard, ...patch,
        ...(patch.dirty === true && { dirtyVersion: (existing?.dirtyVersion ?? 0) + 1 }),
      });
    });
  }

  private syncTables() {
    return [...TABLES.map((table) => this.db.table(table)), this.db.syncState, this.db.pendingDriveDeletes];
  }
}
