import { Injectable, InjectionToken, OnDestroy, effect, inject, signal, untracked } from '@angular/core';
import { COMMUNICATION_SESSION } from '../communication/communication';
import type { GatewayCapabilities } from '../communication/gateway-capabilities';
import { DEV_GATEWAY_CHECK } from '../../environments/dev-gateway';
import { RemoteConfig } from '../core/remote-config';
import { LiveSyncState } from './live-sync-state';
import { SyncEngine } from './sync-engine';

export const LIVE_SOCKET = new InjectionToken<(url: string) => WebSocket>('Live sync socket', {
  providedIn: 'root', factory: () => url => new WebSocket(url),
});

const pingMs = 45_000;
const connectTimeoutMs = 15_000;

/** Only concurrent, visible and entitled Gateway readers open a socket. Frames are invalidations, never records. */
@Injectable({ providedIn: 'root' })
export class LiveSyncService implements OnDestroy {
  private readonly session = inject(COMMUNICATION_SESSION, { optional: true });
  private readonly engine = inject(SyncEngine);
  private readonly config = inject(RemoteConfig);
  private readonly state = inject(LiveSyncState);
  private readonly makeSocket = inject(LIVE_SOCKET);
  private readonly visible = signal(document.visibilityState === 'visible');
  private readonly online = signal(navigator.onLine);
  private readonly started = signal(false);
  private account: string | null = null;
  private capabilities: GatewayCapabilities | null = null;
  private blockedCapability: GatewayCapabilities | null = null;
  private peers = 0;
  private generation = 0;
  private socket?: WebSocket;
  private connecting = false;
  private failures = 0;
  private lastPong = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private connectTimeout?: ReturnType<typeof setTimeout>;
  private keepalive?: ReturnType<typeof setInterval>;
  private grace?: ReturnType<typeof setTimeout>;
  private fallback?: ReturnType<typeof setTimeout>;
  private invalidation?: ReturnType<typeof setTimeout>;
  private observedPresence: ReturnType<LiveSyncState['presence']> = null;

  constructor() {
    effect(() => {
      if (!this.started()) return;
      const account = this.session?.accountId() ?? null;
      const capability = this.session?.capabilities?.() ?? null;
      const presence = this.state.presence();
      const enabled = this.visible() && this.online() && this.config.flag('sync.enabled');
      untracked(() => this.reconcile(account, capability, presence, enabled));
    });
  }

  start(): void {
    if (this.started() || !this.session) return;
    document.addEventListener('visibilitychange', this.visibilityChanged);
    window.addEventListener('online', this.networkChanged);
    window.addEventListener('offline', this.networkChanged);
    this.started.set(true);
  }

  private readonly visibilityChanged = (): void => {
    const visible = document.visibilityState === 'visible';
    this.visible.set(visible);
    if (!visible) {
      if (this.state.mode() !== 'solo') void this.engine.flushPending().catch(() => undefined);
      this.stop('background');
      this.peers = 0;
    }
  };

  private readonly networkChanged = (): void => {
    this.online.set(navigator.onLine);
    if (!navigator.onLine) { this.stop('offline'); this.peers = 0; }
  };

  private reconcile(account: string | null, capability: GatewayCapabilities | null,
    presence: ReturnType<LiveSyncState['presence']>, enabled: boolean): void {
    if (account !== this.account) {
      this.stop('account_changed');
      this.account = account;
      this.peers = 0;
      this.observedPresence = null;
      this.blockedCapability = null;
    }
    this.capabilities = capability;
    if (!enabled || !this.eligible()) {
      this.stop('inactive');
      this.peers = 0;
      this.observedPresence = presence;
      return;
    }
    if (presence !== this.observedPresence) {
      this.observedPresence = presence;
      this.peers = presence?.accountId === account ? presence.peers : 0;
    }
    this.updatePeers(this.peers);
  }

  private eligible(): boolean {
    return !!this.account && !!this.capabilities?.liveSwitch && this.capabilities.maxSocketsPerReader > 0
      && this.capabilities !== this.blockedCapability && this.visible() && this.online() && this.config.flag('sync.enabled');
  }

  private updatePeers(peers: number): void {
    this.peers = peers;
    if (!this.eligible()) return;
    if (peers > 0) {
      clearTimeout(this.grace);
      this.grace = undefined;
      if (!this.socket && !this.connecting && !this.retry && this.state.mode() !== 'fallback-poll') void this.connect();
    } else if (this.socket && this.state.mode() === 'live') {
      this.grace ??= setTimeout(() => { if (!this.peers) this.stop('solo_mode'); }, this.config.num('sync.live.soloGraceSec') * 1000);
    } else this.stop('solo_mode');
  }

  private async connect(): Promise<void> {
    if (!this.eligible() || !this.peers || this.connecting || this.socket || !this.session) return;
    const generation = this.generation;
    this.connecting = true;
    this.connectTimeout = setTimeout(() => this.failed(generation), connectTimeoutMs);
    try {
      const response = await this.session.request('/v1/sync/live-ticket', { method: 'POST' });
      if (!this.current(generation)) return;
      if (response.status === 401 || response.status === 403) {
        this.blockedCapability = this.capabilities;
        this.stop('unavailable');
        return;
      }
      if (!response.ok) throw new Error('Live ticket unavailable');
      const { ticket } = await response.json() as { ticket: unknown };
      if (!this.current(generation)) return;
      if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{32}$/.test(ticket)) throw new Error('Invalid live ticket');
      const url = new URL('/v1/sync/live', DEV_GATEWAY_CHECK.apiOrigin);
      url.protocol = 'wss:';
      url.searchParams.set('ticket', ticket);
      const ws = this.makeSocket(url.href);
      this.socket = ws;
      ws.onmessage = event => this.onMessage(generation, event.data);
      ws.onerror = () => this.failed(generation);
      ws.onclose = event => {
        if (!this.current(generation)) return;
        if (event.code === 4401 || event.code === 4403) {
          this.blockedCapability = this.capabilities;
          this.stop('unavailable');
          if (event.code === 4401) void this.engine.syncNow({ flush: false });
        } else this.failed(generation);
      };
    } catch { this.failed(generation); }
  }

  private current(generation: number): boolean {
    return generation === this.generation && this.eligible() && this.session?.accountId() === this.account;
  }

  private onMessage(generation: number, data: unknown): void {
    if (!this.current(generation) || typeof data !== 'string' || data.length > 8192) return;
    let frame: { type?: unknown; activePeers?: unknown; revision?: unknown; shards?: unknown };
    try { frame = JSON.parse(data); } catch { return; }
    if (!frame || typeof frame !== 'object') return;
    const validPeers = typeof frame.activePeers === 'number' && Number.isSafeInteger(frame.activePeers) && frame.activePeers >= 0 && frame.activePeers <= 20;
    if (frame.type === 'hello' && validPeers && Number.isSafeInteger(frame.revision)) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = undefined;
      this.connecting = false;
      this.failures = 0;
      this.state.mode.set('live');
      this.lastPong = Date.now();
      clearInterval(this.keepalive);
      this.keepalive = setInterval(() => {
        if (!this.current(generation)) return;
        if (Date.now() - this.lastPong > pingMs * 2) this.failed(generation);
        else if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('{"type":"ping"}');
      }, pingMs);
      this.updatePeers(frame.activePeers as number);
      this.requestPull();
    } else if (frame.type === 'pong') this.lastPong = Date.now();
    else if (frame.type === 'peers.changed' && validPeers) this.updatePeers(frame.activePeers as number);
    else if (frame.type === 'sync.changed' && this.state.mode() === 'live' && Number.isSafeInteger(frame.revision)) this.requestPull();
  }

  private requestPull(): void {
    // A batch may generate multiple invalidations. A single revision reconciliation is sufficient.
    this.invalidation ??= setTimeout(() => {
      this.invalidation = undefined;
      if (this.state.mode() === 'live' && this.eligible()) void this.engine.pullAfterCurrentPass().catch(() => undefined);
    }, 100);
  }

  private failed(generation: number): void {
    if (!this.current(generation)) return;
    this.disconnect('retry');
    if (!this.peers || !this.eligible()) { this.stop('inactive'); return; }
    if (++this.failures >= 2) {
      this.state.mode.set('fallback-poll');
      this.armFallback();
      return;
    }
    this.state.mode.set('solo');
    this.retry = setTimeout(() => { this.retry = undefined; void this.connect(); }, 1000 * (1 + Math.random()));
  }

  private armFallback(): void {
    clearTimeout(this.fallback);
    if (!this.eligible() || !this.peers || this.state.mode() !== 'fallback-poll') return;
    this.fallback = setTimeout(async () => {
      this.fallback = undefined;
      if (!this.eligible() || this.state.mode() !== 'fallback-poll') return;
      await this.engine.pullAfterCurrentPass().catch(() => undefined);
      this.armFallback();
    }, this.config.num('sync.live.fallbackPollSec') * 1000);
  }

  private disconnect(reason: string): void {
    this.generation++;
    this.connecting = false;
    clearTimeout(this.connectTimeout);
    clearTimeout(this.retry);
    clearTimeout(this.grace);
    clearTimeout(this.invalidation);
    clearInterval(this.keepalive);
    this.connectTimeout = this.retry = this.grace = this.invalidation = undefined;
    this.keepalive = undefined;
    const ws = this.socket;
    this.socket = undefined;
    if (ws) {
      ws.onmessage = ws.onclose = ws.onerror = null;
      try { ws.close(1000, reason); } catch { /* already closed */ }
    }
  }

  private stop(reason: string): void {
    this.disconnect(reason);
    clearTimeout(this.fallback);
    this.fallback = undefined;
    this.failures = 0;
    this.state.mode.set('solo');
  }

  ngOnDestroy(): void {
    this.started.set(false);
    this.stop('destroyed');
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    window.removeEventListener('online', this.networkChanged);
    window.removeEventListener('offline', this.networkChanged);
  }
}
