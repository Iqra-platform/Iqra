import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { OfflineAnalyticsQueue, type CapturedEvent } from './offline-queue';

let queue: OfflineAnalyticsQueue;
afterEach(async () => {
  await queue.delete();
});

function checkpoint(seconds: number, capturedAt = Date.now()): CapturedEvent {
  return { name: 'iqra_activity', values: { foreground_seconds: seconds }, capturedAt, offline: true };
}

it('drains in sequence and keeps entries that were not handed off', async () => {
  queue = new OfflineAnalyticsQueue('iqra-analytics-test');
  await queue.append('guest', checkpoint(1));
  await queue.append('guest', checkpoint(2));
  await queue.append('guest', checkpoint(3));
  const handOff = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
  await queue.drainBatch('guest', handOff);
  expect(handOff.mock.calls.map(([event]) => event.values.foreground_seconds)).toEqual([1, 2]);
  const resumed = vi.fn<(event: CapturedEvent) => boolean>(() => true);
  await queue.drainBatch('guest', resumed);
  expect(resumed.mock.calls.map(([event]) => event.values['foreground_seconds'])).toEqual([2, 3]);
  expect(await queue.events.count()).toBe(0);
});

it('expires old events and removes entries from a previous account', async () => {
  queue = new OfflineAnalyticsQueue('iqra-analytics-test');
  await queue.append('first', checkpoint(1));
  await queue.append('second', checkpoint(2, Date.now() - 25 * 60 * 60 * 1000));
  await queue.append('second', checkpoint(3));
  await queue.retain('second');
  expect((await queue.events.toArray()).map(({ values }) => values['foreground_seconds'])).toEqual([3]);
});

it('bounds the persisted queue at 2,000 events', async () => {
  queue = new OfflineAnalyticsQueue('iqra-analytics-test');
  await queue.events.bulkAdd(Array.from({ length: 2000 }, () => ({ ...checkpoint(1), scope: 'guest' })));
  await queue.append('guest', checkpoint(2));
  expect(await queue.events.count()).toBe(2000);
  expect((await queue.events.orderBy('sequence').first())?.sequence).toBe(2);
});
