import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DB } from '../core/db';
import type { ReviewItem } from '../core/models';
import { DRIVE_ADAPTER } from '../sync/drive-adapter';
import { openReviewPdf } from './review-pdf';

@Component({
  selector: 'iqra-review-area',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (image(); as src) {
      <img class="crop" [src]="src" alt="Saved portion of the PDF page" />
    } @else if (attempted() && !failed()) {
      <p role="status">Loading selected area?</p>
    } @else {
      @if (failed()) { <p role="status">Couldn?t load the selected area. Open the book or try again.</p> }
      <button type="button" (click)="load()">{{ failed() ? 'Try again' : 'Show selected area' }}</button>
    }
  `,
  styles: `
    :host { display: block; }
    img { display: block; max-width: 100%; max-height: 60vh; object-fit: contain; margin-inline: auto; border-radius: 6px; }
    p { margin: 0; color: var(--muted); font-size: 13px; }
    button { min-height: 44px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--accent); }
  `,
})
export class ReviewAreaComponent {
  readonly item = input.required<ReviewItem>();
  readonly auto = input(false);

  private readonly db = inject(DB);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly request = signal(0);
  protected readonly image = signal<string | null>(null);
  protected readonly attempted = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    effect((cleanup) => {
      const item = this.item();
      const show = this.auto() || this.request() > 0;
      const controller = new AbortController();
      this.image.set(null);
      this.attempted.set(show);
      this.failed.set(false);
      let url: string | undefined;
      cleanup(() => {
        controller.abort();
        if (url) URL.revokeObjectURL(url);
      });
      if (!show) return;

      void this.preview(item, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        this.image.set(url);
      }).catch(() => {
        if (!controller.signal.aborted) this.failed.set(true);
      });
    });
  }

  protected load(): void {
    this.request.update((n) => n + 1);
  }

  private async preview(item: ReviewItem, signal: AbortSignal): Promise<Blob> {
    const area = item.area;
    if (!area) throw new Error('Missing page area.');
    const session = await openReviewPdf(this.db, this.drive, item.bookId);
    const page = document.createElement('canvas');
    const crop = document.createElement('canvas');
    try {
      signal.throwIfAborted();
      await session.renderPage(item.page, page, 800, signal);
      const left = Math.max(0, Math.floor(area.x * page.width));
      const top = Math.max(0, Math.floor(area.y * page.height));
      if (left >= page.width || top >= page.height || area.w <= 0 || area.h <= 0) throw new Error('Empty crop.');
      crop.width = Math.min(page.width - left, Math.ceil(area.w * page.width));
      crop.height = Math.min(page.height - top, Math.ceil(area.h * page.height));
      if (!crop.width || !crop.height) throw new Error('Empty crop.');
      const ctx = crop.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(page, left, top, crop.width, crop.height, 0, 0, crop.width, crop.height);
      return await new Promise<Blob>((resolve, reject) => {
        crop.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Empty crop.')), 'image/png');
      });
    } finally {
      session.destroy();
      page.width = 0;
      crop.width = 0;
    }
  }
}
