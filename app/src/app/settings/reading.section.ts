import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { translate } from '../core/app-language';
import { defaultTurn } from '../core/reading-preferences';
import type { Settings } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { COPY } from '../ui/copy';
import { icon, type IconName } from '../ui/icons';
import { SheetComponent } from '../ui/sheet.component';
import { ReadingSessionSection } from './reading-session.section';

const copy = {
  preview: translate('Preview', 'معاينة'),
  sample: translate('Reading feeds the mind, and every page is a step forward.', 'القراءة غذاء العقل، وكل صفحة خطوة إلى الأمام.'),
  afterReading: translate('After reading', 'بعد القراءة'),
  selection: translate('Selection', 'التحديد'),
  oneTapTitle: translate('One-tap paragraph select', 'تحديد الفقرة بضغطة واحدة'),
  oneTapDesc: translate(
    'Show a subtle marker beside each paragraph to select it in one tap.',
    'إظهار علامة هادئة بجانب كل فقرة لتحديدها بضغطة واحدة.',
  ),
  existingTitle: translate('Books already in your library', 'الكتب الموجودة في مكتبتك'),
  existingBody: translate(
    'The choices above apply to new books. Apply page turning and progress tracking to your current books too.',
    'الاختيارات أعلاه للكتب الجديدة. يمكنك تطبيق طريقة التقليب وتتبّع التقدّم على كتبك الحالية أيضًا.',
  ),
  applyAll: translate('Apply to existing books', 'تطبيق على الكتب الموجودة'),
  confirmTitle: translate('Apply reading preferences?', 'تطبيق تفضيلات القراءة؟'),
  confirmBody: translate(
    'This updates page turning and supported progress tracking for all books in your library. It keeps your reading positions, marked pages, and notes.',
    'يحدّث هذا طريقة التقليب وتتبع التقدّم في الكتب التي تدعمه، مع الاحتفاظ بمواضع القراءة والصفحات المحددة والملاحظات.',
  ),
  apply: translate('Apply', 'تطبيق'),
  cancel: translate('Cancel', 'إلغاء'),
  saving: translate('Saving…', 'جارٍ الحفظ…'),
  applying: translate('Applying…', 'جارٍ التطبيق…'),
  applied: translate('Reading preferences applied.', 'طُبّقت تفضيلات القراءة.'),
  unchanged: translate('No books needed changes.', 'لا توجد كتب تحتاج إلى تعديل.'),
  saveError: translate('Couldn’t save reading preferences. Try again.', 'تعذّر حفظ تفضيلات القراءة. حاول مرة أخرى.'),
  applyError: translate('Couldn’t apply the preferences. Try again.', 'تعذّر تطبيق التفضيلات. حاول مرة أخرى.'),
  newBooks: translate('Applies to new books', 'ينطبق على الكتب الجديدة'),
  pdfTurnTitle: translate('Turn PDF pages by', 'تقليب صفحات PDF'),
  epubTurnTitle: translate('Turn EPUB pages by', 'تقليب صفحات EPUB'),
  desc: {
    page: translate('Pages look exactly as they were printed.', 'تظهر الصفحات كما طُبعت تمامًا.'),
    reflow: translate('Text adapts to your screen size.', 'يتكيّف النص مع حجم شاشتك.'),
    swipe: translate('Swipe sideways to turn the page.', 'اسحب يمينًا أو يسارًا لتقلب الصفحة.'),
    scroll: translate('Scroll through pages continuously.', 'مرّر الصفحات بشكل متواصل.'),
    curl: translate('Drag a page corner like real paper.', 'اسحب طرف الصفحة كأنها ورقة حقيقية.'),
    lastPage: translate('Progress follows the furthest page you reach.', 'يُحسب التقدّم حتى أبعد صفحة وصلت إليها.'),
    marked: translate('Progress counts only the pages you mark as read.', 'يُحسب التقدّم من الصفحات التي تحددها كمقروءة فقط.'),
  },
};

type PickerId = 'view' | 'pdfTurn' | 'progress' | 'epubTurn';
interface Choice { value: string; label: string; description: string; icon: IconName }
interface Picker { id: PickerId; label: string; title: string; icon: IconName; choices: readonly Choice[] }

/** Reading defaults for new books: a live page preview, rows that open a sheet of described choices, and a separate action for existing books. */
@Component({
  selector: 'iqra-reading-section',
  imports: [SheetComponent, ReadingSessionSection],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="preview" [attr.data-tone]="pageColor()" aria-hidden="true">
      <span class="preview-label">{{ c.preview }}</span>{{ c.sample }}
    </div>
    <div class="tone" role="group" [attr.aria-label]="reader.pageColor">
      @for (theme of themes; track theme.value) {
        <button class="tone-option" type="button" [attr.data-tone]="theme.value" [disabled]="busy()"
          [attr.aria-pressed]="pageColor() === theme.value" (click)="setTheme(theme.value)">
          <span class="tone-sample" aria-hidden="true"></span>{{ theme.label }}
        </button>
      }
    </div>

    @for (group of groups; track group.label) {
      <h3 class="group-label" [id]="'reading-group-' + group.label">{{ group.label }}</h3>
      <div class="list" role="group" [attr.aria-labelledby]="'reading-group-' + group.label">
        @for (picker of group.pickers; track picker.id) {
          <button type="button" class="row" [disabled]="busy()" aria-haspopup="dialog"
            [attr.data-testid]="'reading-' + picker.id" (click)="picking.set(picker.id)">
            <span class="row-icon" aria-hidden="true" [innerHTML]="svg(picker.icon)"></span>
            <span class="row-label">{{ picker.label }}</span>
            <span class="row-value">{{ selected(picker).label }}</span>
            <span class="chev" aria-hidden="true" [innerHTML]="svg('chevL')"></span>
          </button>
        }
      </div>
    }

    <h3 class="group-label">{{ c.selection }}</h3>
    <div class="list">
      <label class="row toggle">
        <span class="row-icon" aria-hidden="true" [innerHTML]="svg('list')"></span>
        <span class="choice-text"><span class="row-label">{{ c.oneTapTitle }}</span><span class="choice-desc">{{ c.oneTapDesc }}</span></span>
        <input type="checkbox" role="switch" [checked]="oneTapParagraphSelect()" [disabled]="busy()"
          (change)="setOneTapParagraphSelect($any($event.target).checked)" />
      </label>
    </div>

    <h3 class="group-label">{{ c.afterReading }}</h3>
    <div class="list"><iqra-reading-session-section /></div>

    @if (status(); as info) {
      <p class="hint" [attr.role]="info.error ? 'alert' : 'status'">{{ info.text }}</p>
    }

    <section class="existing" aria-labelledby="reading-existing-title">
      <h3 id="reading-existing-title">{{ c.existingTitle }}</h3>
      <p>{{ c.existingBody }}</p>
      <button type="button" class="outline" [disabled]="busy()" (click)="openConfirmation()">{{ c.applyAll }}</button>
    </section>

    <f-sheet [title]="picker()?.title ?? ''" [open]="!!picker()" (closed)="picking.set(null)">
      @if (picker(); as p) {
        <p class="sheet-hint">{{ c.newBooks }}</p>
        <div class="choices" role="radiogroup" [attr.aria-label]="p.title">
          @for (choice of p.choices; track choice.value) {
            <button type="button" role="radio" class="choice" [attr.aria-checked]="selected(p).value === choice.value"
              [disabled]="busy()" (click)="choose(p, choice)">
              <span class="row-icon" aria-hidden="true" [innerHTML]="svg(choice.icon)"></span>
              <span class="choice-text"><span class="choice-label">{{ choice.label }}</span><span class="choice-desc">{{ choice.description }}</span></span>
              <span class="tick" aria-hidden="true" [innerHTML]="selected(p).value === choice.value ? svg('check') : ''"></span>
            </button>
          }
        </div>
      }
    </f-sheet>

    <f-sheet [title]="c.confirmTitle" [open]="confirming()" (closed)="closeConfirmation()">
      <p class="message">{{ c.confirmBody }}</p>
      @if (applyError()) {
        <p class="error" role="alert">{{ c.applyError }}</p>
      }
      <div sheet-foot class="confirm-actions">
        <button type="button" [disabled]="busy()" (click)="closeConfirmation()">{{ c.cancel }}</button>
        <button type="button" class="primary" [disabled]="busy()" (click)="apply()">
          {{ working() === 'apply' ? c.applying : c.apply }}
        </button>
      </div>
    </f-sheet>
  `,
  styles: `
    :host { display: block; }
    .preview { margin-bottom: 10px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 16px;
      background: var(--paper-light); color: var(--ink-light); font-size: 17px; line-height: 1.8; }
    .preview[data-tone='sepia'] { background: var(--paper-sepia); color: var(--ink-sepia); }
    .preview[data-tone='night'] { background: var(--paper-night); color: var(--ink-night); border-color: var(--paper-night); }
    .preview-label { display: block; margin-bottom: 2px; font-size: 11px; font-weight: 600; opacity: .7; }
    .tone { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
    .tone-option { display: flex; align-items: center; justify-content: center; gap: 6px; padding-inline: 6px; }
    .tone-option[aria-pressed='true'] { border-color: var(--accent); background: var(--accent-soft); }
    .tone-sample { display: block; width: 17px; height: 17px; flex: none; border: 1px solid var(--line); border-radius: 50%; background: var(--paper-light); }
    [data-tone='sepia'] .tone-sample { background: var(--paper-sepia); }
    [data-tone='night'] .tone-sample { background: var(--paper-night); }
    .group-label { margin: 22px 4px 6px; color: var(--muted); font-size: 13px; font-weight: 600; }
    .list { border: 1px solid var(--line); border-radius: 16px; background: var(--surface); overflow: hidden; }
    .list > * + * { border-top: 1px solid var(--line); }
    .row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 14px;
      border: 0; border-radius: 0; background: none; text-align: start; font-weight: 400; }
    .row-icon { display: grid; place-items: center; width: 30px; height: 30px; flex: none; border-radius: 9px;
      background: var(--accent-soft); color: var(--accent); }
    .row.toggle { cursor: pointer; }
    .row-label { flex: 1; min-width: 0; display: block; }
    .row-value { color: var(--muted); font-size: 14px; text-align: end; }
    .chev { display: flex; color: var(--muted); }
    .chev:dir(ltr) { transform: scaleX(-1); }
    .list iqra-reading-session-section { padding: 4px 14px; border-top: 0; }
    .hint { margin: 10px 4px 0; color: var(--muted); font-size: 14px; }
    .existing { margin-top: 28px; padding: 16px; border: 1px dashed var(--line); border-radius: 16px; }
    .existing h3 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
    .existing p { margin: 0 0 12px; color: var(--muted); font-size: 14px; }
    .sheet-hint { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
    .choices { display: grid; gap: 6px; }
    .choice { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; text-align: start; font-weight: 400; }
    .choice[aria-checked='true'] { border-color: var(--accent); background: var(--accent-soft); }
    .choice-text { flex: 1; min-width: 0; }
    .choice-label { display: block; font-weight: 600; }
    .choice-desc { display: block; color: var(--muted); font-size: 13px; }
    .tick { display: flex; width: 20px; color: var(--accent); }
    button { min-height: 44px; min-width: 0; padding: 6px 10px; border: 1px solid var(--line);
      border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: inherit; cursor: pointer; font-weight: 600; }
    button:disabled { cursor: default; opacity: .65; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .outline { border-color: var(--accent); color: var(--accent); background: transparent; }
    .confirm-actions { display: flex; justify-content: flex-end; gap: 8px; width: 100%; }
    .primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
    .message { margin: 0; }
    .error, .hint[role='alert'] { color: var(--danger); }
  `,
})
export class ReadingSection {
  private readonly settings = inject(SettingsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly icons = new Map<IconName, SafeHtml>();
  protected readonly c = copy;
  protected readonly reader = COPY.reader;
  protected readonly themes = [
    { value: 'paper', label: COPY.reader.paper },
    { value: 'sepia', label: COPY.reader.sepia },
    { value: 'night', label: COPY.reader.night },
  ] as const;

  private readonly pickers: Record<PickerId, Picker> = {
    view: { id: 'view', label: COPY.reader.view, title: COPY.reader.view, icon: 'pageview', choices: [
      { value: 'page', label: COPY.reader.pageView, description: copy.desc.page, icon: 'pageview' },
      { value: 'reflow', label: COPY.reader.readingMode, description: copy.desc.reflow, icon: 'reflow' },
    ] },
    pdfTurn: { id: 'pdfTurn', label: COPY.reader.pageMode, title: copy.pdfTurnTitle, icon: 'bookOpen', choices: [
      { value: 'swipe', label: COPY.reader.swipe, description: copy.desc.swipe, icon: 'historyFwd' },
      { value: 'scroll', label: COPY.reader.scroll, description: copy.desc.scroll, icon: 'list' },
      { value: 'curl', label: COPY.reader.realisticTurn, description: copy.desc.curl, icon: 'bookOpen' },
    ] },
    progress: { id: 'progress', label: COPY.details.progressMode, title: COPY.details.progressMode, icon: 'progress', choices: [
      { value: 'last-page', label: COPY.details.lastPage, description: copy.desc.lastPage, icon: 'progress' },
      { value: 'marked', label: COPY.details.marked, description: copy.desc.marked, icon: 'checkCircle' },
    ] },
    epubTurn: { id: 'epubTurn', label: COPY.reader.pageMode, title: copy.epubTurnTitle, icon: 'bookOpen', choices: [
      { value: 'scroll', label: COPY.reader.scroll, description: copy.desc.scroll, icon: 'list' },
      { value: 'curl', label: COPY.reader.realisticTurn, description: copy.desc.curl, icon: 'bookOpen' },
    ] },
  };
  protected readonly groups = [
    { label: 'PDF', pickers: [this.pickers.view, this.pickers.pdfTurn, this.pickers.progress] },
    { label: 'EPUB', pickers: [this.pickers.epubTurn] },
  ];

  protected readonly pageColor = computed(() => this.settings.settings().readerTheme);
  protected readonly oneTapParagraphSelect = computed(() => !!this.settings.settings().oneTapParagraphSelect);
  private readonly values = computed<Record<PickerId, string>>(() => {
    const s = this.settings.settings();
    return { view: s.defaultView, pdfTurn: defaultTurn('pdf', s), progress: s.defaultProgressMode, epubTurn: defaultTurn('epub', s) };
  });
  protected readonly picking = signal<PickerId | null>(null);
  protected readonly picker = computed(() => { const id = this.picking(); return id ? this.pickers[id] : null; });
  protected readonly confirming = signal(false);
  protected readonly working = signal<'save' | 'apply' | null>(null);
  protected readonly busy = computed(() => this.working() !== null);
  protected readonly status = signal<{ text: string; error?: boolean } | null>(null);
  protected readonly applyError = signal(false);

  protected svg(name: IconName): SafeHtml {
    let markup = this.icons.get(name);
    if (!markup) {
      markup = this.sanitizer.bypassSecurityTrustHtml(icon(name, 18));
      this.icons.set(name, markup);
    }
    return markup;
  }

  protected selected(picker: Picker): Choice {
    const value = this.values()[picker.id];
    return picker.choices.find((choice) => choice.value === value) ?? picker.choices[0];
  }

  protected setTheme(readerTheme: Settings['readerTheme']): void {
    if (readerTheme !== this.pageColor()) void this.save({ readerTheme });
  }

  protected setOneTapParagraphSelect(oneTapParagraphSelect: boolean): void {
    if (oneTapParagraphSelect !== this.oneTapParagraphSelect()) void this.save({ oneTapParagraphSelect });
  }

  protected async choose(picker: Picker, choice: Choice): Promise<void> {
    if (choice.value !== this.selected(picker).value) await this.save(this.patch(picker.id, choice.value));
    this.picking.set(null);
  }

  private patch(id: PickerId, value: string): Partial<Settings> {
    switch (id) {
      case 'view': return { defaultView: value === 'reflow' ? 'reflow' : 'page' };
      case 'pdfTurn': return { defaultPageMode: value === 'scroll' ? 'scroll' : 'swipe', defaultPageCurl: value === 'curl' };
      case 'epubTurn': return { defaultEpubPageCurl: value === 'curl' };
      case 'progress': return { defaultProgressMode: value === 'marked' ? 'marked' : 'last-page' };
    }
  }

  protected openConfirmation(): void {
    this.status.set(null);
    this.applyError.set(false);
    this.confirming.set(true);
  }

  protected closeConfirmation(): void {
    if (!this.busy()) this.confirming.set(false);
  }

  protected async apply(): Promise<void> {
    if (this.busy()) return;
    this.working.set('apply');
    this.applyError.set(false);
    try {
      const count = await this.settings.applyReadingDefaults();
      this.confirming.set(false);
      this.status.set({ text: count ? copy.applied : copy.unchanged });
    } catch (error) {
      console.warn('Could not apply reading preferences', error);
      this.applyError.set(true);
    } finally {
      this.working.set(null);
    }
  }

  private async save(patch: Partial<Settings>): Promise<void> {
    if (this.busy()) return;
    this.working.set('save');
    this.status.set({ text: copy.saving });
    try {
      await this.settings.update(patch);
      this.status.set(null);
    } catch (error) {
      console.warn('Could not save reading preferences', error);
      this.status.set({ text: copy.saveError, error: true });
    } finally {
      this.working.set(null);
    }
  }
}
