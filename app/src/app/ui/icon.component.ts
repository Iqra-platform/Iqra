import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { icon, type IconName } from './icons';

/** One of the app's line icons, decorative: `<f-icon name="cloud" [size]="18" />`. */
@Component({
  selector: 'f-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[innerHTML]': 'markup()' },
  template: '',
  styles: `:host { display: inline-flex; flex: none; }`,
})
export class IconComponent {
  private readonly sanitizer = inject(DomSanitizer);
  readonly name = input.required<IconName>();
  readonly size = input(18);
  protected readonly markup = computed(() => this.sanitizer.bypassSecurityTrustHtml(icon(this.name(), this.size())));
}
