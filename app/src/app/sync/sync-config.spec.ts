import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SYNC_CONFIG, SyncConfigService, sanitizeSyncConfig } from './sync-config';

const json = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('sanitizeSyncConfig', () => {
  it('falls back to the defaults for anything that is not an object', () => {
    expect(sanitizeSyncConfig(null)).toEqual(DEFAULT_SYNC_CONFIG);
    expect(sanitizeSyncConfig('fast')).toEqual(DEFAULT_SYNC_CONFIG);
  });

  it('keeps valid values and ignores unknown keys and wrong types', () => {
    const config = sanitizeSyncConfig({ autoSync: false, pollMs: 600_000, uploads: 'no', extra: 1, contentFlushMs: '1' });
    expect(config.autoSync).toBe(false);
    expect(config.pollMs).toBe(600_000);
    expect(config.uploads).toBe(true);
    expect(config.contentFlushMs).toBe(DEFAULT_SYNC_CONFIG.contentFlushMs);
    expect(config).not.toHaveProperty('extra');
  });

  it('clamps numbers, so a bad file can neither flood Drive nor stall sync for hours', () => {
    const fast = sanitizeSyncConfig({ contentFlushMs: 0, progressFlushMs: 1, pollMs: 10, manualCooldownMs: -5 });
    expect(fast.contentFlushMs).toBe(5_000);
    expect(fast.progressFlushMs).toBe(30_000);
    expect(fast.pollMs).toBe(60_000);
    expect(fast.manualCooldownMs).toBe(5_000);
    const slow = sanitizeSyncConfig({ progressFlushMs: 1e12, fullCheckMs: Infinity });
    expect(slow.progressFlushMs).toBe(30 * 60_000);
    expect(slow.fullCheckMs).toBe(DEFAULT_SYNC_CONFIG.fullCheckMs);
  });

  it('never lets the slow poll be quicker than the normal poll', () => {
    expect(sanitizeSyncConfig({ pollMs: 20 * 60_000, slowPollMs: 5 * 60_000 }).slowPollMs).toBe(20 * 60_000);
  });
});

describe('SyncConfigService', () => {
  afterEach(() => {
    localStorage.removeItem('iqra.syncConfig');
    TestBed.resetTestingModule();
  });

  it('applies the remote file and keeps it for the next start', async () => {
    const service = TestBed.inject(SyncConfigService);
    await service.refresh(json({ pollMs: 600_000 }), 1);
    expect(service.config().pollMs).toBe(600_000);
    TestBed.resetTestingModule();
    expect(TestBed.inject(SyncConfigService).config().pollMs).toBe(600_000);
  });

  it('keeps the configuration in force when the file is missing, broken or unreachable', async () => {
    const service = TestBed.inject(SyncConfigService);
    await service.refresh(json({}, false), 1);
    await service.refresh(vi.fn(async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } }) as unknown as Response), 2);
    await service.refresh(vi.fn(async () => { throw new TypeError('offline'); }), 3);
    expect(service.config()).toEqual(DEFAULT_SYNC_CONFIG);
  });

  it('fetches at most once an hour after a success', async () => {
    const service = TestBed.inject(SyncConfigService);
    const fetchFn = json({});
    await service.refresh(fetchFn, 1);
    await service.refresh(fetchFn, 30 * 60_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await service.refresh(fetchFn, 61 * 60_000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
