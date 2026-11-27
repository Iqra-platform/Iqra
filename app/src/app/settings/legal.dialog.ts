import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, effect, inject, signal, viewChild } from '@angular/core';

export type LegalDocument = 'privacy' | 'terms';

@Component({
  selector: 'iqra-legal-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog aria-labelledby="legal-title" (click)="$event.target === dialog && dialog.close()" (close)="!dialog.open && documentType.set(null)">
      <header>
        <h2 id="legal-title">{{ documentType() === 'terms' ? translate('Terms of use', 'شروط الاستخدام') : translate('Privacy policy', 'سياسة الخصوصية') }}</h2>
        <button type="button" class="close" autofocus (click)="dialog.close()">{{ translate('Close', 'إغلاق') }}</button>
      </header>
      <div class="body" #body tabindex="0" role="region" [attr.aria-label]="translate('Legal document', 'المستند القانوني')">
        @if (content(); as policy) {
          <div class="policy" lang="en" dir="ltr" [innerHTML]="policy" (click)="followPolicyLink($event)"></div>
        } @else if (failed()) {
          <p role="alert">{{ translate('This document couldn’t load.', 'تعذّر تحميل هذا المستند.') }}</p>
          <button type="button" (click)="retry.update(n => n + 1)">{{ translate('Try again', 'حاول مرة أخرى') }}</button>
        } @else {
          <p role="status">{{ translate('Loading…', 'جارٍ التحميل…') }}</p>
        }
      </div>
    </dialog>
  `,
  styles: `
    dialog { width: min(680px, calc(100% - 24px)); max-width: none; max-height: min(84dvh, 760px); padding: 0; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); color: var(--fg); box-shadow: var(--shadow); }
    dialog[open] { display: flex; flex-direction: column; }
    dialog::backdrop { background: rgb(0 0 0 / .44); }
    header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px var(--gutter); border-bottom: 1px solid var(--line); }
    h2 { margin: 0; font: 600 23px var(--book); }
    button { min-height: 44px; }
    .close { flex: none; padding: 0 10px; border: 0; border-radius: var(--radius-control); background: none; color: var(--accent); font-weight: 600; }
    .close:hover { background: var(--surface-2); }
    .body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-x pan-y; padding: 16px var(--gutter) 24px; overflow-wrap: anywhere; }
    .body:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .policy { font-size: 15px; line-height: 1.65; }
    .policy ::ng-deep h2 { font: 600 17px var(--ui); margin: 22px 0 8px; }
    .policy ::ng-deep :is(p, ul) { margin: 0 0 12px; }
    .policy ::ng-deep a { color: var(--accent); }
    .policy ::ng-deep .meta { color: var(--muted); font-size: 13px; }
  `,
})
export class LegalDialog {
  protected readonly translate = translate;
  private readonly doc = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  protected readonly documentType = signal<LegalDocument | null>(null);
  protected readonly content = signal('');
  protected readonly failed = signal(false);
  protected readonly retry = signal(0);

  constructor() {
    effect((cleanup) => {
      const type = this.documentType();
      if (!type) return;
      this.retry();
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void this.load(type, controller.signal);
    });
  }

  open(type: LegalDocument): void {
    if (type !== this.documentType()) this.content.set('');
    this.documentType.set(type);
    this.body().nativeElement.scrollTop = 0;
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected followPolicyLink(event: MouseEvent): void {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (link?.getAttribute('href') !== 'privacy.html' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.open('privacy');
    this.dialog().nativeElement.querySelector('button')?.focus();
  }

  private async load(type: LegalDocument, signal: AbortSignal): Promise<void> {
    this.failed.set(false);
    try {
      const response = await fetch(new URL(type + '.html', this.doc.baseURI), { signal });
      if (!response.ok) throw new Error('Document unavailable');
      const html = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('main');
      if (!html) throw new Error('Document unavailable');
      html.querySelector('h1')?.remove();
      if (!signal.aborted && this.documentType() === type) this.content.set(html.innerHTML);
    } catch {
      if (!signal.aborted && this.documentType() === type) this.failed.set(true);
    }
  }
}
