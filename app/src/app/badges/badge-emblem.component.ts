import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { badgeSvg } from './badge-art';
import type { GlyphName, TrackId } from './badge-catalog';

export type BadgeState = 'earned' | 'next' | 'locked';

/**
 * One badge. Uses the catalog image when there is one and it loads; otherwise draws the badge. Locked badges show a
 * dark silhouette and a lock, the next level a faded badge in a dashed ring.
 */
@Component({
  selector: 'iqra-badge-emblem',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="b" [class]="state()" [style.--size.px]="size()">
      @if (imageUrl() && !imageFailed()) {
        <img [src]="imageUrl()" alt="" (error)="imageFailed.set(true)" />
      } @else {
        <svg viewBox="0 0 120 120" aria-hidden="true" [innerHTML]="svg()"></svg>
      }
      @if (state() === 'locked') {
        <span class="lock" aria-hidden="true">
          <svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
        </span>
      }
    </span>
  `,
  styles: `
    :host { display: inline-block; line-height: 0; }
    .b { position: relative; display: inline-grid; place-items: center; width: var(--size); height: var(--size); }
    svg, img { width: 100%; height: 100%; object-fit: contain; }
    .earned svg, .earned img { filter: drop-shadow(0 2px 3px rgba(20, 14, 4, .35)); }
    .next svg, .next img { filter: grayscale(1) brightness(1.15) opacity(.45); }
    .next::before { content: ''; position: absolute; inset: 4%; border: 1.5px dashed var(--accent); border-radius: 50%; opacity: .7; }
    .locked svg, .locked img { filter: brightness(0) opacity(.13); }
    :host-context([data-theme="dark"]) .locked svg, :host-context([data-theme="dark"]) .locked img { filter: brightness(0) invert(1) opacity(.12); }
    .lock {
      position: absolute; inset-inline-end: 6%; bottom: 10%;
      display: grid; place-items: center; width: 34%; height: 34%; max-width: 22px; max-height: 22px;
      border-radius: 50%; background: var(--surface); border: 1px solid var(--line); color: var(--muted);
    }
    .lock svg { width: 62%; height: 62%; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; filter: none; }
  `,
})
export class BadgeEmblemComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly level = input.required<number | 'special'>();
  readonly enamel = input.required<TrackId | 'special'>();
  readonly glyph = input.required<GlyphName>();
  readonly state = input<BadgeState>('earned');
  readonly size = input(56);
  readonly imageUrl = input<string | undefined>(undefined);

  protected readonly imageFailed = signal(false);
  // Built only from the catalog's constants, never from reader data.
  protected readonly svg = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(badgeSvg({ level: this.level(), enamel: this.enamel(), glyph: this.glyph() })),
  );
}
