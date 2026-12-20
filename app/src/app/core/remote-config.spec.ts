import deployed from '../../../public/config/v1.json';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { devicePrefKey } from './device-prefs';
import { GatewayDrive } from '../sync/gateway-drive';
import { FLAG_DEFAULTS, NUMBER_SPECS, RemoteConfig, configUrl, isConfigDoc, resolveConfig } from './remote-config';

const web = { platform: 'web' as const, appVersion: '1.11.6' };

describe('remote config', () => {
  beforeEach(() => localStorage.removeItem(devicePrefKey('remoteConfig')));
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('uses the public web config origin on Android independently of APK distribution', () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    vi.stubGlobal('IQRA_CONFIG_ORIGIN', undefined);
    vi.stubGlobal('IQRA_ANDROID_ORIGIN', 'https://downloads.example.test');
    expect(configUrl()).toBe('https://iqra.ibrahim0diab.workers.dev/config/v1.json');
    vi.stubGlobal('IQRA_CONFIG_ORIGIN', 'https://config.example.test');
    expect(configUrl()).toBe('https://config.example.test/config/v1.json');
    vi.stubGlobal('Capacitor', { isNativePlatform: () => false });
    expect(configUrl()).toBe('/config/v1.json');
  });

  it('fetches Android config without credentials and keeps its last-known-good values offline', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    vi.stubGlobal('IQRA_CONFIG_ORIGIN', 'https://config.example.test');
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    const config = TestBed.inject(RemoteConfig);
    await config.refresh();
    expect(config.version()).toBeNull();
    expect(config.flag('sync.enabled')).toBe(true);
    expect(config.num('sync.focusStaleSec')).toBe(15);
    fetchMock.mockResolvedValueOnce(Response.json({ schema: 1, version: 'android-1', values: {
      'sync.enabled': false, 'sync.focusStaleSec': 1000,
    }, rules: [{ platform: 'android', values: { 'sync.manual.perDay': 10 } }] }));
    await config.refresh();
    expect(fetchMock).toHaveBeenLastCalledWith('https://config.example.test/config/v1.json', expect.objectContaining({
      cache: 'no-cache', credentials: 'omit', redirect: 'error',
    }));
    expect(config.version()).toBe('android-1');
    expect(config.flag('sync.enabled')).toBe(false);
    expect(config.num('sync.focusStaleSec')).toBe(300);
    expect(config.num('sync.manual.perDay')).toBe(10);
    TestBed.resetTestingModule();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    const restarted = TestBed.inject(RemoteConfig);
    await restarted.refresh();
    expect(restarted.version()).toBe('android-1');
    expect(restarted.flag('sync.enabled')).toBe(false);
    expect(restarted.num('sync.focusStaleSec')).toBe(300);
  });

  it('handles Gateway version hints from 200 and 304 responses without blocking sync and throttles to 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
    let finishFetch!: (response: Response) => void;
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(new Promise<Response>((resolve) => { finishFetch = resolve; }))
      .mockResolvedValueOnce(Response.json({ schema: 1, version: 'v3', values: { 'sync.enabled': false } }));
    const config = TestBed.inject(RemoteConfig);
    config.apply({ schema: 1, version: 'v1', values: {} });
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ revision: 1, shards: {} }, { headers: { 'Iqra-Config-Version': 'v2' } }))
      .mockImplementation(async () => new Response(null, { status: 304, headers: { 'X-Iqra-Config-Version': 'v3' } }));
    const drive = new GatewayDrive({ accountId: () => 'synthetic-reader', request }, undefined, undefined, undefined,
      (version) => config.observeVersionHint(version));
    await expect(drive.listAppData()).resolves.toEqual([]);
    expect(config.version()).toBe('v1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const shared = config.refresh(); // Joins the pending hint fetch.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finishFetch(Response.json({ schema: 1, version: 'v2', values: {} }));
    await shared;
    expect(config.version()).toBe('v2');
    await drive.listAppData();
    await drive.listAppData();
    config.observeVersionHint('v2'); // An already-current hint cannot cancel the pending different version.
    await vi.advanceTimersByTimeAsync(29_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(config.version()).toBe('v3');
    expect(config.flag('sync.enabled')).toBe(false);
    await drive.listAppData();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retains the last-known-good config after a failed hint refresh and retries a later hint within the bound', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(Response.json({ schema: 1, version: 'v2', values: { 'sync.enabled': true } }));
    const config = TestBed.inject(RemoteConfig);
    config.apply({ schema: 1, version: 'v1', values: { 'sync.enabled': false } });
    config.observeVersionHint('v2');
    await config.refresh();
    expect(config.version()).toBe('v1');
    expect(config.flag('sync.enabled')).toBe(false);
    config.observeVersionHint('v2');
    await vi.advanceTimersByTimeAsync(29_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(config.version()).toBe('v2');
    expect(config.flag('sync.enabled')).toBe(true);
  });
  it('coalesces a Gateway hint with a normal refresh, and cancels a redundant trailing check', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
    let finishFetch!: (response: Response) => void;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(new Promise<Response>((resolve) => { finishFetch = resolve; }));
    const config = TestBed.inject(RemoteConfig);
    const refreshing = config.refresh();
    config.observeVersionHint('v1');
    config.observeVersionHint('v1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finishFetch(Response.json({ schema: 1, version: 'v1', values: {} }));
    await refreshing;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(config.version()).toBe('v1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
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
