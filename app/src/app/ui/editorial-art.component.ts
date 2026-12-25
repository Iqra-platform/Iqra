import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type EditorialArtName = 'library' | 'notes' | 'review' | 'community';

/**
 * Original editorial spot illustrations crafted for Iqra's calm literary aesthetic.
 * Every shape resolves directly from active palette CSS custom properties (`--accent`, `--accent-2`,
 * `--surface`, `--line`, `--hl-yellow`) so art harmonizes across Warm Linen, Andalusian Emerald,
 * Reading Lamp, and Dark mode without extra image assets.
 */
@Component({
  selector: 'iqra-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (name()) {
      @case ('library') {
        <svg class="art" [attr.width]="width()" [attr.height]="height()" viewBox="0 0 160 116" fill="none" aria-hidden="true">
          <path d="M36 96A44 44 0 0 1 124 96Z" fill="var(--accent-2-soft, var(--accent-soft))" />
          <rect x="26" y="34" width="21" height="62" rx="4" fill="var(--accent)" fill-opacity=".72" />
          <path d="M29 44h15M29 86h15" stroke="var(--accent-fg)" stroke-opacity=".42" stroke-width="1.5" stroke-linecap="round" />
          <rect x="51" y="20" width="24" height="76" rx="4.5" fill="var(--accent)" />
          <path d="M55 32h16M55 37h10M55 84h16" stroke="var(--accent-fg)" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round" />
          <path d="M62 20v16l3.5-2.6L69 36V20" fill="var(--accent-2)" />
          <g transform="rotate(-7 88 96)">
            <rect x="79" y="36" width="20" height="60" rx="4" fill="var(--accent-2)" fill-opacity=".82" />
            <path d="M83 47h12M83 84h12" stroke="var(--accent-fg)" stroke-opacity=".45" stroke-width="1.5" stroke-linecap="round" />
          </g>
          <g transform="rotate(8 118 68)">
            <rect x="106" y="42" width="32" height="44" rx="5" fill="var(--surface-elev, var(--surface))" stroke="var(--line-strong, var(--line))" stroke-width="1.8" />
            <rect x="112" y="52" width="20" height="8" rx="2.5" fill="var(--hl-yellow)" />
            <path d="M112 67h17M112 73h12" stroke="var(--muted)" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round" />
          </g>
          <path d="M14 98h132" stroke="var(--line-strong, var(--line))" stroke-width="2.2" stroke-linecap="round" />
        </svg>
      }
      @case ('notes') {
        <svg class="art" [attr.width]="width()" [attr.height]="height()" viewBox="0 0 160 116" fill="none" aria-hidden="true">
          <circle cx="80" cy="60" r="44" fill="var(--accent-soft)" />
          <rect x="40" y="18" width="66" height="82" rx="10" fill="var(--surface-elev, var(--surface))" stroke="var(--line-strong, var(--line))" stroke-width="1.8" />
          <rect x="52" y="34" width="42" height="10" rx="3" fill="var(--hl-yellow)" />
          <path d="M52 54h40M52 63h34M52 72h26" stroke="var(--muted)" stroke-opacity=".55" stroke-width="1.8" stroke-linecap="round" />
          <path d="M48 34v10" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" />
          <g transform="rotate(-24 114 66)">
            <path d="M108 32h12v44l-6 14-6-14z" fill="var(--accent)" />
            <path d="M114 76v12" stroke="var(--accent-fg)" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="114" cy="72" r="1.8" fill="var(--accent-fg)" />
            <rect x="107" y="40" width="14" height="5" rx="1.5" fill="var(--accent-2)" />
          </g>
        </svg>
      }
      @case ('review') {
        <svg class="art" [attr.width]="width()" [attr.height]="height()" viewBox="0 0 160 116" fill="none" aria-hidden="true">
          <path d="M34 98A46 46 0 0 1 126 98Z" fill="var(--accent-soft)" />
          <g transform="rotate(-10 72 64)">
            <rect x="34" y="28" width="68" height="62" rx="11" fill="var(--surface-2)" stroke="var(--line)" stroke-width="1.6" />
          </g>
          <g transform="rotate(9 92 64)">
            <rect x="58" y="28" width="68" height="62" rx="11" fill="var(--accent-2-soft, var(--surface-2))" stroke="var(--line)" stroke-width="1.6" />
          </g>
          <rect x="46" y="22" width="68" height="68" rx="12" fill="var(--surface-elev, var(--surface))" stroke="var(--line-strong, var(--line))" stroke-width="1.8" />
          <path d="M62 42h14M62 52h36M62 60h26" stroke="var(--fg)" stroke-opacity=".68" stroke-width="2" stroke-linecap="round" />
          <circle cx="66" cy="76" r="3" fill="var(--accent)" />
          <circle cx="77" cy="76" r="3" fill="var(--accent)" fill-opacity=".42" />
          <circle cx="88" cy="76" r="3" fill="var(--accent-2)" fill-opacity=".55" />
        </svg>
      }
      @case ('community') {
        <svg class="art" [attr.width]="width()" [attr.height]="height()" viewBox="0 0 160 100" fill="none" aria-hidden="true">
          <path d="M30 84A50 50 0 0 1 130 84" stroke="var(--line-strong, var(--line))" stroke-width="1.6" stroke-dasharray="4 5" stroke-linecap="round" />
          <circle cx="52" cy="54" r="22" fill="var(--accent-soft)" stroke="var(--accent)" stroke-opacity=".42" stroke-width="1.6" />
          <circle cx="108" cy="54" r="22" fill="var(--accent-2-soft, var(--accent-soft))" stroke="var(--accent-2)" stroke-opacity=".48" stroke-width="1.6" />
          <circle cx="80" cy="44" r="24" fill="var(--surface-elev, var(--surface))" stroke="var(--line-strong, var(--line))" stroke-width="1.8" />
          <path d="M80 36c-3-2.2-6.8-3-11.5-3v17.5c4.7 0 8.5.8 11.5 3 3-2.2 6.8-3 11.5-3V33c-4.7 0-8.5.8-11.5 3z" fill="var(--accent)" fill-opacity=".18" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round" />
          <path d="M80 36v17.5" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      }
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; justify-content: center; }
    .art { display: block; max-width: 100%; height: auto; }
  `,
})
export class EditorialArtComponent {
  readonly name = input.required<EditorialArtName>();
  readonly width = input(148);
  readonly height = input(108);
}
