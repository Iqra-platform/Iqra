import { ChangeDetectionStrategy, Component } from '@angular/core';
import { communityAction } from '../analytics/events';
import { EditorialArtComponent } from '../ui/editorial-art.component';
import { COMMUNITY_COPY } from './community-copy';

/** The Community tab: calm Reading Circles preview, coming soon. Works offline; nothing talks to a server. */
@Component({
  selector: 'iqra-community-page',
  imports: [EditorialArtComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <h1>{{ c.title }}</h1>
        <p class="subtitle">{{ c.subtitle }}</p>
      </header>

      <section class="card" data-testid="community-panel" aria-labelledby="community-circles-heading">
        <div class="preview-layout">
          <div class="head">
            <span class="eyebrow">{{ c.preview }}</span>
            <span class="soon">{{ c.soon }}</span>
          </div>

          <ul class="examples" aria-hidden="true">
            @for (e of c.circles.examples; track e.title; let i = $index) {
              <li>
                <span class="thumb" [class.alt]="i === 1"></span>
                <span class="txt">
                  <b>{{ e.title }}</b>
                  <span>{{ e.meta }}</span>
                </span>
              </li>
            }
          </ul>

          <div class="soon-box">
            <iqra-art name="community" [width]="132" [height]="82" style="margin-bottom:10px" />
            <h2 id="community-circles-heading">{{ c.circles.heading }}</h2>
            <p>{{ c.circles.body }}</p>
          </div>
        </div>
      </section>

      <p class="privacy">{{ c.privacy }}</p>
    </section>
  `,
  styleUrl: './community.desktop.css',
  styles: `
    .page { padding: 22px var(--gutter) 28px; max-width: 720px; margin: 0 auto; }
    .page-head { margin-bottom: 16px; }
    h1 { margin: 0; font-family: var(--book); font-size: 28px; font-weight: 700; letter-spacing: -0.01em; }
    .subtitle { margin: 6px 0 0; color: var(--muted); font-size: 14.5px; line-height: 1.55; }
    .card {
      padding: 18px 20px 20px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface-elev, var(--surface)); box-shadow: var(--shadow-sm);
    }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .eyebrow { font-size: 12px; font-weight: 700; color: var(--accent); letter-spacing: .04em; text-transform: uppercase; }
    .soon {
      flex: none; padding: 3px 10px; border-radius: 999px;
      background: var(--accent-2-soft, var(--accent-soft)); color: var(--accent-2, var(--accent));
      font-size: 12px; font-weight: 700;
    }
    .examples { margin: 14px 0 0; padding: 0; list-style: none; display: grid; gap: 10px; opacity: .74; }
    .examples li {
      display: flex; align-items: center; gap: 12px; padding: 12px;
      border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface);
    }
    .thumb {
      flex: none; width: 34px; height: 46px; border-radius: 5px;
      background: linear-gradient(145deg, var(--accent), var(--accent-2, var(--accent)));
      box-shadow: inset 3px 0 0 rgba(0, 0, 0, .18);
    }
    .thumb.alt { background: linear-gradient(145deg, var(--cat-1), var(--accent)); }
    .txt { display: flex; flex-direction: column; gap: 3px; min-width: 0; font-size: 14px; }
    .txt span { color: var(--muted); font-size: 12.5px; line-height: 1.4; }
    .soon-box { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); text-align: center; }
    h2 { margin: 0 0 6px; font-family: var(--book); font-size: 19px; font-weight: 700; }
    .soon-box p { margin: 0 auto; max-width: 46ch; color: var(--muted); font-size: 14px; line-height: 1.6; }
    .privacy { margin: 14px 0 0; color: var(--muted); font-size: 13px; text-align: center; line-height: 1.5; }
  `,
})
export class CommunityPage {
  protected readonly c = COMMUNITY_COPY;
  constructor() { communityAction('tab_open'); }
}
