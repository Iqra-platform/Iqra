import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { STATS_COPY } from './stats-copy';

export interface DonutSlice {
  /** Stable key for tracking. */
  key: string;
  label: string;
  /** Whole percent. */
  pct: number;
  /** Any CSS colour, usually a token. */
  color: string;
  /** For "Other": how many groups it holds. Its row then opens them into slices of their own. */
  count?: number;
}

const R = 40;
const C = 2 * Math.PI * R;

/**
 * A small SVG donut with its legend. The legend carries the numbers for screen readers, so the ring is decorative.
 * Slices run clockwise from the top; in RTL the ring is mirrored so it reads from the start edge.
 * Every legend row follows the UI direction; each label is isolated in a <bdi>, so Arabic and English titles mix
 * without one row aligning to the other side. Tapping "Other" asks the page to show its groups as slices of their
 * own; "Group small ones" then folds them back.
 */
@Component({
  selector: 'iqra-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dist">
      <svg class="ring" viewBox="0 0 100 100" width="104" height="104" aria-hidden="true">
        <circle cx="50" cy="50" [attr.r]="r" class="track" />
        @for (a of arcs(); track a.key) {
          <circle cx="50" cy="50" [attr.r]="r" class="arc" [style.stroke]="a.color" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" />
        }
      </svg>
      <ul class="leg">
        @for (s of slices(); track s.key) {
          <li>
            @if (s.key === 'other' && s.count) {
              <button type="button" class="row" data-testid="donut-other" [attr.aria-label]="copy.showOther(s.count)" (click)="expand.emit()">
                <span class="dot" [style.background]="s.color"></span>
                <span class="n" [attr.title]="s.label"><bdi>{{ s.label }}</bdi></span>
                <span class="chev" aria-hidden="true"></span>
                <span class="p">{{ s.pct }}%</span>
              </button>
            } @else {
              <div class="row-line">
                <span class="dot" [style.background]="s.color"></span>
                <span class="n" [attr.title]="s.label"><bdi>{{ s.label }}</bdi></span>
                <span class="p">{{ s.pct }}%</span>
              </div>
              <i class="mini-bar" aria-hidden="true"><i [style.width.%]="s.pct" [style.background]="s.color"></i></i>
            }
          </li>
        }
      </ul>
    </div>
    @if (expanded()) {
      <button type="button" class="group-small" data-testid="donut-group" (click)="collapse.emit()">{{ copy.groupSmall }}</button>
    }
  `,
  styles: `
    :host { display: block; }
    .dist { display: flex; align-items: center; gap: 16px; }
    .ring { flex: none; transform: rotate(-90deg); }
    :host-context([dir="rtl"]) .ring { transform: rotate(-90deg) scaleY(-1); }
    .track { fill: none; stroke: var(--surface-2); stroke-width: 16; }
    .arc { fill: none; stroke-width: 16; }
    .leg { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 0; display: grid; gap: 10px; font-size: 13.5px; }
    .leg li { display: grid; gap: 4px; min-width: 0; }
    .row-line, .row { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .row { width: 100%; padding: 3px 0; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
    .row:hover { background: var(--surface-2); }
    .row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .mini-bar { display: block; height: 4px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
    .mini-bar > i { display: block; height: 100%; border-radius: inherit; }
    :host-context([data-wide-web]) .dist {
      flex-direction: column;
      align-items: stretch;
      gap: 18px;
    }
    :host-context([data-wide-web]) .ring {
      width: 132px;
      height: 132px;
      align-self: center;
    }
    .chev { flex: none; width: 7px; height: 7px; margin-inline-end: 2px; border-bottom: 1.5px solid var(--muted); border-right: 1.5px solid var(--muted); transform: rotate(45deg); }
    .group-small { display: block; margin: 12px 0 0; margin-inline-start: auto; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: none; color: var(--accent); font: 600 12.5px var(--ui); cursor: pointer; }
    .group-small:hover { background: var(--surface-2); }
    .group-small:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .dot { flex: none; width: 10px; height: 10px; border-radius: 50%; }
    .n { flex: 1; min-width: 0; text-align: start; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .p { flex: none; color: var(--muted); font-variant-numeric: tabular-nums; }
  `,
})
export class DonutComponent {
  readonly slices = input<DonutSlice[]>([]);

  protected readonly r = R;
  /** True while "Other" is opened into its own slices: shows the action that groups them again. */
  readonly expanded = input(false);
  readonly expand = output<void>();
  readonly collapse = output<void>();
  protected readonly copy = STATS_COPY.split;

  protected readonly arcs = computed(() => {
    let start = 0;
    return this.slices()
      .filter((s) => s.pct > 0)
      .map((s) => {
        const len = (s.pct / 100) * C;
        // A hair of gap between slices, unless one slice fills the ring.
        const gap = s.pct >= 100 ? 0 : Math.min(1.2, len / 2);
        const arc = { key: s.key, color: s.color, dash: `${len - gap} ${C - len + gap}`, offset: -start };
        start += len;
        return arc;
      });
  });
}
