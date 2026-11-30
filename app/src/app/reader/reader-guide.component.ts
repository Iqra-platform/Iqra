import {
  afterEveryRender, afterNextRender, ChangeDetectionStrategy, Component, computed,
  DestroyRef, ElementRef, inject, Injector, input, output, signal, viewChild,
} from '@angular/core';
import { translate } from '../core/app-language';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { READER_GUIDE_PREF } from './reader-guide-storage';

const copy = {
  contents: translate('Jump to a chapter or revisit your notes and summaries.', 'انتقل إلى فصل أو ارجع إلى ملاحظاتك وملخّصاتك.'),
  noContents: translate('Tap the page number to jump. Find your notes and summaries in Contents & notes.', 'اضغط رقم الصفحة للانتقال. تجد ملاحظاتك وملخّصاتك في «المحتويات والملاحظات».'),
  noEpubContents: translate('Tap the section number to jump. Find your notes and summaries in Contents & notes.', 'اضغط رقم القسم للانتقال. تجد ملاحظاتك وملخّصاتك في «المحتويات والملاحظات».'),
  settings: translate('Tap Aa to make the page comfortable to read.', 'اضغط «Aa» لضبط الصفحة بما يريحك في القراءة.'),
  progress: translate('Track progress by the last page reached or only the pages you mark as read.', 'تابع تقدّمك حسب آخر صفحة وصلت إليها أو الصفحات التي تحدّدها كمقروءة.'),
  epubProgress: translate('Your progress updates automatically as you read.', 'يُحدَّث تقدّمك تلقائيًا أثناء القراءة.'),
  selection: translate('Press and hold or drag to select text, then tap Note.', 'اضغط مطوّلًا أو اسحب لتحديد النص، ثم اضغط «ملاحظة».'),
  showPage: translate('Tap Show page, then use Select area and tap Note.', 'اضغط «عرض الصفحة»، ثم استخدم «تحديد منطقة» واضغط «ملاحظة».'),
  area: translate('On a scanned page, use Select area, then tap Note.', 'في الصفحة الممسوحة ضوئيًا، استخدم «تحديد منطقة»، ثم اضغط «ملاحظة».'),
  undo: translate('Swipe the toolbar sideways to find Undo and Redo.', 'مرّر شريط الأدوات أفقيًا للوصول إلى «تراجع» و«إعادة».'),
};

const LAST_STEP = 4;
const EDGE = 12;
const GAP = 12;
interface Position { x: number; y: number; arrow?: number; below?: boolean; rect?: DOMRect; }

@Component({
  selector: 'iqra-reader-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active()) {
      @if (position()?.rect; as rect) {
        <div class="spotlight" aria-hidden="true" [class.settings]="index() === 2"
          [style.left.px]="rect.left" [style.top.px]="rect.top"
          [style.width.px]="rect.width" [style.height.px]="rect.height"></div>
      }
      <section #card class="card" role="dialog" [attr.aria-label]="guideLabel"
        [class.settings]="index() === 0 || index() === 2" [class.below]="position()?.below"
        [class.anchored]="position()?.arrow !== undefined" [style.--arrow]="position()?.arrow + 'px'"
        [style.left.px]="position()?.x" [style.top.px]="position()?.y">
        <p aria-live="polite">{{ body() }}</p>
        <div class="actions">
          <button type="button" (click)="finish()">{{ skip }}</button>
          <span>{{ progress(index() + 1) }}</span>
          @if (index() > 0) {
            <button type="button" (click)="go(-1)">{{ back }}</button>
          }
          <button #nextButton class="next" type="button" (click)="index() === last ? finish() : go(1)">
            {{ index() === last ? done : next }}
          </button>
        </div>
      </section>
    }
  `,
  styles: `
    .spotlight { position: fixed; z-index: 28; border-radius: 10px; outline: 2px solid var(--accent); outline-offset: 2px; pointer-events: none; }
    .card {
      position: fixed; z-index: 29; box-sizing: border-box; width: min(310px, calc(100vw - 24px));
      left: 12px; top: max(64px, env(safe-area-inset-top)); padding: 12px; border: 1px solid var(--accent);
      border-radius: var(--radius-card); background: var(--surface); color: var(--fg); box-shadow: var(--shadow);
    }
    .settings { z-index: 34; }
    .anchored::after {
      content: ''; position: absolute; left: var(--arrow); bottom: -7px; width: 12px; height: 12px;
      background: var(--surface); border-right: 1px solid var(--accent); border-bottom: 1px solid var(--accent);
      transform: translateX(-50%) rotate(45deg); pointer-events: none;
    }
    .anchored.below::after { top: -7px; bottom: auto; transform: translateX(-50%) rotate(225deg); }
    p { margin: 0; font: 14px/1.45 var(--ui); }
    .actions { display: flex; align-items: center; gap: 4px; margin-top: 8px; }
    .actions span { flex: 1; white-space: nowrap; color: var(--muted); font-size: 13px; }
    button { min-height: 44px; padding: 0 9px; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); font: 600 13px var(--ui); cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .next { background: var(--accent); color: var(--accent-fg); }
  `,
})
export class ReaderGuideComponent {
  readonly epub = input(false);
  readonly hasContents = input(true);
  readonly settingsOpen = input(false);
  readonly contentsOpen = input(false);
  readonly settingsChange = output<boolean>();
  readonly closeContents = output<void>();
  readonly active = signal(false);

  protected readonly index = signal(0);
  protected readonly last = LAST_STEP;
  protected readonly position = signal<Position | null>(null);
  protected readonly guideLabel = translate('Reader guide', 'دليل القارئ');
  protected readonly progress = (n: number) => translate(`${n} of 5`, `${n} من 5`);
  protected readonly skip = translate('Skip', 'تخطَّ');
  protected readonly back = translate('Back', 'السابق');
  protected readonly next = translate('Next', 'التالي');
  protected readonly done = translate('Done', 'تم');
  private readonly selectionTip = signal(copy.selection);
  protected readonly body = computed(() => [
    this.hasContents() ? copy.contents : this.epub() ? copy.noEpubContents : copy.noContents,
    copy.settings,
    this.epub() ? copy.epubProgress : copy.progress,
    this.selectionTip(),
    copy.undo,
  ][this.index()]);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');
  private replay = false;
  private frame = 0;
  private focusFrame = 0;
  private scrolledTarget?: HTMLElement;

  constructor() {
    afterNextRender(() => {
      if (!getDevicePref(READER_GUIDE_PREF, false)) this.open();
    });
    afterEveryRender(() => this.scheduleLayout());

    const root = this.host.nativeElement.closest('.reader');
    root?.addEventListener('scroll', this.scheduleLayout, { capture: true, passive: true });
    root?.addEventListener('transitionend', this.scheduleLayout);
    window.addEventListener('resize', this.scheduleLayout);
    window.addEventListener('keydown', this.onBack, true);
    window.addEventListener('iqra-back', this.onBack, true);
    inject(DestroyRef).onDestroy(() => {
      root?.removeEventListener('scroll', this.scheduleLayout, true);
      root?.removeEventListener('transitionend', this.scheduleLayout);
      window.removeEventListener('resize', this.scheduleLayout);
      window.removeEventListener('keydown', this.onBack, true);
      window.removeEventListener('iqra-back', this.onBack, true);
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.focusFrame);
    });
  }

  open(): void {
    if (this.active()) return;
    this.replay = this.settingsOpen();
    if (this.replay) this.settingsChange.emit(false);
    this.index.set(0);
    this.active.set(true);
    this.focusNext();
  }

  settingsActivated(): void {
    if (this.active() && this.index() === 1) this.go(1);
  }

  protected go(offset: number): void {
    const previous = this.index();
    const next = previous + offset;
    if (previous === 0 && this.contentsOpen()) this.closeContents.emit();
    if (previous === 2) this.settingsChange.emit(false);
    if (next === 2 && !this.epub()) this.settingsChange.emit(true);
    this.position.set(null);
    this.scrolledTarget = undefined;
    this.index.set(next);
    this.focusNext();
  }

  protected finish(): void {
    this.active.set(false);
    this.position.set(null);
    setDevicePref(READER_GUIDE_PREF, true);
    if (this.settingsOpen() || this.replay) this.settingsChange.emit(this.replay);
    if (this.replay) {
      afterNextRender(() => {
        this.focusFrame = requestAnimationFrame(() => {
          this.host.nativeElement.parentElement?.querySelector<HTMLElement>('.guide')?.focus();
        });
      }, { injector: this.injector });
    }
  }

  private focusNext(): void {
    afterNextRender(() => this.nextButton()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  private readonly onBack = (event: Event) => {
    if (!this.active() || (event instanceof KeyboardEvent && event.key !== 'Escape')) return;
    if (event instanceof KeyboardEvent && event.target instanceof Element &&
        event.target.closest('[aria-modal="true"]') && !event.target.closest('iqra-reading-settings-sheet')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.finish();
  };

  private readonly scheduleLayout = () => {
    if (!this.active() || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.active()) this.layout();
    });
  };

  private layout(): void {
    const root = this.host.nativeElement.closest('.reader');
    const card = this.card()?.nativeElement;
    if (!root || !card) return;
    const find = (selector: string) => root.querySelector<HTMLElement>(selector);
    const step = this.index();
    const note = step === 3 ? find('iqra-selection-toolbar button.note') : null;
    const reflowEmpty = step === 3 && !this.epub() && !!find('iqra-reflow-view .message button');
    const area = step === 3 && !note && !this.epub() && !reflowEmpty && !find('.text-layer span, .reflow-article');
    this.selectionTip.set(reflowEmpty ? copy.showPage : area ? copy.area : copy.selection);
    const target = [
      this.contentsOpen() ? null : find(this.hasContents() ? '[data-tool="contents"]' : 'iqra-reader-header .pg'),
      find('[data-tool="settings"]'),
      this.epub() ? (this.settingsOpen() ? null : find('iqra-reader-header .pg')) :
        this.settingsOpen() ? find('[aria-labelledby="rs-progress"]') : null,
      note ?? (area ? find('[data-tool="area"]') : reflowEmpty ? find('iqra-reflow-view .message button') : find('main')),
      find('[data-tool="undo"]'),
    ][step];
    if (target && this.scrolledTarget !== target && (step !== 3 || area)) {
      this.scrolledTarget = target;
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const rect = target?.getBoundingClientRect();
    if (!rect?.width || !rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) {
      if (this.position()?.arrow !== undefined) this.position.set(null);
      return;
    }
    const isStage = target?.tagName === 'MAIN';
    const mid = (rect.left + rect.right) / 2;
    const x = Math.max(EDGE, Math.min(mid - card.offsetWidth / 2, window.innerWidth - card.offsetWidth - EDGE));
    const above = (isStage ? rect.top + Math.min(125, rect.height / 2) : rect.top) - card.offsetHeight - GAP;
    const below = above < EDGE;
    const y = below ? Math.max(EDGE, Math.min((isStage ? rect.top : rect.bottom) + GAP, window.innerHeight - card.offsetHeight - EDGE)) : above;
    const arrow = Math.max(14, Math.min(mid - x, card.offsetWidth - 14));
    const previous = this.position();
    if (previous?.x !== x || previous.y !== y || previous.arrow !== arrow || previous.below !== below ||
        previous.rect?.left !== (isStage ? undefined : rect.left) || previous.rect?.top !== (isStage ? undefined : rect.top) ||
        previous.rect?.width !== (isStage ? undefined : rect.width) || previous.rect?.height !== (isStage ? undefined : rect.height)) {
      this.position.set({ x, y, arrow, below, rect: isStage ? undefined : rect });
    }
  }
}
