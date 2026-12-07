import type { ChapterText } from './chapter';

/** Maps viewport-sized columns to stable chapter text offsets. */
export class EpubPages {
  private readonly document: Document;
  private readonly view: Window;
  private readonly originalDirection: string;
  private sign = 1;

  constructor(private readonly chapter: ChapterText) {
    this.document = chapter.root.ownerDocument;
    this.view = this.document.defaultView!;
    this.originalDirection = chapter.root.dir;
  }

  configure(paginated: boolean, rtl: boolean): void {
    const root = this.document.documentElement;
    if (!paginated && !root.classList.contains('epub-paged')) return;
    root.classList.toggle('epub-paged', paginated);
    root.dir = paginated && rtl ? 'rtl' : '';
    this.chapter.root.dir = paginated ? (rtl ? 'rtl' : 'ltr') : this.originalDirection;
    this.sign = rtl ? -1 : 1;
  }

  get count(): number {
    const root = this.document.documentElement;
    return Math.max(1, Math.ceil((root.scrollWidth - 1) / this.width));
  }

  get page(): number {
    return Math.max(0, Math.round(this.view.scrollX * this.sign / this.width));
  }

  private get width(): number {
    return Math.max(1, this.document.documentElement.clientWidth);
  }

  go(page: number): void {
    this.view.scrollTo(Math.max(0, Math.min(this.count - 1, page)) * this.sign * this.width, 0);
  }

  pageAtOffset(offset: number): number {
    if (offset <= 0 || !this.chapter.text.length) return 0;
    return this.pageAtCharacter(Math.min(offset, this.chapter.text.length - 1));
  }

  offsetAtPage(page: number): number {
    if (page <= 0) return 0;
    let low = 0;
    let high = this.chapter.text.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (this.pageAtCharacter(middle) < page) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  private pageAtCharacter(index: number): number {
    const rect = this.chapter.range(index, index + 1).getBoundingClientRect();
    const physical = (rect.left + rect.right) / 2 + this.view.scrollX;
    const logical = this.sign === 1 ? physical : this.width - physical;
    return Math.max(0, Math.floor(logical / this.width));
  }
}
