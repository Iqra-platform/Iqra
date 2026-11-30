import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';
import { translate } from '../core/app-language';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { READER_GUIDE_PREF } from './reader-guide-storage';

const steps = {
  settings: translate('Reading settings', 'إعدادات القراءة'),
  pdfSettings: translate(
    'Change page color, zoom, and how you turn pages. In Reading Mode, adjust text size or use Show page for image-only pages.',
    'غيّر لون الصفحة والتكبير وطريقة التنقّل بين الصفحات. في وضع القراءة، اضبط حجم النص أو اختر عرض الصفحة للصفحات المصوّرة.',
  ),
  progress: translate(
    'Under Track progress by, choose Last page reached or Pages I mark as read. Use Mark page read to count a page in the second mode.',
    'ضمن متابعة التقدّم حسب، اختر آخر صفحة وصلت إليها أو الصفحات التي أحددها كمقروءة. استخدم تحديد الصفحة كمقروءة في الوضع الثاني.',
  ),
  epubSettings: translate('Change page color, text size, and line spacing.', 'غيّر لون الصفحة وحجم النص وتباعد الأسطر.'),
  contents: translate('Find your place', 'اعثر على موضعك'),
  withContents: translate(
    'Open Contents & notes to jump to a chapter or section, or find your notes, bookmarks, and search results.',
    'افتح المحتويات والملاحظات للانتقال إلى فصل أو قسم، أو للعثور على ملاحظاتك وإشاراتك المرجعية ونتائج البحث.',
  ),
  withoutContents: translate(
    'This book has no chapter list. Tap the page number to jump to a page. Notes, bookmarks, and search are still in the book panel.',
    'لا توجد قائمة فصول لهذا الكتاب. اضغط رقم الصفحة للانتقال إلى صفحة. تظل الملاحظات والإشارات المرجعية والبحث متاحة في لوحة الكتاب.',
  ),
  selection: translate('Select and annotate', 'حدّد وأضف تعليقات'),
  text: translate('Select text to highlight it or add a note.', 'حدّد نصًا لتمييزه أو لإضافة ملاحظة.'),
  area: translate(
    'In the original PDF page view, use Select area on a figure or part of a scanned page.',
    'في عرض صفحة PDF الأصلية، استخدم تحديد منطقة لاختيار شكل أو جزء من صفحة ممسوحة ضوئيًا.',
  ),
  undo: translate('Scroll the toolbar sideways to find Undo and Redo.', 'مرّر شريط الأدوات أفقيًا للوصول إلى تراجع وإعادة.'),
  summary: translate('Write a summary', 'اكتب ملخّصًا'),
  pdfSummary: translate(
    'In Contents, choose Write a summary for the whole book. Use Notes to summarize a page range, even if the book has no chapter list.',
    'في المحتويات، اختر اكتب ملخّصًا لتلخيص الكتاب كله. استخدم الملاحظات لتلخيص نطاق من الصفحات حتى لو لم توجد قائمة فصول.',
  ),
  epubSummary: translate(
    'In Contents, choose Write a summary for the whole book. Use Notes to summarize the current section.',
    'في المحتويات، اختر اكتب ملخّصًا لتلخيص الكتاب كله. استخدم الملاحظات لتلخيص القسم الحالي.',
  ),
};

@Component({
  selector: 'iqra-reader-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog aria-labelledby="reader-guide-title" (close)="remember()" (keydown)="$event.stopPropagation()">
      <header>
        <span>{{ progress(index() + 1) }}</span>
        <button type="button" (click)="dialog.close()">{{ skip }}</button>
      </header>
      <div aria-live="polite">
        <h2 #heading id="reader-guide-title" tabindex="-1">{{ step().title }}</h2>
        @for (line of step().body; track line) {
          <p>{{ line }}</p>
        }
      </div>
      <footer>
        @if (index() > 0) {
          <button type="button" (click)="go(-1)">{{ back }}</button>
        }
        <button class="next" type="button" (click)="index() === 3 ? dialog.close() : go(1)">
          {{ index() === 3 ? finish : next }}
        </button>
      </footer>
    </dialog>
  `,
  styles: `
    dialog {
      position: fixed; inset: auto 0 max(12px, env(safe-area-inset-bottom)) 0;
      box-sizing: border-box; width: min(456px, calc(100% - 24px)); max-height: calc(100% - 24px);
      padding: 20px; border: 1px solid var(--line); border-radius: var(--radius-card);
      background: var(--surface); color: var(--fg); font-family: var(--ui);
    }
    dialog::backdrop { background: rgb(0 0 0 / 38%); }
    @media (min-width: 720px) { dialog { inset: 0; } }
    header, footer { display: flex; align-items: center; gap: 8px; }
    header { justify-content: space-between; color: var(--muted); font-size: 14px; }
    footer { justify-content: flex-end; margin-top: 16px; }
    h2 { margin: 8px 0; font-size: 22px; }
    p { margin: 8px 0; line-height: 1.5; }
    button {
      min-height: 44px; padding: 0 12px; border: 0; border-radius: var(--radius-control);
      background: transparent; color: var(--fg); font: 600 14px var(--ui); cursor: pointer;
    }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .next { background: var(--accent); color: var(--accent-fg); }
  `,
})
export class ReaderGuideComponent {
  readonly epub = input(false);
  readonly hasContents = input(true);

  protected readonly index = signal(0);
  protected readonly progress = (n: number) => translate(`Reader guide · ${n} of 4`, `دليل القارئ · ${n} من 4`);
  protected readonly skip = translate('Skip guide', 'تخطَّ الدليل');
  protected readonly back = translate('Back', 'السابق');
  protected readonly next = translate('Next', 'التالي');
  protected readonly finish = translate('Start reading', 'ابدأ القراءة');
  protected readonly step = computed(() => [
    { title: steps.settings, body: this.epub() ? [steps.epubSettings] : [steps.pdfSettings, steps.progress] },
    { title: steps.contents, body: [this.hasContents() ? steps.withContents : steps.withoutContents] },
    { title: steps.selection, body: this.epub() ? [steps.text, steps.undo] : [steps.text, steps.area, steps.undo] },
    { title: steps.summary, body: [this.epub() ? steps.epubSummary : steps.pdfSummary] },
  ][this.index()]);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    afterNextRender(() => {
      if (!getDevicePref(READER_GUIDE_PREF, false)) this.open();
    });
  }

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) return;
    this.index.set(0);
    dialog.showModal();
    this.heading().nativeElement.focus();
  }

  protected go(offset: number): void {
    this.index.update(index => index + offset);
    this.heading().nativeElement.focus();
  }

  protected remember(): void {
    setDevicePref(READER_GUIDE_PREF, true);
  }
}
