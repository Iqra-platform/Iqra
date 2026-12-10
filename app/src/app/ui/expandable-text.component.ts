import { ChangeDetectionStrategy, Component, DestroyRef, Directive, ElementRef, afterRenderEffect, computed, inject, input, signal, viewChild } from '@angular/core';
import { COPY } from './copy';

@Component({
  selector: 'iqra-expandable-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clampLines(); as lines) {
      <p #body dir="auto" class="clamped" [class.open]="expanded()" [attr.lang]="lang()" [style.--lines]="lines">{{ text() }}</p>
      @if (overflows() || expanded()) {
        <button type="button" class="more block" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">{{ expanded() ? copy.showLess : copy.showMore }}</button>
      }
    } @else {
      <p dir="auto" [attr.lang]="lang()">{{ expanded() ? text() : preview() }}@if (preview() !== text()) {
        <button type="button" class="more" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">{{ expanded() ? copy.showLess : copy.showMore }}</button>
      }</p>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    /* Clamped by lines (wide web): the toggle shows only when the text really overflows. */
    .clamped:not(.open) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); line-clamp: var(--lines); overflow: hidden; }
    .more.block { display: block; margin: 2px 0 0; }
    .more { display: inline; margin-inline-start: .4em; padding: 0; border: 0; background: none; color: var(--accent); font: 600 13px/1.8 var(--ui); text-decoration: underline; text-underline-offset: 2px; }
  `,
})
export class ExpandableTextComponent {
  protected readonly copy = COPY.annotations;
  readonly text = input.required<string>();
  readonly lang = input<string>();
  /** Clamp to this many full lines instead of a character preview; the toggle appears only on overflow. */
  readonly clampLines = input<number | null>(null);
  protected readonly expanded = signal(false);
  protected readonly overflows = signal(false);
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  constructor() {
    let observer: ResizeObserver | undefined;
    inject(DestroyRef).onDestroy(() => observer?.disconnect());
    afterRenderEffect(() => {
      const el = this.body()?.nativeElement;
      this.text();
      if (!el || this.expanded()) return;
      const measure = () => this.overflows.set(el.scrollHeight > el.clientHeight + 1);
      measure();
      observer?.disconnect();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        observer.observe(el);
      }
    });
  }

  protected readonly preview = computed(() => {
    const text = this.text();
    const lines = text.split('\n');
    const snippet = lines.slice(0, 4).join('\n');
    const chars = Array.from(snippet);
    if (chars.length <= 160 && lines.length <= 4) return text;
    const cut = chars.slice(0, 160).join('').trimEnd();
    const boundary = cut.search(/\s+\S*$/u);
    return (chars.length > 160 && boundary > 115 ? cut.slice(0, boundary) : cut) + '\u2026';
  });
}

/** Card background taps toggle all expandable passages. Buttons and text selection keep their own behavior. */
@Directive({ selector: '[iqraExpandableCard]', host: { '(click)': 'toggle($event)' } })
export class ExpandableCardDirective {
  private readonly card = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected toggle(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, summary, dialog, input, textarea') || this.card.ownerDocument.getSelection()?.type === 'Range') return;
    const controls = [...this.card.querySelectorAll<HTMLButtonElement>('iqra-expandable-text button')];
    const expand = controls.some((button) => button.getAttribute('aria-expanded') === 'false');
    controls.filter((button) => (button.getAttribute('aria-expanded') === 'true') !== expand).forEach((button) => button.click());
  }
}
