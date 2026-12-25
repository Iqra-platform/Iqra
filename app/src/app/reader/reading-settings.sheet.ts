import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { DB } from '../core/db';
import { translate } from '../core/app-language';
import type { Book, MarginCrop, PageCrop } from '../core/models';
import { pageTurnFields, pageTurnForBook, type PageTurnPreference } from '../core/reading-preferences';
import { Repo } from '../core/repo';
import { SettingsService } from '../core/settings.service';
import { COPY } from '../ui/copy';
import { icon } from '../ui/icons';
import { CHROME_COPY } from './chrome-copy';
import { cropsEqual, MANUAL_MAX_PCT, sanitizeCrop, ZERO_CROP, type ResolvedCrop } from './margin-crop';
import { SheetComponent } from '../ui/sheet.component';
import type { ReaderState } from './reader.state';
import { ReaderGuideComponent } from './reader-guide.component';

type Theme = 'paper' | 'sepia' | 'night';
type CropEdge = keyof PageCrop;
interface Choice<T> {
  value: T;
  label: string;
}

@Component({
  selector: 'iqra-reading-settings-sheet',
  imports: [SheetComponent, ReaderGuideComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (guideReady()) {
      <iqra-reader-guide [epub]="!!epub()"
        [settingsOpen]="open()" [contentsOpen]="contentsOpen()"
        (settingsChange)="guideSettingsChange.emit($event)" (closeContents)="guideCloseContents.emit()" />
    }
    <f-sheet [open]="open()" [title]="copy.settings" (closed)="onSheetClosed()">
      <ng-container sheet-title-action>
        @if (guideReady()) {
          <button class="guide" type="button" [attr.aria-label]="guideLabel" (click)="guide()?.open()">
            <span aria-hidden="true">{{ questionMark }}</span>
          </button>
        }
      </ng-container>
      @if (state() || epub()) {
        <section class="group">
          <h4 id="rs-mode">{{ copy.pageMode }}</h4>
          <div class="seg" role="radiogroup" aria-labelledby="rs-mode">
            @for (c of modes(); track c.value) {
              <button type="button" role="radio" [attr.aria-checked]="pageTurnMode() === c.value" [class.on]="pageTurnMode() === c.value" (click)="setPageMode(c.value)">{{ c.label }}</button>
            }
          </div>
        </section>

        <section class="group direction" [class.dimmed]="pageTurnMode() === 'scroll'">
          <h4 id="rs-dir">{{ chrome.textDirection }}</h4>
          <div class="seg" role="radiogroup" aria-labelledby="rs-dir">
            @for (c of directions; track c.value) {
              <button type="button" role="radio" [disabled]="pageTurnMode() === 'scroll'"
                [attr.aria-checked]="textDirection() === c.value" [class.on]="textDirection() === c.value" (click)="setDirection(c.value)">{{ c.label }}</button>
            }
          </div>
        </section>
      }

      <section class="group">
        <h4 id="rs-theme">{{ copy.pageColor }}</h4>
        <div class="paper-swatches" role="radiogroup" aria-labelledby="rs-theme">
          @for (c of themes; track c.value) {
            <button type="button" class="paper-swatch" [attr.data-tone]="c.value" role="radio"
              [attr.aria-checked]="theme() === c.value" [class.on]="theme() === c.value" (click)="setTheme(c.value)">
              <span class="swatch-page" aria-hidden="true"><i></i></span>
              <span class="swatch-label">{{ c.label }}</span>
            </button>
          }
        </div>
      </section>

      @if (epub(); as reading) {
        <section class="group">
          <h4 id="rs-spacing">{{ lineSpacing }}</h4>
          <input class="spacing" #spacing type="range" min="1.25" max="2.25" step="0.05" [value]="reading.lineSpacing"
            aria-labelledby="rs-spacing" (input)="spacingChange.emit(spacing.value)" />
        </section>
      }

      <div class="adv-card" [class.expanded]="advancedVisible()">
        <button
          type="button"
          class="adv-toggle"
          data-testid="reading-advanced-toggle"
          [attr.aria-expanded]="advancedVisible()"
          (click)="advancedOpen.set(!advancedVisible())"
        >
          <span>{{ advancedLabel }}</span>
          <span class="adv-chev" [class.open]="advancedVisible()" aria-hidden="true" [innerHTML]="chevronIcon"></span>
        </button>
        @if (advancedVisible()) {
          <div class="adv-body" data-testid="reading-advanced-body">
            @if (state()) {
              <section class="group">
                <h4 id="rs-progress">{{ details.progressMode }}</h4>
                <div class="seg" role="radiogroup" aria-labelledby="rs-progress">
                  @for (c of progressModes; track c.value) {
                    <button type="button" role="radio" [attr.aria-checked]="book().progressMode === c.value" [class.on]="book().progressMode === c.value" (click)="pickProgress(c.value)">{{ c.label }}</button>
                  }
                </div>
              </section>
            }

            <section class="group">
              <label class="toggle-row">
                <span class="toggle-text">
                  <span class="toggle-label">{{ oneTapLabel }}</span>
                  <span class="hint">{{ oneTapHint }}</span>
                </span>
                <input type="checkbox" role="switch" [checked]="oneTapParagraphSelect()"
                  (change)="setOneTapParagraphSelect($any($event.target).checked)" />
              </label>
            </section>

            @if (state()) {
              <section class="group" data-testid="margin-crop-section">
                <h4 id="rs-crop">{{ cropTitle }}</h4>
                <div class="seg" role="radiogroup" aria-labelledby="rs-crop" data-testid="margin-crop-mode">
                  @for (c of cropModes; track c.value) {
                    <button type="button" role="radio"
                      [attr.aria-checked]="cropMode() === c.value"
                      [class.on]="cropMode() === c.value"
                      (click)="setCropMode(c.value)">{{ c.label }}</button>
                  }
                </div>
                @if (cropMode() !== 'off') {
                  <div class="mini-crop-stage" aria-hidden="true">
                    <div class="mini-page">
                      <span class="mini-line w72"></span>
                      <span class="mini-line w94"></span>
                      <span class="mini-line w86"></span>
                      <span class="mini-line w96"></span>
                      <span class="mini-line w64"></span>
                      <span class="mini-line w90"></span>
                      <span class="mini-crop-frame"
                        [style.top.%]="previewBox().top"
                        [style.right.%]="previewBox().right"
                        [style.bottom.%]="previewBox().bottom"
                        [style.left.%]="previewBox().left"></span>
                    </div>
                  </div>
                }
                @if (cropMode() === 'auto') {
                  <p class="hint" data-testid="margin-crop-status">{{ detectingCrop() ? cropDetectingHint : cropAutoHint }}</p>
                } @else if (cropMode() === 'manual') {
                  <label class="toggle-row crop-odd-even">
                    <span class="toggle-text">
                      <span class="toggle-label">{{ oddEvenLabel }}</span>
                    </span>
                    <input type="checkbox" role="switch" data-testid="margin-crop-odd-even"
                      [checked]="!!activeCrop().oddEven"
                      (change)="setCropOddEven($any($event.target).checked)" />
                  </label>
                  @if (activeCrop().oddEven) {
                    <div class="seg crop-parity" role="radiogroup" [attr.aria-label]="oddEvenLabel" data-testid="margin-crop-parity">
                      <button type="button" role="radio" [attr.aria-checked]="cropParity() === 'odd'" [class.on]="cropParity() === 'odd'" (click)="cropParity.set('odd')">{{ oddLabel }}</button>
                      <button type="button" role="radio" [attr.aria-checked]="cropParity() === 'even'" [class.on]="cropParity() === 'even'" (click)="cropParity.set('even')">{{ evenLabel }}</button>
                    </div>
                  }
                  <div class="crop-sliders">
                    @for (edge of cropEdges; track edge.key) {
                      <label class="crop-slider">
                        <span class="crop-slider-head">
                          <span>{{ edge.label }}</span>
                          <span>{{ edgePct(edge.key) }}%</span>
                        </span>
                        <input type="range" min="0" [max]="maxCropPct" step="1"
                          [attr.data-testid]="'margin-crop-' + edge.key"
                          [value]="edgePct(edge.key)"
                          (input)="previewEdge(edge.key, $any($event.target).valueAsNumber)"
                          (change)="commitEdge(edge.key, $any($event.target).valueAsNumber)" />
                      </label>
                    }
                  </div>
                  <button type="button" class="crop-reset" data-testid="margin-crop-reset" (click)="resetCrop()">{{ resetCropLabel }}</button>
                }
              </section>
            }
          </div>
        }
      </div>
    </f-sheet>
  `,
  styles: `
    .group { margin: 0 0 18px; }
    .hint { margin: 6px 0 0; font-size: 12px; color: var(--muted); line-height: 1.45; }
    h4 { margin: 0 0 8px; font-size: 12.5px; font-weight: 700; color: var(--muted); letter-spacing: .03em; }
    .seg {
      display: flex; gap: 4px; padding: 4px; border: 1px solid var(--line);
      border-radius: var(--radius-control); background: var(--surface-2);
    }
    .seg button {
      flex: 1; min-height: 38px; border: 0; border-radius: 9px; background: none; color: var(--muted);
      font: 600 13.5px var(--ui); cursor: pointer;
      transition: background-color 150ms var(--ease-out), color 150ms, box-shadow 150ms;
    }
    .seg button:hover:not(:disabled):not(.on) { color: var(--fg); }
    .seg button.on { background: var(--surface-elev, var(--surface)); color: var(--fg); box-shadow: var(--shadow-sm); }
    .paper-swatches { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .paper-swatch {
      display: grid; justify-items: center; gap: 7px; padding: 9px 6px 8px;
      border: 1.5px solid var(--line); border-radius: 14px; background: var(--surface);
      color: var(--muted); font: 600 13px var(--ui); cursor: pointer;
      transition: border-color 160ms var(--ease-out), transform 160ms var(--ease-out), background-color 160ms;
    }
    .paper-swatch:hover { border-color: var(--line-strong); transform: translateY(-1px); color: var(--fg); }
    .paper-swatch.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
    .swatch-page {
      display: grid; align-items: center; justify-items: center; width: 100%; height: 40px; padding: 6px 10px;
      border-radius: 8px; border: 1px solid rgba(0, 0, 0, .09); background: var(--sw-bg);
    }
    .swatch-page i {
      display: block; width: 100%; height: 22px; opacity: .5;
      background: repeating-linear-gradient(to bottom, var(--sw-ink) 0 2px, transparent 2px 7px);
    }
    .paper-swatch[data-tone='paper'] { --sw-bg: var(--paper-light, #FCF9F3); --sw-ink: var(--ink-light, #241F18); }
    .paper-swatch[data-tone='sepia'] { --sw-bg: var(--paper-sepia, #F2E7D1); --sw-ink: var(--ink-sepia, #3A2D1F); }
    .paper-swatch[data-tone='night'] { --sw-bg: var(--paper-night, #171410); --sw-ink: var(--ink-night, #DED5C6); }
    .direction.dimmed { opacity: .62; }
    .direction button:disabled { cursor: default; }
    .spacing { width: 100%; accent-color: var(--accent); }

    /* Unified Advanced Settings container div (grouped cleanly as one cohesive card). */
    .adv-card {
      margin: 4px 0; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface-elev, var(--surface)); overflow: hidden; box-shadow: var(--shadow-sm);
    }
    .adv-toggle {
      display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 46px; padding: 0 14px;
      border: 0; border-radius: 0; background: none; color: var(--fg); font: 600 14px var(--ui); cursor: pointer;
      transition: background-color 150ms var(--ease-out);
    }
    .adv-toggle:hover { background: var(--surface-2); }
    .adv-chev { display: grid; place-items: center; color: var(--muted); transition: transform 180ms var(--ease-out); }
    .adv-chev.open { transform: rotate(180deg); }
    .adv-body {
      padding: 14px; border-top: 1px solid var(--line);
      background: color-mix(in srgb, var(--surface) 65%, var(--surface-2));
    }
    .adv-body .group:last-child { margin-bottom: 0; }

    /* Live Mini-Page Margin Crop Preview (v1 design) */
    .mini-crop-stage {
      margin-top: 10px; padding: 12px; border-radius: var(--radius-control);
      background: var(--surface-2); border: 1px solid var(--line); display: grid; place-items: center;
    }
    .mini-page {
      position: relative; width: 84px; height: 112px; padding: 14px 10px; border-radius: 5px;
      background: var(--surface-elev, var(--surface)); border: 1px solid var(--line-strong);
      display: flex; flex-direction: column; gap: 5px; box-shadow: var(--shadow-sm);
    }
    .mini-line { display: block; height: 3.5px; border-radius: 2px; background: color-mix(in srgb, var(--fg) 22%, transparent); }
    .mini-line.w72 { width: 72%; } .mini-line.w94 { width: 94%; } .mini-line.w86 { width: 86%; }
    .mini-line.w96 { width: 96%; } .mini-line.w64 { width: 64%; } .mini-line.w90 { width: 90%; }
    .mini-crop-frame {
      position: absolute; border: 1.5px dashed var(--accent); background: var(--accent-soft);
      border-radius: 3px; pointer-events: none; transition: inset 160ms var(--ease-out);
    }

    .crop-odd-even { margin-top: 8px; }
    .crop-parity { margin: 6px 0 8px; }
    .crop-sliders { display: grid; gap: 8px; margin-top: 8px; }
    .crop-slider { display: grid; gap: 4px; font-size: 13px; color: var(--fg); }
    .crop-slider-head { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
    .crop-slider input[type='range'] { width: 100%; accent-color: var(--accent); }
    .crop-reset { margin-top: 10px; min-height: 36px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: 600 13px var(--ui); cursor: pointer; }
    .crop-reset:hover { background: var(--surface-2); }
    .toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; cursor: pointer; }
    .toggle-text { display: flex; flex-direction: column; min-width: 0; }
    .toggle-label { font-size: 14px; font-weight: 600; color: var(--fg); }
    .toggle-row .hint { margin-top: 2px; }
    .guide { display: grid; place-items: center start; flex: none; width: 40px; height: 44px; padding: 0 2px; border: 0; border-radius: var(--radius-control); background: none; color: var(--fg); font: 600 14px var(--ui); cursor: pointer; }
    .guide span { display: grid; place-items: center; width: 20px; height: 20px; border: 1px solid var(--line); border-radius: 50%; }
    .guide:hover { background: var(--surface-2); }
    .guide:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `,
})
export class ReadingSettingsSheetComponent {
  readonly open = input(false);
  readonly guideReady = input(true);
  readonly contentsOpen = input(false);
  readonly guideSettingsChange = output<boolean>();
  readonly guideCloseContents = output<void>();
  readonly book = input.required<Book>();
  readonly state = input<ReaderState>();
  readonly epub = input<{ lineSpacing: number }>();
  readonly autoCrop = input<ResolvedCrop | null>(null);
  readonly detectingCrop = input(false);
  readonly marginCropPreview = output<MarginCrop | null>();
  readonly spacingChange = output<string>();
  readonly closed = output<void>();
  /** Emits the saved book after the page mode changes. */
  readonly bookChange = output<Book>();
  /** The reader switches how this book's progress is counted (and says so). */
  readonly progressModeChange = output<Book['progressMode']>();

  protected readonly copy = COPY.reader;
  protected readonly guideLabel = translate('Replay reader tips', 'أعد عرض نصائح القراءة');
  protected readonly questionMark = translate('?', '؟');
  protected readonly guide = viewChild(ReaderGuideComponent);
  readonly guideActive = computed(() => this.guide()?.active() ?? false);

  advanceGuideFromSettings(): void {
    this.guide()?.settingsActivated();
  }
  protected readonly lineSpacing = translate('Line spacing', 'تباعد الأسطر');
  protected readonly oneTapLabel = translate('One-tap paragraph select', 'تحديد الفقرة بضغطة واحدة');
  protected readonly oneTapHint = translate(
    'Show a subtle marker beside each paragraph to select it in one tap.',
    'إظهار علامة هادئة بجانب كل فقرة لتحديدها بضغطة واحدة.',
  );
  protected readonly maxCropPct = MANUAL_MAX_PCT;
  protected readonly cropTitle = translate('Margin crop', 'قص الهوامش');
  protected readonly cropDetectingHint = translate('Detecting page margins…', 'جارٍ اكتشاف هوامش الصفحات…');
  protected readonly cropAutoHint = translate('Trims blank margins locally on this device.', 'يقصّ الهوامش الفارغة تلقائيًا على هذا الجهاز.');
  protected readonly oddEvenLabel = translate('Separate odd & even pages', 'فصل الصفحات الفردية والزوجية');
  protected readonly oddLabel = translate('Odd (1, 3…)', 'فردي (١، ٣…)');
  protected readonly evenLabel = translate('Even (2, 4…)', 'زوجي (٢، ٤…)');
  protected readonly resetCropLabel = translate('Reset margins', 'إعادة ضبط الهوامش');
  protected readonly cropModes: Choice<MarginCrop['mode']>[] = [
    { value: 'off', label: translate('Off', 'إيقاف') },
    { value: 'auto', label: translate('Auto', 'تلقائي') },
    { value: 'manual', label: translate('Manual', 'يدوي') },
  ];
  protected readonly cropEdges: { key: CropEdge; label: string }[] = [
    { key: 'top', label: translate('Top', 'أعلى') },
    { key: 'bottom', label: translate('Bottom', 'أسفل') },
    { key: 'left', label: translate('Left', 'يسار') },
    { key: 'right', label: translate('Right', 'يمين') },
  ];
  protected readonly advancedLabel = translate('Advanced settings', 'إعدادات متقدمة');
  protected readonly chevronIcon = inject(DomSanitizer).bypassSecurityTrustHtml(icon('chevD', 16));
  protected readonly advancedOpen = signal(false);
  protected readonly advancedVisible = computed(() => this.advancedOpen() || !!this.guide()?.needsProgressControl());
  protected readonly cropParity = signal<'odd' | 'even'>('odd');
  private readonly cropDraft = signal<MarginCrop | null>(null);
  protected readonly activeCrop = computed<MarginCrop>(() => this.cropDraft() ?? this.book().marginCrop ?? { mode: 'off' });
  protected readonly cropMode = computed<MarginCrop['mode']>(() => this.activeCrop().mode);
  protected readonly previewBox = computed(() => {
    const mode = this.cropMode();
    if (mode === 'auto') {
      const auto = this.autoCrop();
      const c = auto ? auto.odd : { top: 0.1, right: 0.08, bottom: 0.1, left: 0.08 };
      return { top: c.top * 100, right: c.right * 100, bottom: c.bottom * 100, left: c.left * 100 };
    }
    const c = this.currentCropTarget();
    return { top: c.top * 100, right: c.right * 100, bottom: c.bottom * 100, left: c.left * 100 };
  });
  protected readonly chrome = CHROME_COPY;
  protected readonly details = COPY.details;
  protected readonly progressModes: Choice<Book['progressMode']>[] = [
    { value: 'last-page', label: COPY.details.lastPage },
    { value: 'marked', label: COPY.details.marked },
  ];
  protected readonly modes = computed<Choice<PageTurnPreference>[]>(() => [
    ...(this.state() ? [{ value: 'swipe' as const, label: COPY.reader.swipe }] : []),
    { value: 'scroll', label: COPY.reader.scroll },
    { value: 'curl', label: COPY.reader.realisticTurn },
  ]);
  protected readonly pageTurnMode = computed(() => pageTurnForBook(this.book()));
  protected readonly directions: Choice<NonNullable<Book['textDirection']>>[] = [
    { value: 'auto', label: CHROME_COPY.dirAuto },
    { value: 'rtl', label: CHROME_COPY.dirRtl },
    { value: 'ltr', label: CHROME_COPY.dirLtr },
  ];
  protected readonly themes: Choice<Theme>[] = [
    { value: 'paper', label: COPY.reader.paper },
    { value: 'sepia', label: COPY.reader.sepia },
    { value: 'night', label: COPY.reader.night },
  ];

  private readonly db = inject(DB);
  private readonly repo = inject(Repo);
  private readonly settings = inject(SettingsService);

  protected readonly theme = computed(() => this.settings.settings().readerTheme);
  protected readonly oneTapParagraphSelect = computed(() => !!this.settings.settings().oneTapParagraphSelect);
  protected readonly textDirection = computed(() => this.book().textDirection ?? 'auto');
  protected pickProgress(mode: Book['progressMode']): void {
    if (mode !== this.book().progressMode) this.progressModeChange.emit(mode);
  }

  protected setOneTapParagraphSelect(oneTapParagraphSelect: boolean): void {
    this.settings.update({ oneTapParagraphSelect }).catch((err) => console.warn('Could not save paragraph selection setting', err));
  }

  protected onSheetClosed(): void {
    this.advancedOpen.set(false);
    this.cropDraft.set(null);
    this.marginCropPreview.emit(null);
    this.closed.emit();
  }

  protected edgePct(edge: CropEdge): number {
    return Math.round(this.currentCropTarget()[edge] * 100);
  }

  private currentCropTarget(): PageCrop {
    const cur = this.activeCrop();
    if (cur.oddEven && this.cropParity() === 'even') return sanitizeCrop(cur.even ?? cur.all);
    return sanitizeCrop(cur.all);
  }

  private withUpdatedEdge(edge: CropEdge, pct: number): MarginCrop {
    const cur = this.activeCrop();
    const target = this.currentCropTarget();
    const clampedPct = Number.isFinite(pct) ? Math.min(MANUAL_MAX_PCT, Math.max(0, pct)) : 0;
    const nextTarget = sanitizeCrop({ ...target, [edge]: clampedPct / 100 });
    if (cur.oddEven && this.cropParity() === 'even') {
      return { ...cur, mode: 'manual', even: nextTarget };
    }
    return { ...cur, mode: 'manual', all: nextTarget };
  }

  protected previewEdge(edge: CropEdge, pct: number): void {
    const next = this.withUpdatedEdge(edge, pct);
    this.cropDraft.set(next);
    this.marginCropPreview.emit(next);
  }

  protected async commitEdge(edge: CropEdge, pct: number): Promise<void> {
    const next = this.withUpdatedEdge(edge, pct);
    this.cropDraft.set(null);
    this.marginCropPreview.emit(null);
    await this.saveBook({ marginCrop: next }, 'margin crop');
  }

  protected async setCropMode(mode: MarginCrop['mode']): Promise<void> {
    const existing = this.book().marginCrop;
    this.cropDraft.set(null);
    this.marginCropPreview.emit(null);
    let next: MarginCrop;
    if (mode === 'manual' && !existing?.all) {
      const auto = this.autoCrop();
      if (auto) {
        next = {
          mode: 'manual',
          all: sanitizeCrop(auto.odd),
          even: sanitizeCrop(auto.even),
          oddEven: !cropsEqual(auto.odd, auto.even, 0.02),
        };
      } else {
        next = { mode: 'manual', all: { ...ZERO_CROP } };
      }
    } else {
      next = { ...(existing ?? {}), mode };
    }
    await this.saveBook({ marginCrop: next }, 'margin crop');
  }

  protected async setCropOddEven(oddEven: boolean): Promise<void> {
    const cur = this.activeCrop();
    const next: MarginCrop = oddEven
      ? { ...cur, mode: 'manual', oddEven: true, all: sanitizeCrop(cur.all), even: sanitizeCrop(cur.even ?? cur.all) }
      : { ...cur, mode: 'manual', oddEven: false };
    this.cropDraft.set(null);
    this.marginCropPreview.emit(null);
    await this.saveBook({ marginCrop: next }, 'margin crop');
  }

  protected async resetCrop(): Promise<void> {
    const cur = this.activeCrop();
    const next: MarginCrop = cur.oddEven && this.cropParity() === 'even'
      ? { ...cur, mode: 'manual', even: { ...ZERO_CROP } }
      : { ...cur, mode: 'manual', all: { ...ZERO_CROP } };
    this.cropDraft.set(null);
    this.marginCropPreview.emit(null);
    await this.saveBook({ marginCrop: next }, 'margin crop');
  }

  protected setTheme(readerTheme: Theme): void {
    this.settings.update({ readerTheme }).catch((err) => console.warn('Could not save the page color', err));
  }

  protected setDirection(textDirection: NonNullable<Book['textDirection']>): Promise<void> {
    return this.saveBook({ textDirection }, 'text direction');
  }

  protected async setPageMode(mode: PageTurnPreference): Promise<void> {
    if (mode !== this.pageTurnMode()) {
      await this.saveBook(pageTurnFields(mode), 'page mode');
    }
    if (mode === 'curl' && this.state()?.view() === 'reflow') this.state()?.setView('page');
  }

  private async saveBook(patch: Partial<Book>, what: string): Promise<void> {
    try {
      // Read the stored book: the position flush may have raised lastPageReached since this copy was made.
      const stored = (await this.db.books.get(this.book().id)) ?? this.book();
      const saved = await this.repo.put<Book>('books', { ...stored, ...patch });
      this.bookChange.emit(saved);
    } catch (err) {
      console.warn(`Could not save the ${what}`, err);
    }
  }
}
