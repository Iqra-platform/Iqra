import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface DonutSlice {
  /** Stable key for tracking. */
  key: string;
  label: string;
  /** Whole percent. */
  pct: number;
  /** Any CSS colour, usually a token. */
  color: string;
}

const R = 40;
const C = 2 * Math.PI * R;

/**
 * A small SVG donut with its legend. The legend carries the numbers for screen readers, so the ring is decorative.
 * Slices run clockwise from the top; in RTL the ring is mirrored so it reads from the start edge.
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
            <span class="dot" [style.background]="s.color"></span>
            <span class="n" dir="auto" [attr.title]="s.label">{{ s.label }}</span>
            <span class="p">{{ s.pct }}%</span>
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    :host { display: block; }
    .dist { display: flex; align-items: center; gap: 16px; }
    .ring { flex: none; transform: rotate(-90deg); }
    :host-context([dir="rtl"]) .ring { transform: rotate(-90deg) scaleY(-1); }
    .track { fill: none; stroke: var(--surface-2); stroke-width: 18; }
    .arc { fill: none; stroke-width: 18; }
    .leg { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 0; display: grid; gap: 8px; font-size: 14px; }
    .leg li { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .dot { flex: none; width: 10px; height: 10px; border-radius: 50%; }
    .n { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .p { flex: none; color: var(--muted); font-variant-numeric: tabular-nums; }
  `,
})
export class DonutComponent {
  readonly slices = input<DonutSlice[]>([]);

  protected readonly r = R;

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
