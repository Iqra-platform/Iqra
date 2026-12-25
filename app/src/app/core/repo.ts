import { diag, errorText } from '../debug/diag-log';
import { Injectable, Signal, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, EMPTY, Observable, Subject, from, timer } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { liveQuery, type Table } from 'dexie';
import { CLOCK } from './clock';
import { DB } from './db';
import { DEVICE_ID } from './ids';
import type { ID, SyncMeta, SyncRecord, TableName } from './models';
import type { SyncClass } from '../sync/sync-policy';

/** A live query that reports failure instead of throwing when read. */
export interface LiveResult<T> {
  /** Undefined until the first result, and while the query fails. */
  value: Signal<T | undefined>;
  /** The last failure, or null while the query works. */
  error: Signal<unknown>;
  /** Runs the query again (a new subscription). */
  retry(): void;
}

/** A failed `live` query is retried after these delays, then given up on (the screen shows its own retry). */
export const LIVE_RETRY_MS: number[] = [1000, 3000, 8000];

export interface RepoChange {
  table: TableName;
  rec: SyncRecord;
  syncClass?: SyncClass;
}

/**
 * Local read/write access to the database. Local writes stamp updatedAt and
 * deviceId and emit on changes$ (the sync engine listens to it). Remote writes
 * go through applyRemote, which stamps nothing and emits nothing.
 */
@Injectable({ providedIn: 'root' })
export class Repo {
  private readonly db = inject(DB);
  private readonly clock = inject(CLOCK);
  private readonly deviceId = inject(DEVICE_ID);
  private readonly changes = new Subject<RepoChange>();

  readonly changes$: Observable<RepoChange> = this.changes.asObservable();

  /** Writes a record, stamping updatedAt and deviceId. Returns the stored record. */
  async put<T extends SyncMeta>(
    table: TableName,
    rec: Omit<T, 'updatedAt' | 'deviceId'> & Partial<SyncMeta>,
  ): Promise<T> {
    const stamped = { ...rec, updatedAt: this.clock.now(), deviceId: this.deviceId } as unknown as T;
    await this.table(table).put(stamped);
    this.changes.next({ table, rec: stamped as SyncRecord });
    return stamped;
  }

  /** Marks a record deleted. The record stays so the deletion can sync. No-op if it does not exist. */
  async softDelete(table: TableName, id: ID): Promise<void> {
    diag('repo', `soft delete ${table}`, { id: id.slice(0, 8) });
    await this.modify(table, id, () => ({ deleted: true }), true);
  }

  /**
   * Runs multi-table local writes inside one Dexie read-write transaction and emits
   * `changes$` only after commit, so a thrown error rolls back every table with no sync events.
   */
  async transact<T>(
    tables: TableName[],
    fn: (tx: {
      put: <R extends SyncMeta>(table: TableName, rec: Omit<R, 'updatedAt' | 'deviceId'> & Partial<SyncMeta>) => Promise<R>;
      softDelete: (table: TableName, id: ID) => Promise<void>;
    }) => Promise<T>,
  ): Promise<T> {
    const staged: RepoChange[] = [];
    const stores = tables.map((name) => this.table(name));
    const result = await this.db.transaction('rw', stores, async () => {
      const put = async <R extends SyncMeta>(
        table: TableName,
        rec: Omit<R, 'updatedAt' | 'deviceId'> & Partial<SyncMeta>,
      ): Promise<R> => {
        const stamped = { ...rec, updatedAt: this.clock.now(), deviceId: this.deviceId } as unknown as R;
        await this.table(table).put(stamped);
        staged.push({ table, rec: stamped as SyncRecord });
        return stamped;
      };
      const softDelete = async (table: TableName, id: ID): Promise<void> => {
        diag('repo', `soft delete ${table}`, { id: id.slice(0, 8) });
        const store = this.table(table);
        const existing = await store.get(id);
        if (!existing) return;
        const stamped = { ...existing, deleted: true, updatedAt: this.clock.now(), deviceId: this.deviceId };
        await store.put(stamped);
        staged.push({ table, rec: stamped as SyncRecord });
      };
      return fn({ put, softDelete });
    });
    for (const change of staged) this.changes.next(change);
    return result;
  }

  /**
   * Read-modify-write in one transaction, so concurrent updates cannot overwrite each other's fields.
   * The patcher returns the fields to change, or null for no change. Returns the stored record, or
   * undefined when the record is missing, deleted, or left unchanged. Async patchers may query the same
   * IndexedDB store in this transaction. Emits on changes$ after commit.
   */
  update<T extends SyncMeta>(table: TableName, id: ID, patcher: (current: T) => Partial<T> | null | Promise<Partial<T> | null>, options: { syncClass?: SyncClass } = {}): Promise<T | undefined> {
    return this.modify(table, id, patcher, false, undefined, options.syncClass);
  }

  /** Updates a single settings record atomically, using the given initial record when absent. */
  upsert<T extends SyncMeta>(table: TableName, initial: T, patch: Partial<T>): Promise<T | undefined> {
    return this.modify(table, initial.id, () => patch, true, initial);
  }

  /** Updates every matching live record together and emits sync changes only after commit. */
  async updateAll<T extends SyncMeta>(table: TableName, patcher: (current: T) => Partial<T> | null): Promise<number> {
    const store = this.table(table);
    const stored = await this.db.transaction('rw', store, async () => {
      const changed: T[] = [];
      const timestamp = this.clock.now();
      for (const current of await store.toArray() as T[]) {
        if (current.deleted) continue;
        const patch = patcher(current);
        if (patch) changed.push({ ...current, ...patch, updatedAt: timestamp, deviceId: this.deviceId });
      }
      if (changed.length) await store.bulkPut(changed);
      return changed;
    });
    for (const rec of stored) this.changes.next({ table, rec: rec as unknown as SyncRecord });
    return stored.length;
  }

  private async modify<T extends SyncMeta>(
    table: TableName,
    id: ID,
    patcher: (current: T) => Partial<T> | null | Promise<Partial<T> | null>,
    includeDeleted: boolean,
    initial?: T,
    syncClass?: SyncClass,
  ): Promise<T | undefined> {
    const store = this.table(table);
    const stored = await this.db.transaction('rw', store, async () => {
      const existing = (await store.get(id) as T | undefined) ?? initial;
      const patch = existing && (includeDeleted || !existing.deleted) ? await patcher(existing) : null;
      if (!patch) return undefined;
      const rec = { ...existing, ...patch, updatedAt: this.clock.now(), deviceId: this.deviceId } as T;
      await store.put(rec);
      return rec;
    });
    if (stored) this.changes.next({ table, rec: stored as unknown as SyncRecord, ...(syncClass && { syncClass }) });
    return stored;
  }

  /** Writes remote records as they are: no stamping, no change events. Used by the sync engine. */
  async applyRemote<T extends SyncMeta>(table: TableName, recs: T[]): Promise<void> {
    await this.table(table).bulkPut(recs);
  }

  /**
   * A signal that follows a Dexie query. Undefined until the first result.
   * Must be called in an injection context (a constructor or field initializer);
   * the subscription ends when that context is destroyed.
   */
  live<T>(query: () => Promise<T>): Signal<T | undefined> {
    return this.liveResult(query, true).value;
  }

  /**
   * Like `live`, but a failing query (IndexedDB refusing to open, a closed database) never throws from the signal: `value`
   * stays undefined and `error` holds the failure, so a screen can show an error state and `retry()`.
   * With `autoRetry` the query is also retried by itself after 1, 3 and 8 s.
   */
  liveResult<T>(query: () => Promise<T>, autoRetry = false): LiveResult<T> {
    const error = signal<unknown>(null);
    const attempt = new BehaviorSubject(0);
    let failures = 0;
    const value = toSignal(
      attempt.pipe(
        switchMap(() =>
          from(liveQuery(async () => query())).pipe(
            tap(() => {
              failures = 0;
              error.set(null);
            }),
            catchError((e: unknown) => {
              diag('db', 'live query failed', { error: errorText(e), failures });
              error.set(e);
              const delay = LIVE_RETRY_MS[failures++];
              if (autoRetry && delay !== undefined) timer(delay).subscribe(() => attempt.next(attempt.value + 1));
              return EMPTY;
            }),
          ),
        ),
      ),
    );
    return { value, error: error.asReadonly(), retry: () => attempt.next(attempt.value + 1) };
  }

  private table(name: TableName): Table<SyncMeta, ID> {
    return this.db.table<SyncMeta, ID>(name);
  }
}
