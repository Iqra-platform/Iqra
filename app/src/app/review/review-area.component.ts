import { translate } from '../core/app-language';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal } from '@angular/core';
import { FilesService } from '../books/files.service';
import { DB, type IqraDb } from '../core/db';
import type { ReviewItem } from '../core/models';
import { DRIVE_ADAPTER, type DriveAdapter } from '../sync/drive-adapter';
import type { PdfSession } from '../reader/pdf-session';
import { openReviewPdf } from './review-pdf';

// Keep the number of concurrently open PDF workers for Review previews bounded.
let previewQueue = Promise.resolve();

type Selection = Pick<ReviewItem, 'bookId' | 'page' | 'area'>;

/** Crops already made this visit, so scrolling back or reopening Review shows them at once. */
const crops = new Map<string, Blob>();
/** Crops kept across visits; a cropped image is small and never changes for the same book, page and area. */
const CROP_CACHE = 'iqra-area-crops-v1';
/** One PDF stays open briefly so several areas from the same book don't each reopen it. */
let openPdf: { key: string; session: Promise<PdfSession>; timer?: ReturnType<typeof setTimeout> } | null = null;
const KEEP_OPEN_MS = 8000;

export function cropKey({ bookId, page, area }: Selection): string {
  return `${bookId}/${page}/${area?.x},${area?.y},${area?.w},${area?.h}`;
}

async function cachedCrop(key: string): Promise<Blob | null> {
  const hit = crops.get(key);
  if (hit) return hit;
  try {
    if (typeof caches === 'undefined') return null;
    const response = await (await caches.open(CROP_CACHE)).match(`/__area-crop/${encodeURIComponent(key)}`);
    const blob = response ? await response.blob() : null;
    if (blob) crops.set(key, blob);
    return blob;
  } catch {
    return null;
  }
}

function storeCrop(key: string, blob: Blob): void {
  crops.set(key, blob);
  if (typeof caches === 'undefined') return;
  void caches.open(CROP_CACHE)
    .then((cache) => cache.put(`/__area-crop/${encodeURIComponent(key)}`, new Response(blob, { headers: { 'content-type': blob.type } })))
    .catch(() => undefined);
}

function closeOpenPdf(): void {
  const current = openPdf;
  openPdf = null;
  if (current) void current.session.then((s) => s.destroy(), () => undefined);
}

function sessionFor(db: IqraDb, drive: DriveAdapter, bookId: string, localOnly: boolean): Promise<PdfSession> {
  const key = `${bookId}:${localOnly}`;
  if (openPdf?.key !== key) {
    closeOpenPdf();
    const session = openReviewPdf(db, drive, bookId, localOnly);
    openPdf = { key, session };
    session.catch(() => { if (openPdf?.session === session) openPdf = null; });
  }
  clearTimeout(openPdf.timer);
  openPdf.timer = setTimeout(closeOpenPdf, KEEP_OPEN_MS);
  return openPdf.session;
}

@Component({
  selector: 'iqra-review-area',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (image(); as src) {
      <button type="button" class="preview" [attr.aria-label]="translate('Enlarge selected area', 'تكبير المنطقة المحددة')" (click)="viewer.showModal()">
        <img class="crop" [src]="src" [alt]="translate('Saved portion of the PDF page', 'الجزء المحفوظ من صفحة PDF')" />
      </button>
      <dialog #viewer [attr.aria-label]="translate('Selected area', 'المنطقة المحددة')" (click)="$event.target === viewer && viewer.close()">
        <div class="viewer">
          <header>
            <h3>{{ translate('Selected area', 'المنطقة المحددة') }}</h3>
            <button type="button" class="action" autofocus (click)="viewer.close()">{{ translate('Close', 'إغلاق') }}</button>
          </header>
          <img [src]="src" [alt]="translate('Saved portion of the PDF page', 'الجزء المحفوظ من صفحة PDF')" />
        </div>
      </dialog>
    } @else if (attempted() && !failed()) {
      <p role="status">{{ translate('Loading selected area…', 'جارٍ تحميل المنطقة المحددة…') }}</p>
    } @else {
      @if (failed()) { <p role="status">{{ translate('Couldn’t load the selected area. Open the book or try again.', 'تعذّر تحميل المنطقة المحددة. افتح الكتاب أو حاول مرة أخرى.') }}</p> }
      <button type="button" class="action" (click)="load()">{{ failed() ? translate('Try again', 'حاول مرة أخرى') : translate('Load selected area', 'تحميل المنطقة المحددة') }}</button>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    img { display: block; max-width: 100%; object-fit: contain; margin-inline: auto; border-radius: 6px; }
    .crop { max-height: min(240px, 45vh); }
    .preview { display: block; width: 100%; min-height: 44px; padding: 0; border: 0; border-radius: 8px; background: var(--surface-2); cursor: zoom-in; }
    p { margin: 0; color: var(--muted); font-size: 13px; }
    .action { min-height: 44px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--accent); }
    dialog { width: min(880px, calc(100vw - 24px)); max-width: none; padding: 0; border: 1px solid var(--line); border-radius: var(--radius-card); background: var(--surface); color: var(--fg); box-shadow: var(--shadow); }
    dialog::backdrop { background: rgb(0 0 0 / .62); }
    .viewer { padding: 12px; }
    header { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
    h3 { margin: 0; font-size: 16px; }
    .viewer img { width: 100%; max-height: 74vh; max-height: 74dvh; }
  `,
})
export class ReviewAreaComponent {
  protected readonly translate = translate;
  readonly item = input.required<Selection>();
  readonly auto = input(false);

  private readonly db = inject(DB);
  private readonly drive = inject(DRIVE_ADAPTER);
  private readonly files = inject(FilesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);
  private readonly visible = signal(false);
  private readonly request = signal(0);
  private readonly selection = computed(() => {
    const { bookId, page, area } = this.item();
    return { bookId, page, area };
  }, {
    equal: (a, b) => a.bookId === b.bookId && a.page === b.page && a.area?.x === b.area?.x &&
      a.area?.y === b.area?.y && a.area?.w === b.area?.w && a.area?.h === b.area?.h,
  });
  private readonly localAvailable = computed(() => this.files.downloaded().has(this.selection().bookId));
  protected readonly image = signal<string | null>(null);
  protected readonly attempted = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    afterNextRender(() => {
      if (this.auto() || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        this.visible.set(true);
      }, { rootMargin: '120px 0px' });
      observer.observe(this.host.nativeElement);
      this.destroy.onDestroy(() => observer.disconnect());
    });

    effect((cleanup) => {
      const item = this.selection();
      const localOnly = !this.auto() && this.request() === 0;
      const show = !localOnly || (this.visible() && this.localAvailable());
      const controller = new AbortController();
      this.image.set(null);
      this.attempted.set(show);
      this.failed.set(false);
      let url: string | undefined;
      cleanup(() => {
        controller.abort();
        if (url) URL.revokeObjectURL(url);
      });
      if (!show) {
        // A crop made earlier shows without opening the PDF, even when the book isn't on this device.
        void cachedCrop(cropKey(item)).then((blob) => {
          if (!blob || controller.signal.aborted) return;
          url = URL.createObjectURL(blob);
          this.image.set(url);
        });
        return;
      }

      const render = previewQueue.then(() => this.preview(item, controller.signal, localOnly));
      previewQueue = render.then(() => undefined, () => undefined);
      void render.then((blob) => {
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

  private async preview(item: Selection, signal: AbortSignal, localOnly: boolean): Promise<Blob> {
    signal.throwIfAborted();
    const area = item.area;
    if (!area) throw new Error('Missing page area.');
    const key = cropKey(item);
    const cached = await cachedCrop(key);
    if (cached) return cached;
    const session = await sessionFor(this.db, this.drive, item.bookId, localOnly);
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
      const blob = await new Promise<Blob>((resolve, reject) => {
        crop.toBlob((b) => b ? resolve(b) : reject(new Error('Empty crop.')), 'image/webp', 0.9);
      });
      storeCrop(key, blob);
      return blob;
    } finally {
      page.width = 0;
      crop.width = 0;
    }
  }
}
