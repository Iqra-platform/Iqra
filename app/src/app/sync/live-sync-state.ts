import { Injectable, signal } from '@angular/core';

export type LiveMode = 'solo' | 'live' | 'fallback-poll';

/** Shared in-memory coordination between the Gateway transport, scheduler and live connection. */
@Injectable({ providedIn: 'root' })
export class LiveSyncState {
  readonly mode = signal<LiveMode>('solo');
  readonly presence = signal<{ accountId: string; peers: number } | null>(null);

  observe(accountId: string, value: string | null): void {
    if (value !== null && /^\d{1,2}$/.test(value)) this.presence.set({ accountId, peers: Number(value) });
  }
}
