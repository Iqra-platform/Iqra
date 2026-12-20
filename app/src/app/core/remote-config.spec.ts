import deployed from '../../../public/config/v1.json';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { devicePrefKey } from './device-prefs';
import { FLAG_DEFAULTS, NUMBER_SPECS, RemoteConfig, isConfigDoc, resolveConfig } from './remote-config';

const web = { platform: 'web' as const, appVersion: '1.11.6' };

describe('remote config', () => {
  beforeEach(() => localStorage.removeItem(devicePrefKey('remoteConfig')));
  afterEach(() => vi.restoreAllMocks());

  it('clamps numbers to their safe range and drops unknown keys and wrong types', () => {
    const values = resolveConfig(
      { schema: 1, version: 'v', values: { 'sync.manual.perHour': 10_000, 'sync.poll.visibleSec': 1, 'sync.enabled': 'no', 'made.up': 5 } },
      web,
    );
    expect(values).toEqual({ 'sync.manual.perHour': NUMBER_SPECS['sync.manual.perHour'].max, 'sync.poll.visibleSec': 60 });
  });

  it('clamps the Gateway focus staleness independently of direct Drive', () => {
    expect(resolveConfig({ schema: 1, version: 'v', values: { 'sync.focusStaleSec': 1, 'sync.staleSec': 120 } }, web))
      .toEqual({ 'sync.focusStaleSec': 5, 'sync.staleSec': 120 });
    expect(resolveConfig({ schema: 1, version: 'v', values: { 'sync.focusStaleSec': 1000 } }, web))
      .toEqual({ 'sync.focusStaleSec': 300 });
    expect(NUMBER_SPECS['sync.focusStaleSec'].def).toBe(15);
  });
  it('applies rules in order by platform and app version', () => {
    const doc = {
      schema: 1 as const,
      version: 'v',
      values: { 'sync.manual.perDay': 20 },
      rules: [
        { platform: 'android', values: { 'sync.manual.perDay': 10 } },
        { maxAppVersion: '1.11.5', values: { 'sync.enabled': false } },
        { minAppVersion: '1.11.6', values: { 'transfer.uploads.enabled': false } },
      ],
    };
    expect(resolveConfig(doc, web)).toEqual({ 'sync.manual.perDay': 20, 'transfer.uploads.enabled': false });
    expect(resolveConfig(doc, { platform: 'android', appVersion: '1.11.4' })).toEqual({ 'sync.manual.perDay': 10, 'sync.enabled': false });
  });

  it('rejects documents that are not schema 1', () => {
    expect(isConfigDoc({ schema: 2, version: 'v' })).toBe(false);
    expect(isConfigDoc({ schema: 1 })).toBe(false);
    expect(isConfigDoc({ schema: 1, version: 'v', values: [] })).toBe(false);
    expect(isConfigDoc({ schema: 1, version: 'v' })).toBe(true);
  });

  it('starts from bundled defaults, keeps a fetched document as last-known-good, and ignores a bad one', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ schema: 1, version: 'a', values: { 'sync.staleSec': 600 } })));
    const config = TestBed.inject(RemoteConfig);
    expect(config.num('sync.staleSec')).toBe(NUMBER_SPECS['sync.staleSec'].def);
    expect(config.flag('sync.enabled')).toBe(FLAG_DEFAULTS['sync.enabled']);
    await config.refresh();
    expect(config.num('sync.staleSec')).toBe(600);
    expect(fetchMock).toHaveBeenCalledWith('/config/v1.json', expect.objectContaining({ cache: 'no-cache' }));

    fetchMock.mockResolvedValueOnce(new Response('not json'));
    await config.refresh();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await config.refresh();
    expect(config.num('sync.staleSec')).toBe(600);
    expect(config.version()).toBe('a');

    // A new start on this device reads the stored document before any fetch.
    TestBed.resetTestingModule();
    expect(TestBed.inject(RemoteConfig).num('sync.staleSec')).toBe(600);
  });

  it('the deployed config file is valid and every value is inside its range', () => {
    const doc: unknown = deployed;
    expect(isConfigDoc(doc)).toBe(true);
    const raw = (doc as { values: Record<string, unknown> }).values;
    const resolved = resolveConfig(doc as never, web);
    for (const key of Object.keys(raw)) expect(resolved[key as keyof typeof resolved]).toBe(raw[key]);
  });
});
