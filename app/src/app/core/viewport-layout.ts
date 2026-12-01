import { DestroyRef, DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { isNativeApp } from './platform';

/** Chooses a presentation for browser windows without changing the active route. */
@Injectable({ providedIn: 'root' })
export class ViewportLayout {
  private readonly wide = signal(false);
  readonly wideWeb = this.wide.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    const destroy = inject(DestroyRef);
    const query = isNativeApp() ? undefined : win?.matchMedia?.('(min-width: 1024px)');
    if (!query) return;

    this.wide.set(query.matches);
    const update = (event: MediaQueryListEvent) => this.wide.set(event.matches);
    query.addEventListener?.('change', update);
    destroy.onDestroy(() => query.removeEventListener?.('change', update));
  }
}
