import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { COMMUNITY_COPY } from './community-copy';

type View = 'circles' | 'leaderboard';

/** The Community tab: Circles and Leaderboard, both coming soon. Works offline; nothing here talks to a server. */
@Component({
  selector: 'iqra-community-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1>{{ c.title }}</h1>
      <div class="seg" role="tablist" [attr.aria-label]="c.views">
        @for (v of views; track v) {
          <button type="button" role="tab" [id]="'tab-' + v" [attr.aria-controls]="view() === v ? 'panel-' + v : null"
            [attr.aria-selected]="view() === v" [attr.tabindex]="view() === v ? 0 : -1" [attr.data-view]="v"
            (click)="view.set(v)" (keydown.arrowLeft)="flip()" (keydown.arrowRight)="flip()">{{ c[v].tab }}</button>
        }
      </div>
      <section class="card" role="tabpanel" [id]="'panel-' + view()" [attr.aria-labelledby]="'tab-' + view()" data-testid="community-panel">
        <div class="preview-layout">
        <div class="head">
          <h2>{{ c.previewTitle }}</h2>
          <span class="pill">{{ c.preview }}</span>
        </div>
        <ul class="examples" aria-hidden="true">
          @for (e of current().examples; track e.title) {
            <li><span class="thumb"></span><span class="txt"><b>{{ e.title }}</b><span>{{ e.meta }}</span></span></li>
          }
        </ul>
        <div class="soon-box">
          <span class="soon">{{ c.soon }}</span>
          <h3>{{ current().tab }}</h3>
          <p>{{ current().body }}</p>
        </div>
        </div>
      </section>
      <p class="privacy">{{ c.privacy }}</p>
    </section>
  `,
  styleUrl: './community.desktop.css',
  styles: `
    .page { padding: 20px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    h1 { margin: 0 0 12px; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .seg { display: flex; padding: 3px; border-radius: var(--radius-control); background: var(--surface-2); }
    .seg button { flex: 1; min-height: 40px; border: 0; border-radius: 9px; background: none; color: var(--muted); font: 500 14px var(--ui); cursor: pointer; }
    .seg button[aria-selected='true'] { background: var(--surface); color: var(--fg); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .08); }
    .seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .card { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    h2 { margin: 0; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .pill, .soon { flex: none; padding: 3px 8px; border-radius: 999px; background: var(--surface-2); color: var(--muted); font-size: 12px; font-weight: 600; }
    .examples { margin: 8px 0 0; padding: 0; list-style: none; opacity: .55; }
    .examples li { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); }
    .thumb { flex: none; width: 30px; height: 40px; border-radius: 4px; background: var(--surface-2); }
    .txt { display: flex; flex-direction: column; min-width: 0; font-size: 14px; }
    .txt span { color: var(--muted); font-size: 12px; }
    .soon-box { padding: 16px 4px 4px; text-align: center; }
    h3 { margin: 8px 0 4px; font-size: 17px; font-weight: 600; }
    .soon-box p { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.45; }
    .privacy { margin: 12px 0 0; color: var(--muted); font-size: 13px; text-align: center; }
  `,
})
export class CommunityPage {
  protected readonly c = COMMUNITY_COPY;
  protected readonly views: readonly View[] = ['circles', 'leaderboard'];
  protected readonly view = signal<View>('circles');
  protected readonly current = computed(() => this.c[this.view()]);

  /** Arrow keys move between the two tabs, as in any tab list. */
  protected flip(): void {
    const next: View = this.view() === 'circles' ? 'leaderboard' : 'circles';
    this.view.set(next);
    document.getElementById('tab-' + next)?.focus();
  }
}
