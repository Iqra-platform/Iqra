import { networkReason, operationFailed, operationStarted } from '../analytics/events';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import Dexie from 'dexie';
import type { Subscription } from 'rxjs';
import { AuthApi } from '../auth/auth.service';
import { CLOCK } from '../core/clock';
import { withTimeout } from '../core/timeout';
import { DB, SyncState } from '../core/db';
import type { Annotation, Book, ID, Position, ReadMark, ReadingImport, ReadingSession, SyncRecord, TableName } from '../core/models';
import { Repo } from '../core/repo';
import { UploadQueue } from '../books/upload-queue';
import { COPY } from '../ui/copy';
import { DRIVE_ADAPTER, DriveAuthError, DriveFileInfo, DriveTransientError } from './drive-adapter';
import { SyncConfigService } from './sync-config';
import { syncErrorMessage } from './sync-error';
import { duplicateBooks, mergeTable, pruneTombstones, wins } from './merge';
import { SCHEMA_VERSION, ShardDoc, shardFor } from './shards';

export type SyncStatus = 'synced' | 'saving' | 'offline' | 'paused' | 'error';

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
const SHARD_NAME = /^(?:(?:epub-)?(?:library|review|book-.+|sessions-\d{4}-\d{2})|reading-imports)\.json$/;
/** A deleted book's local files are removed once its tombstone is this old. */
const LOCAL_SWEEP_MS = 15_000;
/**
 * The change marker every device rewrites after copying changes to Drive. Reading its metadata (5 quota units) tells a
 * device whether anything changed since its last full pass, without listing the folder (100) or reading shards (200).
 */
export const MANIFEST_NAME = 'sync-manifest.json';
/** Progress records change on every page turn. They wait longer before going to Drive than user-authored records. */
const PROGRESS_TABLES = new Set<TableName>(['positions', 'readMarks', 'sessions']);
/** A rate-limit backoff doubles at most this many times. */
const MAX_BACKOFF_LEVEL = 5;
/** A run still going after this long is abandoned, so a stalled call cannot block later syncs. */
const RUN_TIMEOUT_MS = 2 * 60_000;
/** How long resume() waits for a silent token renewal before syncing with whatever token there is (none: it pauses). */
const SILENT_WAIT_MS = 20_000;

interface PullResult {
  errors: string[];
  /** Extra copies of duplicated shards, keyed by shard name. */
  extras: Map<string, DriveFileInfo[]>;
  /** The Drive file each shard is written to: the oldest copy, as listed. */
  primaries: Map<string, DriveFileInfo>;
}

/** What this device knows about the change marker. Kept in memory, so each app start begins with a full pass. */
interface ManifestState {
  id?: string;
  /** The marker's modifiedTime when this device last caught up with Drive. */
  seen?: string;
  /** When the last full pass finished without errors. */
  fullAt: number;
}

type PassMode = 'full' | 'quick';

function isRateLimit(error: unknown): boolean {
  return error instanceof DriveTransientError && error.rateLimited;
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
 * books, then pushes the dirty shards. Local changes are never dropped: a shard's dirty flag is
 * cleared only before its push starts, and set again if the push fails.
 */
@Injectable({ providedIn: 'root' })
export class SyncEngine implements OnDestroy {
  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly auth = inject(AuthApi);
  private readonly clock = inject(CLOCK);
  private readonly uploads = inject(UploadQueue);
  private readonly syncConfig = inject(SyncConfigService);

  private readonly statusSignal = signal<SyncStatus>('paused');
  private readonly lastSyncedSignal = signal<number | null>(null);
  private readonly lastErrorSignal = signal<string | null>(null);
  readonly status = this.statusSignal.asReadonly();
  readonly lastSyncedAt = this.lastSyncedSignal.asReadonly();
  readonly lastError = this.lastErrorSignal.asReadonly();
  /** Whether the last finished pass pulled or pushed anything. The scheduler's poll backs off after idle passes. */
  lastPassChanged = false;

  /** Called after a pass that dropped duplicate books, so the app can clean up local copies. */
  onAfterPull: ((dropped: { keep: ID; drop: ID }[]) => Promise<void>) | null = null;

  private inFlight: Promise<void> | null = null;
  /** Changes on each run and on each abandoned run, so a stale run stops reporting. */
  private runId = 0;
  private started = false;
  private changesSub: Subscription | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private flushDue = 0;
  private manifest: ManifestState = { fullAt: 0 };
  private backoffUntil = 0;
  private backoffLevel = 0;
  private lastManualAt = Number.NEGATIVE_INFINITY;
  /** Set while a pass runs when it wrote at least one shard. */
  private pushed = false;
  /** Set while a pass runs when it pulls or pushes something; copied to `lastPassChanged` when the pass ends. */
  private changed = false;

  /**
   * Subscribes to local changes: each marks its shard dirty and schedules a quick pass within the flush delay of its
   * kind (SyncConfig). When else to sync (start, visibility, online, polling, leaving the reader) is the SyncScheduler's
   * decision. Calling it again does nothing.
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.changesSub = this.repo.changes$.subscribe(({ table, rec }) => this.onLocalChange(table, rec));
  }

  /**
   * Tries a silent token renewal when the token has expired, then syncs. The state flips to
   * expired only inside token(), so the expiry check must run here, not read state() alone.
   */
  async resume(mode: PassMode = 'full'): Promise<void> {
    if (this.auth.state() !== 'signed-out' && this.auth.token() === null) {
      // A renewal that GIS never answers must not hold every caller: the poll re-arms only after resume() ends.
      await withTimeout(this.auth.trySilent(), SILENT_WAIT_MS).catch(() => false);
    }
    await this.startPass(mode);
  }

  /** Runs one full pass: lists Drive, pulls what changed and pushes local changes. Concurrent calls share a pass. */
  syncNow(): Promise<void> {
    return this.startPass('full');
  }

  /**
   * Runs a quick pass: when the change marker shows that no other device wrote since the last full pass, only the local
   * changes are pushed. Otherwise it runs a full pass. Concurrent calls share a pass.
   */
  syncQuick(): Promise<void> {
    return this.startPass('quick');
  }

  /** A checkpoint (reader closed, app hidden): copies pending local changes to Drive now, if there are any. */
  async flush(): Promise<void> {
    if (this.inBackoff()) return;
    if (!(await this.db.syncState.filter((s) => s.dirty && !s.error).first())) return;
    await this.syncQuick();
  }

  /**
   * The reader's Sync button: a full pass, at most once per manual cooldown. A tap inside the cooldown joins the running
   * pass, or does nothing. Returns whether it started a pass.
   */
  async manualSync(): Promise<boolean> {
    const now = this.clock.now();
    if (now - this.lastManualAt < this.syncConfig.config().manualCooldownMs) {
      await this.inFlight;
      return false;
    }
    this.lastManualAt = now;
    await this.syncNow();
    return true;
  }

  /** True while Drive's rate limit asked automatic syncs to wait. */
  inBackoff(): boolean {
    return this.clock.now() < this.backoffUntil;
  }

  private startPass(mode: PassMode): Promise<void> {
    this.inFlight ??= this.runWithWatchdog(mode).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Resolves when the run ends, or after RUN_TIMEOUT_MS with status error. */
  private runWithWatchdog(mode: PassMode): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reportedFailure = false;
    const fail = (reason?: Parameters<typeof operationFailed>[1]) => {
      if (reportedFailure) return;
      reportedFailure = true;
      operationFailed('sync', reason);
    };
    const expired = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        this.runId += 1;
        fail('timeout');
        this.setError(COPY.sync.timedOut);
        resolve();
      }, RUN_TIMEOUT_MS);
    });
    return Promise.race([this.run(fail, mode), expired]).finally(() => clearTimeout(timer));
  }

  ngOnDestroy(): void {
    this.changesSub?.unsubscribe();
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    this.started = false;
  }

  private onLocalChange(table: TableName, rec: SyncRecord): void {
    const shard = shardFor(table, rec);
    const progress = PROGRESS_TABLES.has(table);
    const status = !navigator.onLine ? 'offline' : this.auth.token() === null ? 'paused' : 'saving';
    // A page turn is not worth a "syncing" status for minutes; notes, highlights and library changes are.
    if (!progress || status !== 'saving') this.statusSignal.set(status);
    // The change event fires inside the caller's Dexie transaction; marking runs in its own.
    Dexie.ignoreTransaction(() => this.patchState(shard, { dirty: true })).catch((error: unknown) => this.handleFailure(error));
    const config = this.syncConfig.config();
    this.armFlush(progress ? config.progressFlushMs : config.contentFlushMs);
  }

  /**
   * Schedules a quick pass within delayMs. A later change never pushes an armed flush back, so a stream of page turns
   * still reaches Drive within the progress delay; an earlier deadline (a new note) brings it forward.
   */
  private armFlush(delayMs: number): void {
    const due = this.clock.now() + delayMs;
    if (this.flushTimer !== undefined && this.flushDue <= due) return;
    clearTimeout(this.flushTimer);
    this.flushDue = due;
    this.flushTimer = setTimeout(() => this.onFlushTimer(), delayMs);
  }

  private onFlushTimer(): void {
    this.flushTimer = undefined;
    if (!this.started || !this.syncConfig.config().autoSync) return;
    if (this.inBackoff()) {
      this.armFlush(this.backoffUntil - this.clock.now());
      return;
    }
    // A pass already running may have read the dirty flags before this change: run again after it.
    void (this.inFlight ?? Promise.resolve())
      .then(() => this.syncQuick())
      .catch(() => undefined);
  }

  private async run(fail: (reason?: Parameters<typeof operationFailed>[1]) => void, mode: PassMode): Promise<void> {
    if (!navigator.onLine) {
      this.statusSignal.set('offline');
      return;
    }
    if (this.auth.token() === null) {
      this.statusSignal.set('paused');
      return;
    }
    operationStarted('sync');
    const id = ++this.runId;
    const current = (): boolean => id === this.runId;
    let authStopped = false;
    this.changed = false;
    this.pushed = false;
    try {
      if (await this.db.syncState.filter((s) => s.dirty).first()) this.statusSignal.set('saving');
      const quickErrors = mode === 'quick' ? await this.quickPass() : null;
      let errors: string[];
      if (quickErrors) {
        errors = quickErrors;
      } else {
        await this.runDueDeletes();
        const listing = await this.drive.listAppData();
        const marker = oldestFirst(listing.filter((f) => f.name === MANIFEST_NAME))[0];
        const pulled = await this.pull(listing);
        if (!current()) return;
        await this.removeDuplicateBooks();
        if (!current()) return;
        errors = [...pulled.errors, ...(await this.push(pulled.primaries))];
        await this.deleteMergedExtras(pulled.extras);
        // Only a pass that pulled and pushed everything has caught up with the marker it listed.
        const caughtUp = errors.length === 0;
        this.manifest = {
          id: marker?.id,
          seen: caughtUp ? marker?.modifiedTime : undefined,
          fullAt: caughtUp ? this.clock.now() : this.manifest.fullAt,
        };
      }
      if (!current()) return;
      if (this.pushed || (!quickErrors && !this.manifest.id)) await this.writeManifest(errors.length === 0);
      await this.sweepLocalFiles();
      if (!current()) return;
      this.backoffLevel = 0;
      if (errors.length > 0) {
        fail();
        this.setError(errors[0]);
        return;
      }
      // A change made during the run leaves its shard dirty: keep saving and sync again soon.
      if (await this.db.syncState.filter((s) => s.dirty && !s.error).first()) {
        this.statusSignal.set('saving');
        this.armFlush(this.syncConfig.config().contentFlushMs);
        return;
      }
      this.lastErrorSignal.set(null);
      this.lastSyncedSignal.set(this.clock.now());
      this.lastPassChanged = this.changed;
      this.statusSignal.set('synced');
    } catch (error) {
      authStopped = error instanceof DriveAuthError;
      if (isRateLimit(error)) this.startBackoff();
      if (current()) {
        fail(authStopped ? 'permission' : networkReason(error));
        this.handleFailure(error);
      }
    } finally {
      if (current() && !authStopped) this.runUploads();
    }
  }

  /**
   * The quick path. Returns null when it cannot be trusted and a full pass must run: no known change marker, a full
   * pass is due, a shard is in error, deletes are queued, or another device wrote since this one caught up.
   */
  private async quickPass(): Promise<string[] | null> {
    const { id, seen, fullAt } = this.manifest;
    const now = this.clock.now();
    if (!id || !seen || now - fullAt >= this.syncConfig.config().fullCheckMs) return null;
    const states = await this.db.syncState.toArray();
    if (states.some((s) => s.error || (s.dirty && s.remoteId && !s.remoteModified))) return null;
    if ((await this.db.pendingDriveDeletes.toArray()).some((d) => d.notBefore <= now)) return null;
    const marker = await this.drive.fileInfo(id);
    if (!marker || marker.modifiedTime !== seen) {
      if (!marker) this.manifest = { fullAt: 0 };
      return null;
    }
    // Nothing changed on Drive since the last full pass, so each shard's file is the one this device last merged.
    const known = new Map<string, DriveFileInfo>();
    for (const s of states) {
      if (s.remoteId && s.remoteModified) known.set(s.shard, { id: s.remoteId, name: s.shard, modifiedTime: s.remoteModified });
    }
    return this.push(known);
  }

  /**
   * Rewrites the change marker after this device wrote shards, so other devices know to catch up. The new marker counts
   * as seen only when this pass caught up with Drive. Never fails a pass.
   */
  private async writeManifest(caughtUp: boolean): Promise<void> {
    const json = JSON.stringify({ schemaVersion: SCHEMA_VERSION, writtenAt: this.clock.now() });
    try {
      const info = await this.drive.writeAppDataJson(MANIFEST_NAME, json, this.manifest.id);
      this.manifest = { ...this.manifest, id: info.id, seen: caughtUp ? info.modifiedTime : undefined };
    } catch (error) {
      if (error instanceof DriveAuthError || isRateLimit(error)) throw error;
      // The marker is an optimization: without it, the next pass lists Drive in full.
      console.warn('Sync marker write failed', error);
      this.manifest = { fullAt: 0 };
    }
  }

  private startBackoff(): void {
    const base = this.syncConfig.config().rateLimitBackoffMs;
    this.backoffUntil = this.clock.now() + base * 2 ** this.backoffLevel;
    this.backoffLevel = Math.min(MAX_BACKOFF_LEVEL, this.backoffLevel + 1);
  }

  /** PDF uploads run after every pass that was not stopped by auth or offline, whatever the shards did. */
  private runUploads(): void {
    if (!this.syncConfig.config().uploads) return;
    this.uploads
      .run()
      .then(() => {
        if (this.uploads.quotaFull() && this.statusSignal() !== 'paused') this.setError(COPY.sync.driveFull);
      })
      .catch((error: unknown) => console.error('Upload run failed', error));
  }

  private handleFailure(error: unknown): void {
    if (error instanceof DriveAuthError) {
      this.auth.markExpired(error.token);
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
    const result: PullResult = { errors: [], extras: new Map(), primaries: new Map() };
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
        result.primaries.set(name, primary);
        if (files.length > 1) {
          await this.pullDuplicates(name, oldestFirst(files), result);
          continue;
        }
        const state = await this.db.syncState.get(name);
        if (state?.remoteId === primary.id && state.remoteModified === primary.modifiedTime && !state.error) continue;
        await this.pullOne(primary, result);
      } catch (error) {
        if (error instanceof DriveAuthError || isRateLimit(error)) throw error;
        console.warn('Sync pull failed', error);
        result.errors.push(syncErrorMessage(error));
      }
    }
    return result;
  }

  private async pullOne(file: DriveFileInfo, result: PullResult): Promise<void> {
    const doc = parseShardDoc(await this.drive.readText(file.id));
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
        remoteModified: file.modifiedTime,
        error: undefined,
        ...(needsPush ? { dirty: true } : {}),
      });
    });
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
      await this.applyRemote(table, result.toLocal);
      needsPush ||= result.needsPush;
      const kept = retain(result.merged);
      if (kept.length > 0) merged[table] = kept;
    }
    return { merged, needsPush };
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
  private async push(primaries: Map<string, DriveFileInfo>): Promise<string[]> {
    const errors: string[] = [];
    const dirty = await this.db.syncState.filter((s) => s.dirty && !s.error).toArray();
    for (const state of dirty) {
      try {
        const message = await this.pushShard(state, primaries.get(state.shard));
        if (message) errors.push(message);
      } catch (error) {
        // One shard's failure must not stop the others. Its dirty flag is already restored.
        if (error instanceof DriveAuthError || isRateLimit(error)) throw error;
        console.warn('Sync push failed', error);
        errors.push(syncErrorMessage(error));
      }
    }
    return errors;
  }

  /**
   * listed is the shard's Drive file from a fresh listing, or from the last full pass when the change marker shows
   * Drive is unchanged; undefined creates the file. When the file is the version this device last merged, its records
   * are already in the local tables and it is not downloaded again.
   */
  private async pushShard(state: SyncState, listed: DriveFileInfo | undefined): Promise<string | null> {
    const shard = state.shard;
    const fileId = listed?.id;
    const alreadyMerged = !!listed && state.remoteId === listed.id && state.remoteModified === listed.modifiedTime;
    // Cleared before the read, so a change made during the push sets it again.
    await this.patchState(shard, { dirty: false });
    try {
      const remote: ShardDoc | null = fileId && !alreadyMerged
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
      this.changed = true;
      this.pushed = true;
      await this.patchState(shard, { remoteId: info.id, remoteModified: info.modifiedTime, error: undefined });
      return null;
    } catch (error) {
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
      if (inUse.has(pending.fileId)) continue;
      try {
        await this.drive.deleteFile(pending.fileId);
      } catch (error) {
        if (error instanceof DriveAuthError) throw error;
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
      await this.db.syncState.put({ dirty: existing?.dirty ?? false, ...existing, shard, ...patch });
    });
  }

  private syncTables() {
    return [...TABLES.map((table) => this.db.table(table)), this.db.syncState, this.db.pendingDriveDeletes];
  }
}
