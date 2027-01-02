import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { DayStat } from './aggregate';
import { STATS_COPY } from './stats-copy';
import { dayKey, weekStart, type WeekStartsOn } from './week';

const SLOT = 58; // px per bar: wider spacing so short charts fill wide web cleanly
const BAR = 28;
const HEIGHT = 152;
const LABEL_ROOM = 24;

export interface ChartBar {
  label: string;
  value: number;
  tooltip: string;
}

/** More than `threshold` daily bars become weekly bars (the day is the week's first day). Input is in day order. */
export function groupWeekly(days: DayStat[], weekStartsOn: WeekStartsOn = 6, threshold = 60): DayStat[] {
  if (days.length <= threshold) return days;
  const weeks = new Map<string, DayStat>();
  for (const d of days) {
    const [y, m, dd] = d.day.split('-').map(Number);
    const key = dayKey(weekStart(new Date(y, m - 1, dd).getTime(), weekStartsOn));
    const w = weeks.get(key);
    if (w) {
      w.pages += d.pages;
      w.ms += d.ms;
    } else {
      weeks.set(key, { day: key, pages: d.pages, ms: d.ms });
    }
  }
  return [...weeks.values()];
}

/** A plain SVG bar chart. Fluidly fills wide screens when <= 14 bars; scrolls sideways when there are many. */
@Component({
  selector: 'iqra-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shape(); as s) {
      <div class="scroll scroll-rail">
        <svg
          [class.fluid]="s.fluid"
          [attr.role]="interactive() ? 'group' : 'img'"
          [attr.aria-label]="label()"
          [attr.width]="s.width"
          [attr.height]="s.height"
          [attr.viewBox]="'0 0 ' + s.width + ' ' + s.height"
        >
          <line class="guide" x1="0" [attr.x2]="s.width" [attr.y1]="s.plot * 0.25" [attr.y2]="s.plot * 0.25" />
          <line class="guide" x1="0" [attr.x2]="s.width" [attr.y1]="s.plot * 0.625" [attr.y2]="s.plot * 0.625" />
          <line class="base" x1="0" [attr.x2]="s.width" [attr.y1]="s.plot" [attr.y2]="s.plot" />
          @for (b of s.bars; track $index) {
            <g [class.sel]="selected() === $index" [class.dim]="selected() !== null && selected() !== $index">
              @if (interactive()) {
                <rect
                  class="slot hit"
                  [attr.x]="b.x" y="0" [attr.width]="slot" [attr.height]="s.height" fill="transparent"
                  role="button" tabindex="0"
                  [attr.aria-label]="b.tooltip"
                  [attr.aria-pressed]="selected() === $index"
                  [attr.data-bar]="$index"
                  (click)="pick.emit($index)"
                  (keydown.enter)="pick.emit($index)"
                  (keydown.space)="$event.preventDefault(); pick.emit($index)"
                />
              } @else {
                <rect class="slot" [attr.x]="b.x" y="0" [attr.width]="slot" [attr.height]="s.height" fill="transparent" />
              }
              <rect class="bar" [attr.x]="b.x + (slot - bar) / 2" [attr.y]="b.y" [attr.width]="bar" [attr.height]="b.h" rx="6">
                <title>{{ b.tooltip }}</title>
              </rect>
              @if (b.showLabel) {
                <text class="lbl" [attr.x]="b.x + slot / 2" [attr.y]="s.height - 6" text-anchor="middle">{{ b.label }}</text>
              }
            </g>
          }
        </svg>
      </div>
    } @else {
      <p class="empty">{{ noData }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .scroll { overflow-x: auto; }
    svg { display: block; }
    :host-context([data-wide-web]) svg.fluid { width: 100%; height: auto; max-height: 210px; }
    .guide { stroke: var(--line); stroke-dasharray: 3 4; stroke-width: 1; pointer-events: none; }
    .base { stroke: var(--line-strong, var(--line)); stroke-width: 1; pointer-events: none; }
    .bar { fill: var(--accent); pointer-events: none; transition: opacity 140ms var(--ease-out), filter 140ms var(--ease-out); }
    .hit:hover ~ .bar { filter: brightness(1.08); }
    .lbl { pointer-events: none; fill: var(--muted); font: 600 11.5px var(--ui); }
    .hit { cursor: pointer; outline: none; }
    .hit:focus-visible { stroke: var(--accent); stroke-width: 2; }
    .dim .bar { opacity: .38; }
    .sel .lbl { fill: var(--fg); font-weight: 700; }
    .empty { margin: 8px 0; color: var(--muted); font-size: 14px; }
  `,
})
export class ChartComponent {
  readonly bars = input<ChartBar[]>([]);
  readonly unit = input<'pages' | 'time'>('pages');
  /** Accessible name for the chart. */
  readonly label = input('');
  /** Bars become buttons that emit their index. */
  readonly interactive = input(false);
  /** The picked bar's index, or null. */
  readonly selected = input<number | null>(null);
  readonly pick = output<number>();

  protected readonly noData = STATS_COPY.noData;
  protected readonly slot = SLOT;
  protected readonly bar = BAR;

  protected readonly shape = computed(() => {
    const bars = this.bars();
    const values = bars.map((b) => (Number.isFinite(b.value) && b.value > 0 ? b.value : 0));
    const max = Math.max(0, ...values);
    if (bars.length === 0 || max === 0) return null;
    const plot = HEIGHT - LABEL_ROOM;
    const every = bars.length <= 14 ? 1 : 7;
    return {
      width: bars.length * SLOT,
      height: HEIGHT,
      plot,
      fluid: bars.length <= 14,
      bars: bars.map((b, i) => {
        const h = values[i] === 0 ? 0 : Math.max(2, Math.round((values[i] / max) * (plot - 6)));
        return { x: i * SLOT, y: plot - h, h, label: b.label, tooltip: b.tooltip, showLabel: i % every === 0 };
      }),
    };
  });
}
