import { ChangeDetectionStrategy, Component, Directive, ElementRef, computed, inject, input, signal } from '@angular/core';
import { COPY } from './copy';

@Component({
  selector: 'iqra-expandable-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p dir="auto" [attr.lang]="lang()">{{ expanded() ? text() : preview() }}@if (preview() !== text()) {
      <button type="button" class="more" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">{{ expanded() ? copy.showLess : copy.showMore }}</button>
    }</p>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .more { display: inline; margin-inline-start: .4em; padding: 0; border: 0; background: none; color: var(--accent); font: 600 13px/1.8 var(--ui); text-decoration: underline; text-underline-offset: 2px; }
  `,
})
export class ExpandableTextComponent {
  protected readonly copy = COPY.annotations;
  readonly text = input.required<string>();
  readonly lang = input<string>();
  protected readonly expanded = signal(false);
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
