import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';
import { translate } from '../core/app-language';
import { getDevicePref, setDevicePref } from '../core/device-prefs';
import { READER_GUIDE_PREF } from './reader-guide-storage';

const steps = {
  contents: translate('Find your way in', 'ابدأ من حيث تريد'),
  insights: translate(
    'Open Contents & notes for chapters and your notes, bookmarks, and summaries.',
    'افتح «المحتويات والملاحظات» للوصول إلى الفصول وملاحظاتك وإشاراتك وملخّصاتك.',
  ),
  withoutContents: translate(
    'Open Contents & notes for your notes, bookmarks, and summaries. Tap the page number to jump directly.',
    'افتح «المحتويات والملاحظات» للوصول إلى ملاحظاتك وإشاراتك وملخّصاتك. اضغط رقم الصفحة للانتقال مباشرةً.',
  ),
  settings: translate('Read at your pace', 'اقرأ على وتيرتك'),
  appearance: translate(
    'Open Aa to make the page comfortable to read.',
    'افتح «Aa» لضبط الصفحة بما يريحك في القراءة.',
  ),
  progress: translate(
    'Under Track progress by, count your last page reached or only pages you mark as read.',
    'ضمن «متابعة التقدّم حسب»، اختر آخر صفحة وصلت إليها أو الصفحات التي تحدّدها كمقروءة.',
  ),
  epubProgress: translate('Your progress updates as you read.', 'يُحدَّث تقدّمك أثناء القراءة.'),
  selection: translate('Keep what stands out', 'احتفظ بما لفت انتباهك'),
  text: translate(
    'Press and hold a word, or drag across text to highlight it or add a note.',
    'اضغط مطوّلًا على كلمة أو اسحب لتحديد النص، ثم ميّزه أو أضف ملاحظة.',
  ),
  area: translate(
    'For images or scanned text, use Select area in the original PDF view.',
    'للصور أو النصوص الممسوحة ضوئيًا، استخدم «تحديد منطقة» في عرض PDF الأصلي.',
  ),
  mistakes: translate('Changed your mind?', 'غيّرت رأيك؟'),
  undo: translate(
    'Scroll the reader toolbar sideways to find Undo and Redo.',
    'مرّر شريط أدوات القارئ أفقيًا للوصول إلى «تراجع» و«إعادة».',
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
        @for (line of step().body; track $index) {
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
    { title: steps.contents, body: [this.hasContents() ? steps.insights : steps.withoutContents] },
    { title: steps.settings, body: [steps.appearance, this.epub() ? steps.epubProgress : steps.progress] },
    { title: steps.selection, body: this.epub() ? [steps.text] : [steps.text, steps.area] },
    { title: steps.mistakes, body: [steps.undo] },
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
