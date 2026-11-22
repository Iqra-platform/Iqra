import { Injectable, computed, signal } from '@angular/core';

export type ReleaseUpdate = { kind: 'web'; install: () => void } | { kind: 'android'; version: string };

@Injectable({ providedIn: 'root' })
export class UpdateNotice {
  private readonly available = signal<ReleaseUpdate | null>(null);
  private readonly dismissed = signal(false);
  readonly update = this.available.asReadonly();
  readonly show = computed(() => this.available() !== null && !this.dismissed());

  offer(update: ReleaseUpdate): void {
    const previous = this.available();
    if (previous?.kind === 'android' && update.kind === 'android' && previous.version === update.version) return;
    if (previous?.kind === 'web' && update.kind === 'web') return;
    this.available.set(update);
    this.dismissed.set(false);
  }

  later(): void {
    this.dismissed.set(true);
  }
}
