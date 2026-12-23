import { describe, expect, it } from 'vitest';
import { NUMBER_SPECS, NumberKey } from '../core/remote-config';
import { EventWindow, ShardDeadlines, autoAllowance, manualAllowance, retryDelayMs, syncClassOf, timingFor } from './sync-policy';

const defaults = (key: NumberKey): number => NUMBER_SPECS[key].def;
const memoryWindow = (): EventWindow => {
  let saved: number[] = [];
  return new EventWindow(() => saved, (t) => (saved = [...t]));
};

describe('sync policy', () => {
  it('maps every table to its data class', () => {
    expect(syncClassOf('annotations')).toBe('annotations');
    expect(['positions', 'readMarks', 'sessions'].map((t) => syncClassOf(t as never))).toEqual(['readingState', 'readingState', 'readingState']);
    expect(['books', 'categories', 'upNext'].map((t) => syncClassOf(t as never))).toEqual(['library', 'library', 'library']);
    expect(['settings', 'goals'].map((t) => syncClassOf(t as never))).toEqual(['settings', 'settings']);
    expect(syncClassOf('review')).toBe('review');
    expect(syncClassOf('readingImports')).toBe('imports');
  });

  it('a shard is due at the earliest deadline among its classes; debounce is capped by max wait', () => {
    const d = new ShardDeadlines();
    expect(d.note('book-x.json', 'readingState', { debounceMs: 900_000, maxWaitMs: 900_000 }, 0)).toBe(900_000);
    expect(d.note('book-x.json', 'annotations', { debounceMs: 120_000, maxWaitMs: 600_000 }, 60_000)).toBe(180_000);
    // Steady changes push the debounce but never past first change + max wait.
    expect(d.note('book-x.json', 'annotations', { debounceMs: 120_000, maxWaitMs: 600_000 }, 590_000)).toBe(660_000);
    expect(d.isDue('book-x.json', 659_999)).toBe(false);
    expect(d.isDue('other.json', 0)).toBe(true);
    d.clear('book-x.json');
    expect(d.earliest()).toBeUndefined();
  });

  it('manual sync: cooldown, then hourly and daily counts', () => {
    const w = memoryWindow();
    expect(manualAllowance(w, 0, defaults).allowed).toBe(true);
    w.record(0);
    expect(manualAllowance(w, 10_000, defaults)).toEqual({ allowed: false, at: 30_000 });
    for (let i = 1; i < 6; i++) w.record(i * 60_000);
    // Six presses in the hour: the next is allowed when the first leaves the window.
    expect(manualAllowance(w, 400_000, defaults)).toEqual({ allowed: false, at: 3_600_000 });
  });

  it('automatic passes keep to the hourly budget', () => {
    const w = memoryWindow();
    for (let i = 0; i < 30; i++) w.record(i * 1000);
    expect(autoAllowance(w, 31_000, defaults).allowed).toBe(false);
    expect(autoAllowance(w, 3_600_001, defaults).allowed).toBe(true);
  });

  it('retries back off exponentially with jitter up to the cap', () => {
    const mid = (): number => 0.5;
    expect([0, 1, 2, 3].map((n) => retryDelayMs(n, defaults, mid))).toEqual([2000, 4000, 8000, 16000]);
    expect(retryDelayMs(20, defaults, mid)).toBe(300_000);
    expect(retryDelayMs(0, defaults, () => 0)).toBe(1400);
    expect(retryDelayMs(0, defaults, () => 1)).toBe(2600);
  });
});

it('retimes pending positions and annotations in live mode and restores solo deadlines', () => {
  const rec = { id: 'fixture', deviceId: 'local', updatedAt: 1000, deleted: false };
  const deadlines = new ShardDeadlines();
  const solo = timingFor('readingState', 'positions', rec, defaults);
  const live = timingFor('readingState', 'positions', rec, defaults, true);
  expect(live.debounceMs).toBe(5000);
  expect(timingFor('annotations', 'annotations', rec, defaults, true).debounceMs).toBe(2000);
  deadlines.note('positions.json', 'readingState', solo, 1000, live);
  expect(deadlines.earliest()).toBe(901000);
  deadlines.retime(true);
  expect(deadlines.earliest()).toBe(6000);
  deadlines.retime(false);
  expect(deadlines.earliest()).toBe(901000);
});