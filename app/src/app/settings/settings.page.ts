import { ChangeDetectionStrategy, Component, DestroyRef, Directive, OnInit, ViewContainerRef, inject, input, type Type } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { translate } from '../core/app-language';
import { ONBOARDING_COPY } from '../onboarding/onboarding-copy';
import { BackLinkDirective } from '../ui/back-link.directive';
import { icon } from '../ui/icons';
import { SETTINGS_COPY } from './settings-copy';

interface SectionDef {
  id: string;
  title: string;
  load: () => Promise<Type<unknown>>;
}

/** Sections in screen order. Each loads on demand so its code stays out of the main bundle. */
const SECTIONS: readonly SectionDef[] = [
  { id: 'account', title: SETTINGS_COPY.sections.account, load: () => import('./account.section').then((m) => m.AccountSection) },
  { id: 'appearance', title: SETTINGS_COPY.sections.appearance, load: () => import('./appearance.section').then((m) => m.AppearanceSection) },
  { id: 'storage', title: SETTINGS_COPY.sections.storage, load: () => import('./storage.section').then((m) => m.StorageSection) },
  { id: 'reminders', title: SETTINGS_COPY.sections.reminders, load: () => import('./reminders.section').then((m) => m.RemindersSection) },
  { id: 'data', title: SETTINGS_COPY.sections.data, load: () => import('./data.section').then((m) => m.DataSection) },
  { id: 'about', title: translate('About Iqra', 'عن اقرأ'), load: () => import('./about.section').then((m) => m.AboutSection) },
];

/** Loads a section's code on demand and renders it in place. */
@Directive({ selector: '[iqraSectionHost]' })
class SectionHost implements OnInit {
  readonly load = input.required<() => Promise<Type<unknown>>>({ alias: 'iqraSectionHost' });
  private readonly host = inject(ViewContainerRef);
  private created = false;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  ngOnInit(): void {
    void this.create();
  }

  private async create(): Promise<void> {
    const comp = await this.load()();
    // The page may have been left while the section's code was still loading.
    if (this.created || this.destroyed) return;
    this.created = true;
    this.host.createComponent(comp);
  }
}

/** Settings, opened from the gear on Profile: account, appearance, storage, reminders, data and About. */
@Component({
  selector: 'iqra-settings-page',
  imports: [SectionHost, BackLinkDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="hdr">
        <a class="back" iqraBack="/profile" data-testid="settings-back" [attr.aria-label]="c.backToProfile" [innerHTML]="backIcon"></a>
        <h1>{{ c.settingsTitle }}</h1>
      </header>
      <div class="sections">
      @for (s of sections; track s.id) {
        <section class="sec" [attr.data-section]="s.id" [attr.aria-labelledby]="'sec-' + s.id">
          <h2 [id]="'sec-' + s.id">{{ s.title }}</h2>
          <ng-container [iqraSectionHost]="s.load" />
        </section>
      }
      </div>
      <button type="button" class="intro" data-testid="show-intro" (click)="showIntro()">{{ introLabel }}</button>
    </section>
  `,
  styleUrl: './settings.desktop.css',
  styles: `
    .page { padding: 20px var(--gutter) 24px; max-width: 720px; margin: 0 auto; }
    .hdr { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
    h1 { margin: 0; font-family: var(--book); font-size: 28px; font-weight: 600; }
    .back { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--radius-control); color: var(--fg); }
    .back:hover { background: var(--surface-2); }
    .back:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    :host-context([dir='rtl']) .back { transform: scaleX(-1); }
    .intro { display: block; margin: 14px auto 0; min-height: 44px; padding: 0 14px; border: 0; border-radius: 12px; background: none; color: var(--accent); font: 600 14px var(--ui); cursor: pointer; }
    .intro:hover { background: var(--surface-2); }
    .intro:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .sec { margin-top: 14px; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); }
    h2 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
  `,
})
export class SettingsPage {
  private readonly router = inject(Router);
  protected readonly c = SETTINGS_COPY;
  protected readonly introLabel = ONBOARDING_COPY.showIntro;
  protected readonly sections = SECTIONS;
  protected readonly backIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('back', 22));
  protected showIntro(): void {
    void this.router.navigate(['/library'], { queryParams: { tour: '1' } });
  }
}
