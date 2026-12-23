import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { liveQuery } from 'dexie';
import { translate } from '../core/app-language';
import { CLOCK } from '../core/clock';
import { DB } from '../core/db';
import { DEVICE_ID } from '../core/ids';
import type { EpubLocation, Position } from '../core/models';
import { LiveSyncState } from '../sync/live-sync-state';

/** A newer remote position may be offered, but it never changes the open reader without an explicit Jump. */
@Component({
  selector: 'iqra-remote-position-hint',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hint(); as position) {
      <div class="hint">
        <span role="status">{{ message(position) }}</span>
        <button type="button" (click)="accept(position)">{{ jumpLabel }}</button>
        <button type="button" (click)="dismiss(position)">{{ dismissLabel }}</button>
      </div>
    }
  `,
  styles: `
    :host { position: absolute; z-index: 12; inset-block-start: var(--reader-header-h); inset-inline: 34px; pointer-events: none; display: flex; justify-content: center; }
    .hint { pointer-events: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-block-start: 6px; padding: 6px 10px; max-width: 420px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--ink) 18%, transparent); background: var(--paper); color: var(--ink); box-shadow: 0 2px 6px #0002; font: 13px var(--ui); }
    .hint span { flex: 1 1 150px; }
    button { min-height: 32px; color: inherit; background: transparent; border: 1px solid color-mix(in srgb, var(--ink) 22%, transparent); border-radius: 6px; padding: 3px 7px; cursor: pointer; font: inherit; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class RemotePositionHintComponent {
  readonly bookId = input.required<string>();
  readonly page = input.required<number>();
  readonly epub = input(false);
  readonly location = input<EpubLocation | undefined>();
  readonly jump = output<Position>();
  private readonly db = inject(DB);
  private readonly deviceId = inject(DEVICE_ID);
  private readonly live = inject(LiveSyncState);
  private readonly clock = inject(CLOCK);
  private readonly rows = signal<Position[]>([]);
  private readonly localAt = signal(0);
  private readonly dismissed = signal<string | null>(null);
  private previousPlace = '';
  protected readonly jumpLabel = translate('Jump', 'انتقال');
  protected readonly dismissLabel = translate('Dismiss', 'تجاهل');

  protected readonly hint = computed(() => {
    if (this.live.mode() === 'solo') return null;
    const bookId = this.bookId();
    const rows = this.rows().filter(record => record.bookId === bookId && !record.deleted);
    const own = rows.find(record => record.deviceId === this.deviceId);
    const position = rows.filter(record => record.deviceId !== this.deviceId)
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))[0];
    const location = this.location();
    if (!position || position.updatedAt <= Math.max(this.localAt(), own?.updatedAt ?? 0)
      || this.dismissed() === this.key(position)) return null;
    const different = position.page !== this.page() || (this.epub() && position.epub && location
      && (position.epub.path !== location.path || position.epub.offset !== location.offset));
    return different ? position : null;
  });

  constructor() {
    effect(() => {
      const location = this.location();
      const place = JSON.stringify([this.bookId(), this.page(), location?.path, location?.offset]);
      if (place !== this.previousPlace) {
        this.previousPlace = place;
        this.localAt.set(this.clock.now());
      }
    });
    effect(onCleanup => {
      const id = this.bookId();
      const active = this.live.mode() !== 'solo';
      untracked(() => this.rows.set([]));
      if (!active) return;
      const sub = liveQuery(() => this.db.positions.where('bookId').equals(id).toArray())
        .subscribe({ next: records => this.rows.set(records), error: () => this.rows.set([]) });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected accept(position: Position): void { this.dismiss(position); this.jump.emit(position); }
  protected dismiss(position: Position): void { this.dismissed.set(this.key(position)); }
  private key(position: Position): string { return position.id + ':' + position.updatedAt; }

  protected message(position: Position): string {
    return this.epub()
      ? translate(`Reached section ${position.page} on another device`, `وصلت إلى القسم ${position.page} على جهاز آخر`)
      : translate(`Reached page ${position.page} on another device`, `وصلت إلى صفحة ${position.page} على جهاز آخر`);
  }
}
