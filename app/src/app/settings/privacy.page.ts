import { ChangeDetectionStrategy, Component } from '@angular/core';
import { COPY } from '../ui/copy';
import { AboutSection } from './about.section';

@Component({
  selector: 'iqra-privacy-page',
  imports: [AboutSection],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <h1>{{ title }}</h1>
      <iqra-about-section [privacyOnly]="true" />
    </section>
  `,
  styles: `
    .page { max-width: 720px; margin: auto; padding: 22px var(--gutter); }
    :host-context([data-wide-web]) .page { max-width: var(--desktop-page-width); padding-inline: var(--desktop-page-gutter); }
    h1 { margin: 0 0 16px; font: 600 28px var(--book); }
    iqra-about-section {
      display: block; padding: 12px 20px; border: 1px solid var(--line);
      border-radius: var(--radius-card); background: var(--surface);
    }
  `,
})
export class PrivacyPage {
  protected readonly title = COPY.welcome.privacy;
}
