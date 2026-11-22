import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { analyticsConsent, setAnalyticsConsent } from '../analytics/events';

@Component({
  selector: 'iqra-legal-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="page">
      <a class="back" routerLink="/profile">&larr; Back to Profile</a>
      <h1>{{ title }}</h1>
      @if (!isTerms) {
        <section class="choice" aria-label="Analytics preference">
          <label>
            <span><strong>Share usage analytics</strong><small>Help improve Iqra by sharing app usage and failure categories. Book content and your email are excluded.</small></span>
            <input type="checkbox" role="switch" [checked]="consent()" (change)="setConsent($any($event.target).checked)" />
          </label>
        </section>
      }
      @if (content(); as policy) {
        <div class="policy" [innerHTML]="policy"></div>
      } @else if (failed()) {
        <p role="alert">This document couldn&rsquo;t load.</p>
        <button type="button" (click)="load()">Try again</button>
      } @else {
        <p role="status">Loading&hellip;</p>
      }
    </article>
  `,
  styles: `
    .page { max-width: 720px; margin: auto; padding: 12px var(--gutter) 36px; overflow-wrap: anywhere; }
    .choice { padding: 12px; margin: 0 0 16px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-card); }
    .choice label { display: flex; align-items: center; justify-content: space-between; gap: 14px; cursor: pointer; }
    .choice small { display: block; margin-top: 4px; color: var(--muted); line-height: 1.45; }
    .choice input { width: 40px; height: 24px; flex: none; accent-color: var(--accent); }
    .back { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
    h1 { font: 600 28px var(--book); margin: 12px 0; }
    .policy { color: var(--fg); font-size: 15px; line-height: 1.65; }
    .policy ::ng-deep h2 { font-size: 17px; margin: 22px 0 8px; }
    .policy ::ng-deep :is(p, ul) { margin: 0 0 12px; }
    .policy ::ng-deep a { color: var(--accent); }
    .policy ::ng-deep .meta { color: var(--muted); font-size: 13px; }
    .policy ::ng-deep .summary { background: var(--surface); padding: 12px; border: 1px solid var(--line); border-radius: var(--radius-card); }
    .policy ::ng-deep .summary p { margin: 0; }
    button { min-height: 44px; }
  `,
})
export class LegalPage {
  private readonly doc = inject(DOCUMENT);
  private readonly abort = new AbortController();
  protected readonly consent = analyticsConsent;
  protected readonly setConsent = setAnalyticsConsent;
  protected readonly isTerms = inject(ActivatedRoute).snapshot.data['document'] === 'terms';
  protected readonly title = this.isTerms ? 'Terms of use' : 'Privacy policy';
  protected readonly content = signal('');
  protected readonly failed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.abort.abort());
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      const url = new URL(this.isTerms ? 'terms.html' : 'privacy.html', this.doc.baseURI);
      const response = await fetch(url, { signal: this.abort.signal });
      if (!response.ok) throw new Error('Document unavailable');
      const html = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('main');
      if (!html) throw new Error('Document unavailable');
      html.querySelector('h1')?.remove();
      this.content.set(html.innerHTML);
    } catch {
      if (!this.abort.signal.aborted) this.failed.set(true);
    }
  }
}
