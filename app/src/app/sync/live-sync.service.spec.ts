import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMUNICATION_SESSION } from '../communication/communication';
import type { GatewayCapabilities } from '../communication/gateway-capabilities';
import { NUMBER_SPECS, RemoteConfig } from '../core/remote-config';
import { LIVE_SOCKET, LiveSyncService } from './live-sync.service';
import { LiveSyncState } from './live-sync-state';
import { SyncEngine } from './sync-engine';

class SocketFixture {
  readyState: number = WebSocket.OPEN;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => { this.readyState = WebSocket.CLOSED; });
  message(frame: object): void { this.onmessage?.({ data: JSON.stringify(frame) }); }
}

const subscriber: GatewayCapabilities = { plan: 'subscriber', liveSwitch: true, maxDevices: 10, maxSocketsPerReader: 10, devices: [] };
const free: GatewayCapabilities = { ...subscriber, plan: 'free', maxDevices: 5, maxSocketsPerReader: 0 };

describe('LiveSyncService', () => {
  let state: LiveSyncState;
  let service: LiveSyncService;
  const accountId = signal<string | null>('reader');
  const capabilities = signal<GatewayCapabilities | null>(subscriber);
  const request = vi.fn(async () => Response.json({ ticket: 'A'.repeat(22) + '.' + 'B'.repeat(32), expiresInSec: 60 }));
  const sockets: SocketFixture[] = [];
  const socket = vi.fn(() => { const ws = new SocketFixture(); sockets.push(ws); return ws as unknown as WebSocket; });
  const engine = { pullAfterCurrentPass: vi.fn(async () => undefined), flushPending: vi.fn(async () => undefined), syncNow: vi.fn(async () => undefined) };
  let visibility: DocumentVisibilityState;

  const settle = async () => { TestBed.tick(); await Promise.resolve(); await Promise.resolve(); await vi.advanceTimersByTimeAsync(0); TestBed.tick(); };
  const presence = async (peers: number) => { state.observe('reader', String(peers)); await settle(); };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    sockets.length = 0;
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    accountId.set('reader');
    capabilities.set(subscriber);
    TestBed.configureTestingModule({ providers: [
      { provide: COMMUNICATION_SESSION, useValue: { accountId, capabilities, request } },
      { provide: SyncEngine, useValue: engine },
      { provide: RemoteConfig, useValue: { flag: () => true, num: (key: keyof typeof NUMBER_SPECS) => NUMBER_SPECS[key].def } },
      { provide: LIVE_SOCKET, useValue: socket },
    ] });
    state = TestBed.inject(LiveSyncState);
    service = TestBed.inject(LiveSyncService);
    service.start();
    TestBed.tick();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps Free, solo and hidden readers socket-free, and uses a single socket for active peers', async () => {
    await presence(0);
    expect(request).not.toHaveBeenCalled();
    capabilities.set(free);
    await presence(1);
    expect(request).not.toHaveBeenCalled();
    capabilities.set(subscriber);
    await presence(1);
    expect(socket).toHaveBeenCalledOnce();
    sockets[0].message({ type: 'hello', revision: 1, activePeers: 1 });
    expect(state.mode()).toBe('live');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(sockets[0].send).toHaveBeenCalledWith('{"type":"ping"}');
    sockets[0].message({ type: 'pong' });
    await presence(1);
    expect(socket).toHaveBeenCalledOnce();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(sockets[0].close).toHaveBeenCalledWith(1000, 'background');
    expect(state.mode()).toBe('solo');
    expect(engine.flushPending).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(sockets[0].send).toHaveBeenCalledTimes(1);
  });

  it('coalesces invalidations and closes after the solo grace period', async () => {
    await presence(1);
    sockets[0].message({ type: 'hello', revision: 1, activePeers: 1 });
    sockets[0].message({ type: 'sync.changed', revision: 2, shards: ['positions.json'] });
    sockets[0].message({ type: 'sync.changed', revision: 3, shards: ['book-a.json'] });
    await vi.advanceTimersByTimeAsync(100);
    expect(engine.pullAfterCurrentPass).toHaveBeenCalledOnce();
    sockets[0].message({ type: 'peers.changed', activePeers: 0 });
    await vi.advanceTimersByTimeAsync(45_000);
    sockets[0].message({ type: 'pong' });
    await vi.advanceTimersByTimeAsync(45_000);
    sockets[0].message({ type: 'pong' });
    expect(state.mode()).toBe('live');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.mode()).toBe('solo');
    expect(sockets[0].close).toHaveBeenCalledWith(1000, 'solo_mode');
  });

  it('uses a visible-only fallback after two failures and stops on account switch', async () => {
    await presence(1);
    sockets[0].onerror?.();
    await vi.advanceTimersByTimeAsync(2000);
    expect(socket).toHaveBeenCalledTimes(2);
    sockets[1].onerror?.();
    expect(state.mode()).toBe('fallback-poll');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(engine.pullAfterCurrentPass).toHaveBeenCalledOnce();
    accountId.set('another-reader');
    await settle();
    expect(state.mode()).toBe('solo');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(engine.pullAfterCurrentPass).toHaveBeenCalledOnce();
    expect(socket).toHaveBeenCalledTimes(2);
  });
});
