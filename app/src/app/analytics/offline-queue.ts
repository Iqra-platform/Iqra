import Dexie, { type Table } from 'dexie';
import type { EventName, Parameters } from './events';

export interface CapturedEvent {
  name: EventName;
  values: Parameters;
  capturedAt: number;
  offline: boolean;
}

interface Entry extends CapturedEvent {
  sequence?: number;
  scope: string;
}

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_EVENTS = 2000;
const BATCH_SIZE = 20;

export class OfflineAnalyticsQueue extends Dexie {
  declare events: Table<Entry, number>;

  constructor(name = 'iqra-analytics') {
    super(name);
    this.version(1).stores({ events: '++sequence,capturedAt,scope' });
  }

  async append(scope: string, event: CapturedEvent): Promise<void> {
    if (event.capturedAt <= Date.now() - MAX_AGE_MS) return;
    await Dexie.ignoreTransaction(() => this.transaction('rw', this.events, async () => {
      await this.expire();
      await this.events.add({ ...event, scope });
      const excess = await this.events.count() - MAX_EVENTS;
      if (excess > 0) await this.events.orderBy('sequence').limit(excess).delete();
    }));
  }

  async retain(scope: string): Promise<void> {
    await this.transaction('rw', this.events, async () => {
      await this.events.where('scope').notEqual(scope).delete();
      await this.expire();
    });
  }

  async drainBatch(scope: string, handOff: (event: CapturedEvent) => boolean): Promise<boolean> {
    return this.transaction('rw', this.events, async () => {
      await this.expire();
      const rows = await this.events.orderBy('sequence').filter((row) => row.scope === scope).limit(BATCH_SIZE).toArray();
      const sent: number[] = [];
      for (const row of rows) {
        if (!handOff(row)) break;
        sent.push(row.sequence!);
      }
      await this.events.bulkDelete(sent);
      return sent.length === BATCH_SIZE;
    });
  }

  private expire(): Promise<number> {
    return this.events.where('capturedAt').belowOrEqual(Date.now() - MAX_AGE_MS).delete();
  }
}
