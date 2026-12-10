import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

export interface DonutSlice {
  /** Stable key for tracking. */
  key: string;
  label: string;
  /** Whole percent. */
  pct: number;
  /** Any CSS colour, usually a token. */
  color: string;
  /** For "Other": the groups it holds, shown when the row is opened. */
  members?: { key: string; label: string; pct: number }[];
}

const R = 40;
const C = 2 * Math.PI * R;

/**
 * A small SVG donut with its legend. The legend carries the numbers for screen readers, so the ring is decorative.
 * Slices run clockwise from the top; in RTL the ring is mirrored so it reads from the start edge.
 * Every legend row follows the UI direction; each label is isolated in a <bdi>, so Arabic and English titles mix
 * without one row aligning to the other side. An "Other" row opens to list the groups it holds.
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
          @if (s.members?.length) {
            <li class="other">
              <button type="button" class="row" data-testid="donut-other" [attr.aria-expanded]="open()" (click)="open.set(!open())">
                <span class="dot" [style.background]="s.color"></span>
                <span class="n" [attr.title]="s.label"><bdi>{{ s.label }}</bdi></span>
                <span class="chev" aria-hidden="true"></span>
                <span class="p">{{ s.pct }}%</span>
              </button>
              @if (open()) {
                <ul class="members" data-testid="donut-members">
                  @for (m of s.members; track m.key) {
                    <li><span class="n" [attr.title]="m.label"><bdi>{{ m.label }}</bdi></span>&ngsp;<span class="p">{{ m.pct > 0 ? m.pct : '<1' }}%</span></li>
                  }
                </ul>
              }
            </li>
          } @else {
            <li>
              <span class="dot" [style.background]="s.color"></span>
              <span class="n" [attr.title]="s.label"><bdi>{{ s.label }}</bdi></span>
              <span class="p">{{ s.pct }}%</span>
            </li>
          }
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
    .leg li, .row { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .row { width: 100%; padding: 3px 0; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
    .row:hover { background: var(--surface-2); }
    .row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .chev { flex: none; width: 7px; height: 7px; margin-inline-end: 2px; border-block-end: 1.5px solid var(--muted); border-inline-end: 1.5px solid var(--muted); transform: rotate(45deg); }
    .row[aria-expanded='true'] .chev { transform: rotate(-135deg); }
    .other { display: block; }
    .members { list-style: none; margin: 6px 0 0; padding: 0; padding-inline-start: 18px; display: grid; gap: 6px; font-size: 13px; color: var(--muted); }
    .dot { flex: none; width: 10px; height: 10px; border-radius: 50%; }
    .n { flex: 1; min-width: 0; text-align: start; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .p { flex: none; color: var(--muted); font-variant-numeric: tabular-nums; }
  `,
})
export class DonutComponent {
  readonly slices = input<DonutSlice[]>([]);

  protected readonly r = R;
  /** Whether the "Other" row is open. */
  protected readonly open = signal(false);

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
