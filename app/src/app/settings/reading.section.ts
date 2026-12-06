import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { translate } from '../core/app-language';
import { defaultTurn } from '../core/reading-preferences';
import type { Settings } from '../core/models';
import { SettingsService } from '../core/settings.service';
import { COPY } from '../ui/copy';
import { SheetComponent } from '../ui/sheet.component';

const copy = {
  appearance: translate('Page appearance', 'مظهر الصفحة'),
  newBooks: translate('Page turning and progress defaults apply to new books.', 'تُطبَّق الاختيارات الافتراضية للتقليب والتقدّم على الكتب الجديدة.'),
  firstPdfView: translate('Used when the PDF has no saved reading position.', 'تُستخدم عند فتح ملف PDF بدون موضع قراءة محفوظ.'),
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
  applied: translate('Reading preferences applied.', 'تم تطبيق تفضيلات القراءة.'),
  unchanged: translate('No books needed changes.', 'لا توجد كتب تحتاج إلى تعديل.'),
  saveError: translate('Could not save reading preferences. Try again.', 'تعذّر حفظ تفضيلات القراءة. حاول مرة أخرى.'),
  applyError: translate('Could not apply the preferences. Try again.', 'تعذّر تطبيق التفضيلات. حاول مرة أخرى.'),
};

@Component({
  selector: 'iqra-reading-section',
  imports: [SheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset [disabled]="busy()">
      <legend>{{ c.appearance }}</legend>
      <div class="tone" role="group" [attr.aria-label]="reader.pageColor">
        @for (theme of themes; track theme.value) {
          <button class="tone-option" type="button" [attr.data-tone]="theme.value"
            [attr.aria-pressed]="pageColor() === theme.value" (click)="setTheme(theme.value)">
            <span class="tone-sample" aria-hidden="true"></span>{{ theme.label }}
          </button>
        }
      </div>
    </fieldset>

    <p class="hint defaults-hint">{{ c.newBooks }}</p>
    <fieldset [disabled]="busy()">
      <legend>PDF</legend>
      <div class="row">
        <label for="reading-default-view">{{ reader.view }}</label>
        <select id="reading-default-view" #view aria-describedby="reading-default-view-hint" (change)="setView(view)">
          <option value="page" [selected]="defaultView() === 'page'">{{ reader.pageView }}</option>
          <option value="reflow" [selected]="defaultView() === 'reflow'">{{ reader.readingMode }}</option>
        </select>
        <span class="hint view-hint" id="reading-default-view-hint">{{ c.firstPdfView }}</span>
      </div>
      <label class="row">
        <span>{{ reader.pageMode }}</span>
        <select #pdf (change)="setPdfTurn(pdf)">
          <option value="scroll" [selected]="pdfTurn() === 'scroll'">{{ reader.scroll }}</option>
          <option value="swipe" [selected]="pdfTurn() === 'swipe'">{{ reader.swipe }}</option>
          <option value="curl" [selected]="pdfTurn() === 'curl'">{{ reader.realisticTurn }}</option>
        </select>
      </label>
      <label class="row">
        <span>{{ details.progressMode }}</span>
        <select #progress (change)="setProgress(progress)">
          <option value="last-page" [selected]="progressMode() === 'last-page'">{{ details.lastPage }}</option>
          <option value="marked" [selected]="progressMode() === 'marked'">{{ details.marked }}</option>
        </select>
      </label>
    </fieldset>

    <fieldset [disabled]="busy()">
      <legend>EPUB</legend>
      <label class="row">
        <span>{{ reader.pageMode }}</span>
        <select #epub (change)="setEpubTurn(epub)">
          <option value="scroll" [selected]="epubTurn() === 'scroll'">{{ reader.scroll }}</option>
          <option value="curl" [selected]="epubTurn() === 'curl'">{{ reader.realisticTurn }}</option>
        </select>
      </label>
    </fieldset>

    <div class="actions">
      <button type="button" [disabled]="busy()" (click)="openConfirmation()">{{ c.applyAll }}</button>
      @if (status(); as info) {
        <p class="hint" [attr.role]="info.error ? 'alert' : 'status'">{{ info.text }}</p>
      }
    </div>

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
    .hint { margin: 0; color: var(--muted); font-size: 14px; }
    .defaults-hint { margin-block: 20px 12px; }
    fieldset { min-width: 0; margin: 0 0 16px; padding: 0; border: 0; }
    legend { padding: 0; margin-block-end: 4px; color: var(--muted); font-size: 13px; font-weight: 600; }
    .row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 8px; align-items: center; padding: 7px 0; }
    .tone { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
    .tone-option { display: flex; align-items: center; justify-content: center; gap: 6px; padding-inline: 6px; }
    .tone-option[aria-pressed='true'] { border-color: var(--accent); background: var(--accent-soft); }
    .tone-sample { display: block; width: 17px; height: 17px; flex: none; border: 1px solid var(--line); border-radius: 50%; background: var(--paper-light); }
    [data-tone='sepia'] .tone-sample { background: var(--paper-sepia); }
    [data-tone='night'] .tone-sample { background: var(--paper-night); }
    .view-hint { grid-column: 1 / -1; }
    .row + .row { border-top: 1px solid var(--line); }
    select, button { min-height: 44px; min-width: 0; padding: 6px 10px; border: 1px solid var(--line);
      border-radius: var(--radius-control); background: var(--surface); color: var(--fg); font: inherit; }
    button { cursor: pointer; font-weight: 600; }
    button:disabled { cursor: default; opacity: .65; }
    select:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }
    .confirm-actions { display: flex; justify-content: flex-end; gap: 8px; width: 100%; }
    .primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
    .message { margin: 0; }
    .error, .hint[role='alert'] { color: var(--danger); }
    @media (max-width: 344px) { .row { grid-template-columns: minmax(0, 1fr); gap: 4px; } }
  `,
})
export class ReadingSection {
  private readonly settings = inject(SettingsService);
  protected readonly c = copy;
  protected readonly reader = COPY.reader;
  protected readonly details = COPY.details;
  protected readonly themes = [
    { value: 'paper', label: COPY.reader.paper },
    { value: 'sepia', label: COPY.reader.sepia },
    { value: 'night', label: COPY.reader.night },
  ] as const;
  protected readonly pageColor = computed(() => this.settings.settings().readerTheme);
  protected readonly defaultView = computed(() => this.settings.settings().defaultView);
  protected readonly pdfTurn = computed(() => defaultTurn('pdf', this.settings.settings()));
  protected readonly epubTurn = computed(() => defaultTurn('epub', this.settings.settings()));
  protected readonly progressMode = computed(() => this.settings.settings().defaultProgressMode);
  protected readonly confirming = signal(false);
  protected readonly working = signal<'save' | 'apply' | null>(null);
  protected readonly busy = computed(() => this.working() !== null);
  protected readonly status = signal<{ text: string; error?: boolean } | null>(null);
  protected readonly applyError = signal(false);

  protected setTheme(readerTheme: Settings['readerTheme']): void {
    if (readerTheme !== this.pageColor()) void this.save({ readerTheme });
  }

  protected setView(select: HTMLSelectElement): void {
    void this.save({ defaultView: select.value === 'reflow' ? 'reflow' : 'page' }, select, this.defaultView());
  }

  protected setPdfTurn(select: HTMLSelectElement): void {
    const value = select.value;
    void this.save({ defaultPageMode: value === 'scroll' ? 'scroll' : 'swipe', defaultPageCurl: value === 'curl' }, select, this.pdfTurn());
  }

  protected setEpubTurn(select: HTMLSelectElement): void {
    void this.save({ defaultEpubPageCurl: select.value === 'curl' }, select, this.epubTurn());
  }

  protected setProgress(select: HTMLSelectElement): void {
    void this.save({ defaultProgressMode: select.value === 'marked' ? 'marked' : 'last-page' }, select, this.progressMode());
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

  private async save(patch: Partial<Settings>, select?: HTMLSelectElement, previous?: string): Promise<void> {
    if (this.busy()) return;
    this.working.set('save');
    this.status.set({ text: copy.saving });
    try {
      await this.settings.update(patch);
      this.status.set(null);
    } catch (error) {
      if (select && previous !== undefined) select.value = previous;
      console.warn('Could not save reading preferences', error);
      this.status.set({ text: copy.saveError, error: true });
    } finally {
      this.working.set(null);
    }
  }
}
