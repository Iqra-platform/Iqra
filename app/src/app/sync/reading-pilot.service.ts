import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { AuthApi } from '../auth/auth.service';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { setDevicePref } from '../core/device-prefs';
import { DEVICE_ID, newId } from '../core/ids';
import type { Annotation, Position, SyncRecord } from '../core/models';
import { RemoteConfig } from '../core/remote-config';
import { Repo } from '../core/repo';
import { ReadingPilotHttpError } from '../debug/dev-gateway-session';
import { DEV_GATEWAY_SESSION } from '../debug/dev-gateway-session.token';
import { wins } from './merge';
import { shardFor } from './shards';
import { SyncEngine } from './sync-engine';
import { gatewayOwnsReadingRecord, readingPilotPreference, readingValue, selectedReadingPilot,
  type PendingReadingEdit, type ReadingPilotRecord, type ReadingPilotSelection, type ReadingPilotState } from './reading-pilot-model';

@Injectable({ providedIn: 'root' })
export class ReadingPilotService {
  private readonly db = inject(DB);
  private readonly shardSync = inject(SyncEngine);
  private readonly repo = inject(Repo);
  private readonly auth = inject(AuthApi);
  private readonly gateway = inject(DEV_GATEWAY_SESSION);
  private readonly clock = inject(CLOCK);
  private readonly config = inject(RemoteConfig);
  private readonly deviceId = inject(DEVICE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly statusSignal = signal('Reading sync idle.');
  readonly status = this.statusSignal.asReadonly();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private deadline = Infinity;
  private inFlight: Promise<void> | undefined;
  private rerun = false;
  private started = false;
  private failures = 0;
  private blockedUntil = 0;

  constructor() {
    effect(() => {
      if (this.auth.state() !== 'signed-out' && this.auth.profile()) this.schedule(0);
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    const onOnline = () => this.schedule(0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') this.schedule(0);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const writes = this.repo.changes$.subscribe(({ table, rec }) => {
      if (gatewayOwnsReadingRecord(this.selection(), table, rec)) {
        this.schedule(this.settleTime(table === 'positions' ? 'position' : 'annotation'));
      }
    });
    this.destroyRef.onDestroy(() => {
      this.started = false;
      clearTimeout(this.timer);
      writes.unsubscribe();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    });
    this.schedule(0);
  }

  /**
   * Retire the selected pilot only after its journal has been imported and standard shard
   * dirty flags committed with the migration state. The old routes stay online during rollout.
   */
  async migrateToShards(): Promise<void> {
    const pilot = this.selection();
    if (!pilot) throw new Error('No existing pilot book is selected.');
    if (!navigator.onLine || !navigator.locks) throw new Error('Connect to the Gateway in a browser supporting Web Locks.');
    await navigator.locks.request('iqra-dev-reading-sync', {}, async lock => {
      if (!lock) throw new Error('The pilot sync is busy. Try again.');
      if (this.gateway.email() !== pilot.email) await this.gateway.refresh();
      this.checkAccount(pilot);
      const scope: ReadingPilotState['scope'] = [pilot.reader, pilot.bookId];
      const state: ReadingPilotState = await this.db.readingPilot.get(scope) ?? { scope, seen: {}, published: {}, pending: [] };
      if (!state.migration) {
        state.migration = { imported: false };
        await this.db.readingPilot.put(state);
      }
      await this.migrate(pilot, state);
    });
  }

  private async migrate(pilot: ReadingPilotSelection, state: ReadingPilotState): Promise<boolean> {
    const migration = state.migration!;
    if (!migration.imported) {
      // Pending operations are retained in the old store. Reapply their local values with
      // their original timestamps, never replacing a newer local record with an older edit.
      await this.db.transaction('rw', this.db.readingPilot, this.db.positions, this.db.annotations, async () => {
        this.checkAccount(pilot);
        for (const edit of state.pending) {
          if (edit.record.bookId === pilot.bookId) await this.apply(state, { ...edit.record, writerId: this.deviceId });
        }
        await this.db.readingPilot.put(state);
      });
      for (let pageNumber = 0; pageNumber < 4; pageNumber++) {
        this.checkAccount(pilot);
        const pullingChanges = migration.cursor?.kind === 'changes';
        try {
          const page = await this.gateway.readReadingPage(migration.cursor);
          const drained = pullingChanges && !page.hasMore;
          await this.db.transaction('rw', this.db.readingPilot, this.db.positions, this.db.annotations, this.db.syncState, async () => {
            this.checkAccount(pilot);
            for (const rec of page.entries) if (rec.bookId === pilot.bookId) await this.apply(state, rec);
            migration.cursor = page.cursor;
            if (drained) {
              const positions = await this.db.positions.where('bookId').equals(pilot.bookId).toArray();
              const annotations = await this.db.annotations.where('bookId').equals(pilot.bookId).toArray();
              const shards = new Set([
                ...positions.map(rec => shardFor('positions', rec as unknown as SyncRecord)),
                ...annotations.map(rec => shardFor('annotations', rec as unknown as SyncRecord)),
              ]);
              for (const shard of shards) {
                const previous = await this.db.syncState.get(shard);
                await this.db.syncState.put({ ...previous, shard, dirty: true, dirtyVersion: (previous?.dirtyVersion ?? 0) + 1 });
              }
              migration.shards = [...shards];
              migration.imported = true;
            }
            await this.db.readingPilot.put(state);
          });
          if (drained) break;
        } catch (error) {
          if (!(error instanceof ReadingPilotHttpError) || error.status !== 410 || !migration.cursor) throw error;
          delete migration.cursor;
          await this.db.readingPilot.put(state);
        }
      }
      if (!migration.imported) {
        this.statusSignal.set('Pilot migration is importing journal pages. Local edits remain saved.');
        this.schedule(250);
        return false;
      }
    }
    this.checkAccount(pilot);
    // A crash before this step leaves migration.imported durable, so the next run completes
    // the transition without appending another pilot operation. Ordinary shard sync owns all records now.
    setDevicePref<ReadingPilotSelection | null>(readingPilotPreference, null);
    if (this.selection()) throw new Error('Pilot migration is saved, but the selection could not be cleared. Try again.');
    await this.shardSync.syncNow();
    const pending = await this.db.syncState.bulkGet(migration.shards ?? []);
    this.statusSignal.set(pending.some(shard => !shard?.remoteId || shard.dirty || shard.error)
      ? 'Pilot data imported locally. Standard sync is waiting to confirm its upload.'
      : 'Pilot data imported and standard shard sync confirmed.');
    return true;
  }

  syncNow(): Promise<void> {
    return this.inFlight ??= this.run().finally(() => { this.inFlight = undefined; });
  }

  private selection(): ReadingPilotSelection | null {
    if (this.auth.state() === 'signed-out') return null;
    return selectedReadingPilot(this.auth.profile()?.email);
  }

  private settleTime(kind: 'position' | 'annotation'): number {
    return this.config.num(kind === 'position' ? 'sync.readingPilot.positionDelayMs' : 'sync.readingPilot.annotationUndoMs');
  }

  private schedule(delay: number): void {
    if (!this.started) return;
    const at = this.clock.now() + delay;
    if (at >= this.deadline) return;
    clearTimeout(this.timer);
    this.deadline = at;
    this.timer = setTimeout(() => {
      this.deadline = Infinity;
      if (this.inFlight) this.rerun = true;
      else void this.syncNow();
    }, delay);
  }

  private async run(): Promise<void> {
    const pilot = this.selection();
    if (!pilot || document.visibilityState !== 'visible' || !navigator.onLine || !navigator.locks) return;
    const untilAllowed = this.blockedUntil - this.clock.now();
    if (untilAllowed > 0) { this.schedule(untilAllowed); return; }
    let next = this.config.num('sync.readingPilot.pollSec') * 1000;
    try {
      await navigator.locks.request('iqra-dev-reading-sync', { ifAvailable: true }, async lock => {
        if (!lock) return;
        if (this.gateway.email() !== pilot.email) await this.gateway.refresh();
        this.checkAccount(pilot);
        const state = await this.db.readingPilot.get([pilot.reader, pilot.bookId]);
        if (state?.migration) {
          if (!await this.migrate(pilot, state)) next = Math.min(next, 250);
        } else {
          next = Math.min(next, await this.sync(pilot));
        }
      });
      this.failures = 0;
    } catch (error) {
      this.statusSignal.set(error instanceof ReadingPilotHttpError ? error.message : 'Reading sync is waiting. Local edits are saved.');
      if (error instanceof ReadingPilotHttpError && error.status === 401) {
        try { await this.gateway.refresh(); } catch { /* Wait for a renewed Dev session. */ }
      }
      next = Math.min(next, 2000 * 2 ** Math.min(this.failures++, 7));
      if (error instanceof ReadingPilotHttpError && error.retryAfterMs > 0) {
        this.blockedUntil = this.clock.now() + error.retryAfterMs;
        next = Math.max(next, error.retryAfterMs);
      }
    } finally {
      this.schedule(this.rerun ? Math.min(next, 250) : next);
      this.rerun = false;
    }
  }

  private checkAccount(pilot: ReadingPilotSelection): void {
    if (this.selection()?.reader !== pilot.reader || this.gateway.email() !== pilot.email
      || this.gateway.readingPilotReference() !== pilot.reader) throw new Error('The pilot account changed.');
  }

  private async sync(pilot: ReadingPilotSelection): Promise<number> {
    const scope: ReadingPilotState['scope'] = [pilot.reader, pilot.bookId];
    const state = await this.db.transaction('rw', this.db.readingPilot, this.db.positions, this.db.annotations, async () => {
      this.checkAccount(pilot);
      const current = await this.db.readingPilot.get(scope) ?? { scope, seen: {}, published: {}, pending: [] };
      const [positions, annotations] = await Promise.all([
        this.db.positions.where('bookId').equals(pilot.bookId).toArray(),
        this.db.annotations.where('bookId').equals(pilot.bookId).toArray(),
      ]);
      for (const rec of [...positions, ...annotations]) this.capture(current, rec, pilot.startedAt);
      await this.db.readingPilot.put(current);
      return current;
    });
    for (const edit of state.pending.filter(p => !p.rejected && p.dueAt <= this.clock.now()).slice(0, 10)) {
      this.checkAccount(pilot);
      edit.dispatched = true;
      state.published[recordKey(edit.record)] = true;
      await this.db.readingPilot.put(state);
      try {
        await this.gateway.appendReading(edit.record);
        this.checkAccount(pilot);
        state.pending = state.pending.filter(p => p !== edit);
      } catch (error) {
        if (!(error instanceof ReadingPilotHttpError) || (error.status !== 400 && error.status !== 413)) throw error;
        edit.rejected = true;
      }
      await this.db.readingPilot.put(state);
    }
    for (let pageNumber = 0; pageNumber < 4; pageNumber++) {
      this.checkAccount(pilot);
      try {
        const page = await this.gateway.readReadingPage(state.cursor);
        await this.db.transaction('rw', this.db.readingPilot, this.db.positions, this.db.annotations, async () => {
          this.checkAccount(pilot);
          for (const rec of page.entries) {
            if (rec.bookId === pilot.bookId) {
              await this.apply(state, rec);
              state.published[recordKey(rec)] = true;
            }
          }
          state.cursor = page.cursor;
          await this.db.readingPilot.put(state);
        });
        const rejected = state.pending.filter(edit => edit.rejected).length;
        this.statusSignal.set('Gateway revision ' + page.revision + '.' +
          (rejected ? ' Edits saved locally that the Gateway could not accept: ' + rejected + '.' : ''));
        if (!page.hasMore) break;
        if (pageNumber === 3) return 250;
      } catch (error) {
        if (!(error instanceof ReadingPilotHttpError) || error.status !== 410 || !state.cursor) throw error;
        delete state.cursor;
        await this.db.readingPilot.put(state);
      }
    }
    return Math.min(...state.pending.filter(p => !p.rejected).map(p => Math.max(250, p.dueAt - this.clock.now())));
  }

  private capture(state: ReadingPilotState, rec: Position | Annotation, startedAt: number): void {
    if (rec.deviceId !== this.deviceId || rec.updatedAt < startedAt) return;
    const value = readingValue(rec);
    if (!value) return;
    const key = recordKey(value);
    const fingerprint = JSON.stringify(value);
    const previous = state.seen[key];
    if (previous === fingerprint) return;
    const retained = state.pending.filter(entry => (entry.dispatched && !entry.rejected) || !sameRecord(entry, value));
    state.seen[key] = fingerprint;
    // An initial create followed by undo before its first dispatch needs no remote tombstone.
    if (!value.deleted || state.published[key]) {
      retained.push({ record: { ...value, opId: newId() }, dueAt: rec.updatedAt + this.settleTime(value.kind), dispatched: false });
    }
    state.pending = retained;
  }

  private async apply(state: ReadingPilotState, rec: ReadingPilotRecord): Promise<void> {
    if (typeof rec.recordId !== 'string' || typeof rec.writerId !== 'string' || !Number.isSafeInteger(rec.modifiedAt)
      || typeof rec.deleted !== 'boolean') {
      throw new Error('Invalid reading record.');
    }
    const meta = { updatedAt: rec.modifiedAt, deviceId: rec.writerId, deleted: rec.deleted };
    if (rec.kind === 'position') {
      const id = rec.bookId + ':' + rec.writerId;
      if (state.positionReset && !wins({ id, ...meta }, { id, ...state.positionReset })) return;
      if (rec.deleted) {
        state.positionReset = { updatedAt: meta.updatedAt, deviceId: meta.deviceId };
        const positions = await this.db.positions.where('bookId').equals(rec.bookId).toArray();
        for (const existing of positions) {
          if (!wins({ id, ...meta }, existing)) continue;
          const removed = { ...existing, ...meta, deleted: true };
          await this.db.positions.put(removed);
          if (existing.deviceId === this.deviceId) state.seen[recordKey(rec)] = JSON.stringify(readingValue(removed));
        }
      } else {
        const current = await this.db.positions.get(id);
        if (current && !wins({ id, ...meta }, current)) return;
        if (rec.payload?.format !== 'pdf' || !Number.isSafeInteger(rec.payload.page) || rec.payload.page < 1) {
          throw new Error('Invalid PDF position.');
        }
        const { page, offset = 0, zoom = 1, view = 'page' } = rec.payload;
        await this.db.positions.put({ id, bookId: rec.bookId, page, offset, zoom, view, ...meta });
      }
    } else if (rec.kind === 'annotation') {
      const id = rec.recordId;
      const current = await this.db.annotations.get(id);
      if (current && (current.bookId !== rec.bookId || !wins({ id, ...meta }, current))) return;
      if (rec.deleted) {
        await this.db.annotations.put({ type: 'highlight', tags: [], createdAt: rec.modifiedAt, ...current, id, bookId: rec.bookId, ...meta });
      } else {
        if ((rec.payload?.type !== 'highlight' && rec.payload?.type !== 'note') || !Array.isArray(rec.payload.tags)) {
          throw new Error('Invalid PDF annotation.');
        }
        await this.db.annotations.put({ ...rec.payload, id, bookId: rec.bookId, ...meta });
      }
    }
  }
}

function sameRecord(entry: PendingReadingEdit, record: { kind: string; recordId: string }): boolean {
  return recordKey(entry.record) === recordKey(record);
}

function recordKey(record: { kind: string; recordId: string }): string {
  return record.kind + ':' + record.recordId;
}
